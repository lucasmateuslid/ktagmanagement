import { randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import type { ManagedTracker } from '@ktag/shared';
import { adminDb } from './firebaseAdmin.js';
import { assertTrackerDevice, getBlockingProfile } from './managedTrackerService.js';
import { traccarClient, TraccarHttpError } from './traccarClient.js';
import { isSafeToBlock } from '../domain/blocking.js';

/**
 * Bloqueio ou desbloqueio agendado para quando o equipamento voltar.
 *
 * Não usamos a fila de comandos do Traccar de propósito: ela entrega o comando no instante em que o aparelho
 * reconecta, sem olhar se o veículo está em movimento. Aqui o pedido espera no Firestore e só sai quando
 * o equipamento está online e, para bloquear, parado e com posição recente (a mesma regra do envio imediato).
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
  safeToBlock: boolean;
}

/** Decisão pura do que fazer com um pedido agendado; o executor só aplica o resultado. */
export function decideSchedule(facts: ScheduleFacts): ScheduleDecision {
  if (facts.now >= facts.expiresAt) return { decision: 'expire', reason: 'O equipamento não voltou a tempo.' };
  if (!facts.tenantBlockingEnabled) return { decision: 'cancel', reason: 'Bloqueio não liberado para esta empresa.' };
  if (!facts.trackerLinked) return { decision: 'cancel', reason: 'O rastreador não está mais vinculado ao veículo.' };
  if (facts.blockingDisabled) return { decision: 'cancel', reason: 'Bloqueio desativado neste equipamento.' };
  if (!facts.profileApproved) return { decision: 'cancel', reason: 'Modelo sem homologação para bloqueio.' };
  if (!facts.online) return { decision: 'wait' };
  if (facts.action === 'block' && !facts.safeToBlock) return { decision: 'wait', reason: 'Aguardando o veículo parar.' };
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
  const early = decideSchedule({ ...base, online: false, safeToBlock: false });
  if (early.decision === 'expire') { await finish(doc.ref, 'expired', early.reason); await audit(tenantId, 'tracker.schedule.expired', vehicleId, { action }); return; }
  if (early.decision === 'cancel') { await finish(doc.ref, 'cancelled', early.reason); await audit(tenantId, 'tracker.schedule.cancelled', vehicleId, { action, reason: early.reason }); return; }

  const device = await assertTrackerDevice(tenantId, tracker!);
  const online = device.status === 'online';
  const safeToBlock = online && action === 'block' ? isSafeToBlock(await traccarClient.getLatestPositionForDevice(device.id)) : true;
  const verdict = decideSchedule({ ...base, online, safeToBlock });
  if (verdict.decision !== 'send') return;

  // Garante um único envio: quem muda queued -> sending leva; fica de fora se há comando direto em andamento.
  const operationRef = adminDb.doc(`tenants/${tenantId}/blocking_operations/${vehicleId}`);
  const operationId = randomUUID();
  const claimed = await adminDb.runTransaction(async tx => {
    const [current, operation] = await Promise.all([tx.get(doc.ref), tx.get(operationRef)]);
    if (current.get('status') !== 'queued' || Number(operation.get('pendingUntil') || 0) > Date.now()) return false;
    tx.update(doc.ref, { status: 'sending', operationId });
    tx.set(operationRef, { operationId, action, status: 'sending', pendingUntil: Date.now() + 30_000, requestedAt: Date.now(), requestedBy: doc.get('requestedBy'), role: doc.get('role'), trackerId, scheduled: true });
    return true;
  });
  if (!claimed) return;

  try {
    const command = action === 'block' ? profile!.block : profile!.unblock;
    const available = await traccarClient.getCommandTypes(device.id);
    if (!available.includes(command.type)) throw Object.assign(new Error('Comando não suportado pelo protocolo atual.'), { permanent: true });
    await traccarClient.sendCommand(device.id, command.type, command.attributes || {});
    const sentAt = Date.now();
    await operationRef.update({ status: 'sent', pendingUntil: 0, sentAt });
    await finish(doc.ref, 'sent');
    await audit(tenantId, `tracker.${action}.sent`, vehicleId, { trackerId, operationId });
  } catch (error: any) {
    const unknown = !(error instanceof TraccarHttpError) && !error?.permanent;
    await operationRef.update({ status: unknown ? 'unknown' : 'failed', pendingUntil: 0, failedAt: Date.now(), error: unknown ? 'Resultado do envio incerto.' : 'Não foi possível enviar o comando.' }).catch(() => undefined);
    await finish(doc.ref, unknown ? 'unknown' : 'failed', unknown ? 'Resultado do envio incerto.' : error.message).catch(() => undefined);
    await audit(tenantId, unknown ? 'tracker.command.unknown' : 'tracker.command.failed', vehicleId, { action, trackerId, operationId });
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
