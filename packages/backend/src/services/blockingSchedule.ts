import { FieldValue } from 'firebase-admin/firestore';
import type { ManagedTracker } from '@ktag/shared';
import { adminDb } from './firebaseAdmin.js';
import { assertTrackerDevice, getBlockingProfile } from './managedTrackerService.js';
import { claimOperation, sendClaimed } from './blockingCommand.js';

/**
 * Bloqueio ou desbloqueio agendado para quando o equipamento voltar.
 *
 * Não usamos a fila de comandos do Traccar de propósito: ela entrega o comando no instante em que o aparelho
 * reconecta, sem passar pelas conferências daqui (autorização ainda válida, pedido ainda vigente, um comando por vez).
 * Aqui o pedido espera no Firestore e só sai quando o equipamento está online. Não há espera por velocidade:
 * o corte, na hora ou só abaixo de certa velocidade, fica com a configuração do próprio rastreador.
 */
export const SCHEDULE_TTL_MS = 24 * 3_600_000;
export type ScheduleAction = 'block' | 'unblock';
export type ScheduleDecision = { decision: 'send' | 'wait' | 'expire' | 'cancel'; reason?: string };

export const scheduleId = (tenantId: string, vehicleId: string) => `${tenantId}__${vehicleId}`;
const scheduleRef = (tenantId: string, vehicleId: string) => adminDb.doc(`blocking_schedules/${scheduleId(tenantId, vehicleId)}`);

export interface ScheduleFacts {
  now: number;
  expiresAt: number;
  action: ScheduleAction;
  tenantBlockingEnabled: boolean;
  trackerLinked: boolean;
  blockingDisabled: boolean;
  profileApproved: boolean;
  online: boolean;
}

/** Decisão pura do que fazer com um pedido agendado; o executor só aplica o resultado. */
export function decideSchedule(facts: ScheduleFacts): ScheduleDecision {
  if (facts.now >= facts.expiresAt) return { decision: 'expire', reason: 'O equipamento não voltou a tempo.' };
  if (!facts.tenantBlockingEnabled) return { decision: 'cancel', reason: 'Bloqueio não liberado para esta empresa.' };
  if (!facts.trackerLinked) return { decision: 'cancel', reason: 'O rastreador não está mais vinculado ao veículo.' };
  if (facts.blockingDisabled) return { decision: 'cancel', reason: 'Bloqueio desativado neste equipamento.' };
  if (!facts.profileApproved) return { decision: 'cancel', reason: 'Modelo sem homologação para bloqueio.' };
  if (!facts.online) return { decision: 'wait' };
  return { decision: 'send' };
}

export interface QueuedSchedule { action: ScheduleAction; requestedAt: number; expiresAt: number }

export async function getQueuedSchedule(tenantId: string, vehicleId: string): Promise<QueuedSchedule | null> {
  const snap = await scheduleRef(tenantId, vehicleId).get();
  if (!snap.exists || snap.get('status') !== 'queued') return null;
  const expiresAt = Number(snap.get('expiresAt') || 0);
  if (expiresAt <= Date.now()) return null;
  return { action: snap.get('action'), requestedAt: Number(snap.get('requestedAt') || 0), expiresAt };
}

export async function queueSchedule(input: { tenantId: string; vehicleId: string; trackerId: string; action: ScheduleAction; userId: string; role: string }): Promise<QueuedSchedule> {
  const now = Date.now();
  const data = { tenantId: input.tenantId, vehicleId: input.vehicleId, trackerId: input.trackerId, action: input.action, status: 'queued', requestedAt: now, expiresAt: now + SCHEDULE_TTL_MS, requestedBy: input.userId, role: input.role };
  await scheduleRef(input.tenantId, input.vehicleId).set(data);
  return { action: input.action, requestedAt: now, expiresAt: data.expiresAt };
}

export async function cancelSchedule(tenantId: string, vehicleId: string, userId: string): Promise<boolean> {
  const ref = scheduleRef(tenantId, vehicleId);
  return adminDb.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get('status') !== 'queued') return false;
    tx.update(ref, { status: 'cancelled', reason: 'Cancelado pelo usuário.', cancelledBy: userId, finishedAt: Date.now() });
    return true;
  });
}

const finish = (ref: FirebaseFirestore.DocumentReference, status: string, reason?: string) =>
  ref.update({ status, ...(reason ? { reason } : {}), finishedAt: Date.now() });
