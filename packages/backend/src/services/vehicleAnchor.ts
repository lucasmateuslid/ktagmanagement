import { FieldValue } from 'firebase-admin/firestore';
import type { ManagedTracker, TraccarPosition } from '@ktag/shared';
import { adminDb } from './firebaseAdmin.js';
import { traccarClient } from './traccarClient.js';
import { assertTrackerDevice, getBlockingProfile } from './managedTrackerService.js';
import { assertCommandSupported, claimOperation, sendClaimed } from './blockingCommand.js';
import { queueSchedule } from './blockingSchedule.js';
import { sendPushToUsers } from './pushNotify.js';
import { decryptTenantValue } from './vehicleSearch.js';
import { positionFailoverMs } from './currentPosition.js';
import {
  anchorBlockRefusal, stepAnchor, type AnchorAction, type AnchorObservation, type AnchorProgress,
} from '../domain/anchor.js';

/**
 * Âncora no servidor: uma por veículo, guardada em `vehicle_anchors/{empresa}__{veículo}` (como o agendamento de bloqueio).
 * O worker vigia as armadas, compara cada posição nova com o raio e, ao sair, avisa por push e, se escolhido, bloqueia
 * pelo mesmo envio do botão do app. A velocidade não impede o bloqueio: o corte fica com a configuração do rastreador.
 *
 * Contingência: se o rastreador está sem posição há mais que `POSITION_FAILOVER_MINUTES` (a mesma regra da posição principal
 * do veículo) e a tag do veículo tem posição mais nova, a âncora passa a vigiar a posição da tag, e volta ao rastreador
 * quando ele comunica de novo. O comando de bloqueio continua indo ao rastreador (se estiver offline, fica na fila).
 */
export type AnchorStatus = 'armed' | 'triggered';
export type BlockOutcome = 'sent' | 'queued' | 'failed' | 'unknown' | 'refused' | 'none';
export interface AnchorTarget { kind: 'tracker' | 'tag'; deviceId: number; trackerId?: string; tagId?: string }
export interface AnchorDoc {
  tenantId: string; vehicleId: string; status: AnchorStatus; action: AnchorAction; radiusM: number;
  centerLat: number; centerLon: number; centerFixAt: number; centerLabel?: string; armedAt: number;
  createdBy: string; role: string; clientId?: string | null; target: AnchorTarget;
  triggeredAt?: number; triggeredLat?: number; triggeredLon?: number; distanceM?: number; blockOutcome?: BlockOutcome; blockNote?: string;
  /** De qual equipamento veio a posição que disparou (a tag, quando assumiu por o rastreador estar sem comunicar). */
  triggeredSource?: 'tracker' | 'tag';
}
export type PublicAnchor = Omit<AnchorDoc, 'tenantId' | 'createdBy' | 'role' | 'clientId' | 'target'>;

export const anchorId = (tenantId: string, vehicleId: string) => `${tenantId}__${vehicleId}`;
const anchorRef = (tenantId: string, vehicleId: string) => adminDb.doc(`vehicle_anchors/${anchorId(tenantId, vehicleId)}`);

export function presentAnchor(doc: AnchorDoc): PublicAnchor {
  const { tenantId: _t, createdBy: _c, role: _r, clientId: _k, target: _g, ...rest } = doc;
  return rest;
}

export async function getAnchor(tenantId: string, vehicleId: string): Promise<AnchorDoc | null> {
  const snap = await anchorRef(tenantId, vehicleId).get();
  return snap.exists ? (snap.data() as AnchorDoc) : null;
}

export async function saveAnchor(doc: AnchorDoc): Promise<void> { await anchorRef(doc.tenantId, doc.vehicleId).set(doc); }
export async function removeAnchor(tenantId: string, vehicleId: string): Promise<boolean> {
  const ref = anchorRef(tenantId, vehicleId);
  const snap = await ref.get();
  if (!snap.exists) return false;
  await ref.delete();
  return true;
}

/** Qual aparelho do Traccar acompanha o veículo: o rastreador vinculado e registrado; senão a tag integrada. */
export async function resolveAnchorTarget(tenantId: string, vehicle: FirebaseFirestore.DocumentSnapshot): Promise<AnchorTarget | null> {
  const trackerId = String(vehicle.get('trackerId') || '');
  if (trackerId) {
    const tracker = await adminDb.doc(`tenants/${tenantId}/trackers/${trackerId}`).get();
    const deviceId = tracker.get('traccarDeviceId');
    if (tracker.exists && tracker.get('vehicleId') === vehicle.id && tracker.get('integrationStatus') === 'registered' && Number.isInteger(deviceId)) return { kind: 'tracker', trackerId, deviceId };
  }
  const tagId = String(vehicle.get('tagId') || '');
  if (tagId) {
    const tag = await adminDb.doc(`tenants/${tenantId}/tags/${tagId}`).get();
    const deviceId = tag.get('traccarDeviceId');
    if (tag.exists && Number.isInteger(deviceId)) return { kind: 'tag', tagId, deviceId };
  }
  return null;
}

export const observationOf = (position: TraccarPosition | null): AnchorObservation | null => position ? {
  positionId: String(position.id), lat: position.latitude, lon: position.longitude, valid: position.valid !== false,
  fixMs: Date.parse(position.fixTime || position.deviceTime || position.serverTime || ''),
} : null;

// ── vigia ────────────────────────────────────────────────────────────────────────────────────────

const armed = new Map<string, AnchorDoc>();
const progressOf = new Map<string, AnchorProgress & { armedAt: number; source?: 'tracker' | 'tag' }>();

/**
 * Mantém na memória as âncoras armadas com um ouvinte do Firestore: depois da carga inicial só há leitura
 * quando uma âncora muda, então vigiar a cada 20 s não custa leituras. Se o ouvinte cair, reabre e recarrega.
 */
export function watchAnchors(): () => void {
  let stopped = false; let unsubscribe: (() => void) | null = null; let retry: NodeJS.Timeout | undefined;
  const open = () => {
    let first = true;
    unsubscribe = adminDb.collection('vehicle_anchors').where('status', '==', 'armed').onSnapshot(snapshot => {
      if (first) { armed.clear(); first = false; }
      for (const change of snapshot.docChanges()) {
        if (change.type === 'removed') { armed.delete(change.doc.id); progressOf.delete(change.doc.id); }
        else armed.set(change.doc.id, change.doc.data() as AnchorDoc);
      }
    }, error => {
      console.warn(JSON.stringify({ event: 'anchor.watch.failed', error: error.message }));
      unsubscribe = null;
      if (!stopped) retry = setTimeout(open, 15_000);
    });
  };
  open();
  return () => { stopped = true; clearTimeout(retry); unsubscribe?.(); armed.clear(); progressOf.clear(); };
}

export interface MonitorDeps {
  getPosition: (deviceId: number) => Promise<TraccarPosition | null>;
  fire: (anchor: AnchorDoc, obs: AnchorObservation, distanceM: number, source?: 'tracker' | 'tag') => Promise<void>;
  /** Aparelho Traccar da tag do veículo (contingência). Sem isto a âncora só vigia o aparelho do alvo. */
  tagDeviceOf?: (anchor: AnchorDoc) => Promise<number | null>;
  now?: () => number;
  /** Minutos de silêncio do rastreador para vigiar a tag (padrão: `POSITION_FAILOVER_MINUTES`; 0 desliga). */
  failoverMs?: number;
}