const audit = (tenantId: string, event: string, vehicleId: string, extra: Record<string, unknown> = {}) =>
  adminDb.collection(`tenants/${tenantId}/audit_logs`).add({ userId: 'vps-worker', event, entityId: vehicleId, scheduled: true, ...extra, timestamp: FieldValue.serverTimestamp() }).catch(() => undefined);

async function processOne(doc: FirebaseFirestore.QueryDocumentSnapshot, now: number) {
  const { tenantId, vehicleId, action } = doc.data() as { tenantId: string; vehicleId: string; action: ScheduleAction };
  const [tenant, vehicle] = await Promise.all([adminDb.doc(`tenants/${tenantId}`).get(), adminDb.doc(`tenants/${tenantId}/vehicles/${vehicleId}`).get()]);
  const trackerId = String(vehicle.get('trackerId') || '');
  const trackerSnap = trackerId ? await adminDb.doc(`tenants/${tenantId}/trackers/${trackerId}`).get() : null;
  const tracker = trackerSnap?.exists ? ({ id: trackerSnap.id, ...trackerSnap.data() } as ManagedTracker) : null;
  const profile = tracker ? await getBlockingProfile(tracker.modelId).catch(() => null) : null;
  const expiresAt = Number(doc.get('expiresAt') || 0);
  const base = {
    now, expiresAt, action,
    tenantBlockingEnabled: tenant.get('settings.blockingEnabled') === true,
    trackerLinked: Boolean(tracker && trackerId === doc.get('trackerId') && tracker.vehicleId === vehicleId),
    blockingDisabled: tracker?.blockingDisabled === true,
    profileApproved: Boolean(profile),
  };
  // Só consulta o Traccar quando o pedido ainda pode sair.
  const early = decideSchedule({ ...base, online: false });
  if (early.decision === 'expire') { await finish(doc.ref, 'expired', early.reason); await audit(tenantId, 'tracker.schedule.expired', vehicleId, { action }); return; }
  if (early.decision === 'cancel') { await finish(doc.ref, 'cancelled', early.reason); await audit(tenantId, 'tracker.schedule.cancelled', vehicleId, { action, reason: early.reason }); return; }

  const device = await assertTrackerDevice(tenantId, tracker!);
  const verdict = decideSchedule({ ...base, online: device.status === 'online' });
  if (verdict.decision !== 'send') return;

  // Garante um único envio: quem muda queued -> sending leva; fica de fora se há comando direto em andamento.
  const command = action === 'block' ? profile!.block : profile!.unblock;
  let claim: Awaited<ReturnType<typeof claimOperation>> = null;
  try {
    claim = await claimOperation({ tenantId, vehicleId, trackerId, deviceId: device.id, action, userId: String(doc.get('requestedBy') || 'vps-worker'), role: String(doc.get('role') || ''), scheduled: true,
      alsoIn: async tx => {
        const current = await tx.get(doc.ref);
        if (current.get('status') !== 'queued') return false;
        tx.update(doc.ref, { status: 'sending' });
        return true;
      } });
  } catch (error: any) {
    // Comando em andamento ou repetição recente: o pedido continua na fila e a próxima rodada tenta de novo.
    if (error?.status === 409) return;
    throw error;
  }
  if (!claim) return;

  try {
    await sendClaimed({ tenantId, vehicleId, trackerId, deviceId: device.id, action, command, operationId: claim.operationId, ref: claim.ref, userId: 'vps-worker', checkSupport: true, auditExtra: { scheduled: true } });
    await finish(doc.ref, 'sent');
  } catch (error: any) {
    await finish(doc.ref, error?.unknownResult ? 'unknown' : 'failed', error?.unknownResult ? 'Resultado do envio incerto.' : error.message).catch(() => undefined);
  }
}

/** Chamada a cada minuto pelo worker: lê só os pedidos em fila (nenhuma leitura quando não há nenhum). */
export async function processBlockingSchedules(now = Date.now()) {
  const queued = await adminDb.collection('blocking_schedules').where('status', '==', 'queued').limit(50).get();
  for (const doc of queued.docs) {
    try { await processOne(doc, now); }
    catch (error) { console.warn(JSON.stringify({ event: 'blocking.schedule.failed', scheduleId: doc.id, error: (error as Error).message })); }
  }
}