/** O aparelho da tag muda raramente: lê o veículo e a tag no máximo a cada 10 min por âncora, e só quando o rastreador está mudo. */
const TAG_DEVICE_TTL_MS = 10 * 60_000;
const tagDevices = new Map<string, { deviceId: number | null; at: number }>();
async function resolveTagDevice(anchor: AnchorDoc): Promise<number | null> {
  const key = anchorId(anchor.tenantId, anchor.vehicleId);
  const known = tagDevices.get(key);
  if (known && Date.now() - known.at < TAG_DEVICE_TTL_MS) return known.deviceId;
  const vehicle = await adminDb.doc(`tenants/${anchor.tenantId}/vehicles/${anchor.vehicleId}`).get();
  const tagId = String(vehicle.get('tagId') || '');
  let deviceId: number | null = null;
  if (tagId) {
    const tag = await adminDb.doc(`tenants/${anchor.tenantId}/tags/${tagId}`).get();
    const candidate = tag.get('traccarDeviceId');
    if (tag.exists && Number.isInteger(candidate)) deviceId = candidate;
  }
  tagDevices.set(key, { deviceId, at: Date.now() });
  return deviceId;
}
const liveDeps: MonitorDeps = {
  getPosition: id => traccarClient.getLatestPositionForDevice(id), fire: (anchor, obs, distanceM, source) => fireAnchor(anchor, obs, distanceM, source),
  tagDeviceOf: resolveTagDevice,
};

/**
 * Observação que a âncora deve usar: a do aparelho do alvo; se o alvo é um rastreador mudo (sem posição ou com a última há
 * mais que o limite) e a tag do veículo tem uma posição válida mais nova, a da tag. Mesma regra de `primaryPosition`.
 */
async function observe(anchor: AnchorDoc, deps: MonitorDeps): Promise<{ obs: AnchorObservation | null; source: 'tracker' | 'tag' }> {
  const own = observationOf(await deps.getPosition(anchor.target.deviceId));
  const fallback = { obs: own, source: anchor.target.kind } as const;
  const failoverMs = deps.failoverMs ?? positionFailoverMs();
  if (anchor.target.kind !== 'tracker' || !deps.tagDeviceOf || !(failoverMs > 0)) return fallback;
  const now = (deps.now ?? Date.now)();
  const silent = !own || !own.valid || !Number.isFinite(own.fixMs) || now - own.fixMs > failoverMs;
  if (!silent) return fallback;
  const tagDevice = await deps.tagDeviceOf(anchor);
  if (tagDevice == null) return fallback;
  const tagObs = observationOf(await deps.getPosition(tagDevice));
  if (tagObs && tagObs.valid && Number.isFinite(tagObs.fixMs) && (!own || !own.valid || !Number.isFinite(own.fixMs) || tagObs.fixMs > own.fixMs)) return { obs: tagObs, source: 'tag' };
  return fallback;
}

/** Uma rodada: lê a posição atual de cada aparelho com âncora armada e dispara as que saíram do raio. */
export async function processAnchors(anchors: Map<string, AnchorDoc> = armed, deps: MonitorDeps = liveDeps): Promise<number> {
  const entries = [...anchors.entries()];
  let fired = 0;
  for (let offset = 0; offset < entries.length; offset += 5) {
    await Promise.all(entries.slice(offset, offset + 5).map(async ([id, anchor]) => {
      try {
        let progress = progressOf.get(id);
        if (!progress || progress.armedAt !== anchor.armedAt) progress = { outside: 0, armedAt: anchor.armedAt };
        const { obs, source } = await observe(anchor, deps);
        // Trocar de equipamento zera a contagem: a confirmação de "saiu do raio" precisa vir de posições do mesmo aparelho.
        if (progress.source && progress.source !== source) progress = { ...progress, outside: 0 };
        const step = stepAnchor(anchor, progress, obs);
        progressOf.set(id, { ...step.progress, armedAt: anchor.armedAt, source });
        if (step.trigger && obs) { anchors.delete(id); progressOf.delete(id); fired++; await deps.fire(anchor, obs, step.distanceM!, source); }
      } catch (error) { console.warn(JSON.stringify({ event: 'anchor.check.failed', anchorId: id, error: (error as Error).message })); }
    }));
  }
  return fired;
}

// ── disparo ──────────────────────────────────────────────────────────────────────────────────────

/** O Firestore recusa campos `undefined` (e recusa de forma síncrona): a auditoria os descarta e nunca derruba o disparo. */
export const withoutUndefined = (fields: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));

async function audit(tenantId: string, event: string, vehicleId: string, extra: Record<string, unknown> = {}): Promise<void> {
  try {
    await adminDb.collection(`tenants/${tenantId}/audit_logs`).add({ userId: 'vps-worker', event, entityId: vehicleId, source: 'anchor', ...withoutUndefined(extra), timestamp: FieldValue.serverTimestamp() });
  } catch (error) { console.warn(JSON.stringify({ event: 'anchor.audit.failed', auditEvent: event, error: (error as Error).message })); }
}

/** Marca a âncora como disparada, uma única vez (se outra rodada ou o usuário mexeu antes, devolve false). */
async function claimTrigger(anchor: AnchorDoc, obs: AnchorObservation, distanceM: number, source: 'tracker' | 'tag'): Promise<boolean> {
  const ref = anchorRef(anchor.tenantId, anchor.vehicleId);
  return adminDb.runTransaction(async tx => {
    const current = await tx.get(ref);
    if (!current.exists || current.get('status') !== 'armed' || current.get('armedAt') !== anchor.armedAt) return false;
    tx.update(ref, { status: 'triggered', triggeredAt: Date.now(), triggeredLat: obs.lat, triggeredLon: obs.lon, distanceM: Math.round(distanceM), blockOutcome: 'none', triggeredSource: source });
    return true;
  });
}

async function tryBlock(anchor: AnchorDoc, vehicle: FirebaseFirestore.DocumentSnapshot, tenant: FirebaseFirestore.DocumentSnapshot): Promise<{ outcome: BlockOutcome; note?: string }> {
  const trackerId = anchor.target.trackerId || '';
  const trackerSnap = trackerId ? await adminDb.doc(`tenants/${anchor.tenantId}/trackers/${trackerId}`).get() : null;
  const tracker = trackerSnap?.exists ? ({ id: trackerSnap.id, ...trackerSnap.data() } as ManagedTracker) : null;
  const profile = tracker ? await getBlockingProfile(tracker.modelId).catch(() => null) : null;
  const client = anchor.clientId ? await adminDb.doc(`tenants/${anchor.tenantId}/clients/${anchor.clientId}`).get() : null;
  const createdByClient = anchor.role === 'client';
  const refusal = anchorBlockRefusal({
    action: anchor.action, tenantBlockingEnabled: tenant.get('settings.blockingEnabled') === true,
    trackerLinked: Boolean(tracker && vehicle.get('trackerId') === tracker.id && tracker.vehicleId === anchor.vehicleId), blockingDisabled: tracker?.blockingDisabled === true,
    profileApproved: Boolean(profile),
    createdByClient, clientAllowed: !createdByClient || (vehicle.get('clientId') === anchor.clientId && vehicle.get('clientBlockingAllowed') === true && client?.get('hasAccess') === true),
  });
  if (refusal) return { outcome: 'refused', note: refusal };

  const command = profile!.block;
  const device = await assertTrackerDevice(anchor.tenantId, tracker!);
  const queue = async (note: string) => {
    await queueSchedule({ tenantId: anchor.tenantId, vehicleId: anchor.vehicleId, trackerId: tracker!.id, action: 'block', userId: anchor.createdBy, role: anchor.role });
    return { outcome: 'queued' as const, note };
  };
  if (device.status !== 'online') return queue('Aparelho offline: o bloqueio sai quando ele voltar.');
  try {
    await assertCommandSupported(device.id, command);
    const claim = await claimOperation({ tenantId: anchor.tenantId, vehicleId: anchor.vehicleId, trackerId: tracker!.id, deviceId: device.id, action: 'block', userId: anchor.createdBy, role: anchor.role, source: 'anchor' });
    await sendClaimed({ tenantId: anchor.tenantId, vehicleId: anchor.vehicleId, trackerId: tracker!.id, deviceId: device.id, action: 'block', command, operationId: claim!.operationId, ref: claim!.ref, userId: 'vps-worker', auditExtra: { source: 'anchor' } });
    return { outcome: 'sent' };
  } catch (error: any) {
    if (error?.unknownResult) return { outcome: 'unknown', note: 'Não sabemos se o comando chegou.' };
    if (error?.status === 409 && /já foi enviado/.test(String(error.message))) return { outcome: 'sent', note: 'Bloqueio já tinha sido pedido há instantes.' };
    return queue('O envio falhou: o bloqueio fica na fila e sai quando o aparelho aceitar.');
  }
}

const OUTCOME_TEXT: Record<BlockOutcome, string> = {
  sent: 'Bloqueio solicitado ao equipamento.', queued: 'Bloqueio na fila: sai quando o aparelho voltar.', failed: 'Bloqueio não enviado.',
  unknown: 'Bloqueio com resultado incerto.', refused: 'Bloqueio não feito.', none: '',
};

/** Âncora saiu do raio: reserva o disparo, bloqueia se escolhido (antes de avisar: é o que não pode esperar) e avisa. */
export async function fireAnchor(anchor: AnchorDoc, obs: AnchorObservation, distanceM: number, source: 'tracker' | 'tag' = anchor.target.kind): Promise<void> {
  if (!(await claimTrigger(anchor, obs, distanceM, source))) return;
  const [tenant, vehicle] = await Promise.all([adminDb.doc(`tenants/${anchor.tenantId}`).get(), adminDb.doc(`tenants/${anchor.tenantId}/vehicles/${anchor.vehicleId}`).get()]);
  await audit(anchor.tenantId, 'anchor.triggered', anchor.vehicleId, { distanceM: Math.round(distanceM), radiusM: anchor.radiusM, action: anchor.action, source });

  let result: { outcome: BlockOutcome; note?: string } = { outcome: 'none' };
  if (anchor.action === 'notify_block') {
    try { result = await tryBlock(anchor, vehicle, tenant); }
    catch (error) { result = { outcome: 'failed', note: 'Não foi possível pedir o bloqueio.' }; console.warn(JSON.stringify({ event: 'anchor.block.failed', anchorId: anchorId(anchor.tenantId, anchor.vehicleId), error: (error as Error).message })); }
    await audit(anchor.tenantId, 'anchor.block', anchor.vehicleId, { outcome: result.outcome, note: result.note });
  }
  await anchorRef(anchor.tenantId, anchor.vehicleId).update({ blockOutcome: result.outcome, ...(result.note ? { blockNote: result.note } : {}) }).catch(() => undefined);

  // Quem recebe: o criador e, se há cliente, os acessos aprovados dele.
  const recipients = new Set<string>([anchor.createdBy]);
  const clientId = String(anchor.clientId || vehicle.get('clientId') || '');
  if (clientId) {
    const users = await adminDb.collection(`tenants/${anchor.tenantId}/users`).where('clientId', '==', clientId).get().catch(() => null);
    users?.docs.filter(doc => doc.get('role') === 'client' && doc.get('status') === 'approved').forEach(doc => recipients.add(String(doc.get('id') || doc.id)));
  }
  const plate = decryptTenantValue(anchor.tenantId, vehicle.get('plate')).trim() || 'Veículo';
  const meters = Math.round(distanceM);
  const push = await sendPushToUsers(anchor.tenantId, recipients, {
    title: `Âncora: ${plate} saiu do raio`,
    body: `A ${meters >= 1000 ? `${(meters / 1000).toFixed(1).replace('.', ',')} km` : `${meters} m`} do ponto ancorado.${anchor.target.kind === 'tracker' && source === 'tag' ? ' Posição da tag: o rastreador está sem comunicar.' : ''} ${OUTCOME_TEXT[result.outcome]}`.trim(), url: '/#/map',
  }).catch(error => ({ sent: 0, reason: (error as Error).message }));
  await audit(anchor.tenantId, 'anchor.notified', anchor.vehicleId, { sent: push.sent, reason: push.reason });
}
