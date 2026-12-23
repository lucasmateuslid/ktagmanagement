import {
  communicationBand,
  type CommunicationBand, type ManagedTracker, type TraccarDevice, type TraccarPosition,
  type TrackerCommandOption, type TrackerLogEntry, type TrackerServerConfig, type TrackerStatusEntry, type TrackerStatusResponse,
} from '@ktag/shared';
import { adminDb } from './firebaseAdmin.js';
import { traccarClient } from './traccarClient.js';

const asMs = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value === 'string' && value) { const parsed = Date.parse(value); return Number.isFinite(parsed) && parsed > 0 ? parsed : null; }
  if (value && typeof (value as any).toMillis === 'function') return (value as any).toMillis();
  return null;
};
const asBool = (value: unknown): boolean | null => (typeof value === 'boolean' ? value : value === 'true' ? true : value === 'false' ? false : null);
const asNum = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

export type StatusInputs = {
  tracker: ManagedTracker;
  device?: TraccarDevice | null;
  position?: TraccarPosition | null;
  simLastAt?: number | null;
  vehicleLastAt?: number | null;
  /** O Traccar foi consultado e falhou: sem outra fonte, a faixa vira "unknown". */
  traccarFailed?: boolean;
  now?: number;
};

/** Combina as fontes em cadeia: Traccar → cache no documento → posição do veículo → chip. */
export function deriveTrackerStatus(input: StatusInputs): TrackerStatusEntry {
  const { tracker, device, position, now = Date.now() } = input;
  const attrs = (position?.attributes || {}) as Record<string, unknown>;
  let lastConnectionAt: number | null = null;
  let lastPositionAt: number | null = null;
  let source: TrackerStatusEntry['source'] = 'none';
  if (device || position) {
    lastConnectionAt = asMs(device?.lastUpdate) ?? asMs(position?.serverTime) ?? (device?.status === 'online' ? now : null);
    lastPositionAt = asMs(position?.fixTime) ?? asMs(position?.deviceTime);
    if (lastConnectionAt || lastPositionAt) source = 'traccar';
  }
  if (source === 'none') {
    const cached = asMs(tracker.lastCommunicationAt) ?? asMs(input.vehicleLastAt);
    if (cached) { lastConnectionAt = cached; lastPositionAt = asMs(tracker.lastPosition?.timestamp) ?? asMs(input.vehicleLastAt); source = 'cache'; }
  }
  if (source === 'none' && input.simLastAt) { lastConnectionAt = input.simLastAt; source = 'sim'; }
  const band: CommunicationBand = source === 'none' ? (input.traccarFailed ? 'unknown' : 'never') : communicationBand(lastConnectionAt, now);
  const cachedTelemetry = (tracker.lastTelemetry || {}) as Record<string, unknown>;
  const power = asNum(attrs.power) ?? asNum(attrs.externalPower);
  const charge = asBool(attrs.charge);
  return {
    id: tracker.id, band, lastConnectionAt, lastPositionAt, source,
    ignition: source === 'traccar' ? asBool(attrs.ignition) : source === 'cache' ? asBool(cachedTelemetry.ignition) : null,
    blocked: asBool(attrs.blocked) ?? (typeof tracker.blockedState === 'boolean' ? tracker.blockedState : null),
    charging: source === 'traccar' ? (charge ?? (power !== null ? power > 6 : null)) : source === 'cache' ? asBool(cachedTelemetry.charging) : null,
    batteryLevel: asNum(attrs.batteryLevel), powerVoltage: source === 'traccar' ? power : source === 'cache' ? asNum(cachedTelemetry.powerVoltage) : null,
  };
}

/** Host/porta TCP e UDP a partir do ambiente; protocolo sem host ou com porta inválida some. */
export function parseServerConfig(env: Record<string, string | undefined> = process.env): TrackerServerConfig {
  const read = (proto: 'TCP' | 'UDP') => {
    const host = (env[`TRACKER_SERVER_${proto}_HOST`] || '').trim();
    const port = Number(env[`TRACKER_SERVER_${proto}_PORT`]);
    if (!host || !/^[A-Za-z0-9.-]+$/.test(host) || !Number.isInteger(port) || port < 1 || port > 65535) return undefined;
    return { host, port };
  };
  return { tcp: read('TCP'), udp: read('UDP') };
}

export const COMMAND_CATALOG: Record<string, { label: string; description: string; traccarType?: string; needsBlocking?: 'block' | 'unblock' }> = {
  block: { label: 'Bloquear veículo', description: 'Corta a ignição. Exige veículo parado e posição recente.', needsBlocking: 'block' },
  unblock: { label: 'Desbloquear veículo', description: 'Restaura a ignição.', needsBlocking: 'unblock' },
  position_single: { label: 'Solicitar posição', description: 'Pede uma posição imediata ao equipamento.', traccarType: 'positionSingle' },
  reboot: { label: 'Reiniciar equipamento', description: 'Reinicia o módulo do rastreador.', traccarType: 'rebootDevice' },
};

/** O bloqueio vale para todo equipamento de um modelo homologado; só uma exceção por equipamento (`blockingDisabled`) o tira. */
export function buildCommandOptions(tracker: ManagedTracker, tenantBlockingEnabled: boolean, modelHomologated: boolean): TrackerCommandOption[] {
  const registered = tracker.integrationStatus === 'registered' && Number.isInteger(tracker.traccarDeviceId);
  return Object.entries(COMMAND_CATALOG).map(([key, def]) => {
    let disabledReason: string | undefined;
    if (tracker.active === false) disabledReason = 'Equipamento inativo.';
    else if (!registered) disabledReason = 'Equipamento não sincronizado com o Traccar.';
    else if (def.needsBlocking && !tenantBlockingEnabled) disabledReason = 'Bloqueio não liberado para esta empresa.';
    else if (def.needsBlocking && !modelHomologated) disabledReason = 'Modelo ainda não homologado para bloqueio.';
    else if (def.needsBlocking && tracker.blockingDisabled === true) disabledReason = 'Bloqueio desativado neste equipamento.';
    return { key, label: def.label, description: def.description, ...(disabledReason ? { disabledReason } : {}) };
  });
}

export const PROTOCOL_UNSUPPORTED = 'Comando não suportado pelo protocolo deste equipamento.';

/**
 * Marca como indisponível o que o protocolo do equipamento (segundo o Traccar) não oferece,
 * para a tela não deixar escolher e só falhar depois da confirmação.
 * `supportedTypes` nulo (Traccar fora do ar) mantém as opções como estão; o envio revalida.
 */
export function applyProtocolSupport(
  options: TrackerCommandOption[],
  supportedTypes: string[] | null,
  blockingTypes: { block?: string; unblock?: string } = {},
): TrackerCommandOption[] {
  if (!supportedTypes) return options;
  const supported = new Set(supportedTypes);
  return options.map(option => {
    if (option.disabledReason) return option;
    const def = COMMAND_CATALOG[option.key];
    const type = def?.needsBlocking ? blockingTypes[def.needsBlocking] : def?.traccarType;
    if (!type || supported.has(type)) return option;
    return { ...option, disabledReason: PROTOCOL_UNSUPPORTED };
  });
}

const EVENT_TEXT: Record<string, string> = {
  'tracker.created': 'Equipamento cadastrado',
  'tracker.updated': 'Cadastro do equipamento editado',
  'tracker.deleted': 'Equipamento excluído',
  'tracker.linked': 'Vinculado a um veículo',
  'tracker.unlinked': 'Desvinculado do veículo',
  'tracker.activated': 'Equipamento ativado',
  'tracker.deactivated': 'Equipamento desativado',
  'tracker.block.sent': 'Comando de bloqueio enviado',
  'tracker.unblock.sent': 'Comando de desbloqueio enviado',
  'tracker.command.failed': 'Comando recusado pelo equipamento ou pelo servidor',
  'tracker.command.unknown': 'Comando com resultado incerto',
};
export function describeAuditEvent(event: unknown, data: Record<string, any> = {}): string {
  const key = String(event || '');
  if (key === 'tracker.blocking.changed') return data.enabled ? 'Bloqueio habilitado no equipamento' : 'Bloqueio desativado no equipamento';
  if (key === 'tracker.command.sent') return `Comando enviado: ${data.label || data.command || 'comando'}`;
  return EVENT_TEXT[key] || 'Registro do equipamento';
}

export function paginateLog(entries: TrackerLogEntry[], limit: number, before?: number) {
  const sorted = [...entries].sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
  const filtered = before ? sorted.filter(entry => entry.at < before) : sorted;
  const items = filtered.slice(0, limit);
  return { items, nextCursor: filtered.length > limit ? items[items.length - 1].at : null };
}

const STATUS_TTL_MS = 20_000;
const FORCE_MIN_MS = 5_000;
const statusCache = new Map<string, { at: number; value: TrackerStatusResponse }>();
const inflight = new Map<string, Promise<TrackerStatusResponse>>();
export const clearTrackerStatusCache = (tenantId?: string) => { if (tenantId) statusCache.delete(tenantId); else statusCache.clear(); };

export async function getTrackerStatus(tenantId: string, force = false): Promise<TrackerStatusResponse> {
  const cached = statusCache.get(tenantId);
  const age = cached ? Date.now() - cached.at : Infinity;
  if (cached && age < (force ? FORCE_MIN_MS : STATUS_TTL_MS)) return cached.value;
  const pending = inflight.get(tenantId);
  if (pending) return pending;
  const run = computeStatus(tenantId).then(value => { statusCache.set(tenantId, { at: Date.now(), value }); return value; }).finally(() => inflight.delete(tenantId));
  inflight.set(tenantId, run);
  return run;
}

async function computeStatus(tenantId: string): Promise<TrackerStatusResponse> {
  const now = Date.now();
  const [trackerSnap, simSnap] = await Promise.all([
    adminDb.collection(`tenants/${tenantId}/trackers`).get(),
    adminDb.collection(`tenants/${tenantId}/sim_cards`).get(),
  ]);
  const trackers = trackerSnap.docs.map(doc => ({ ...doc.data(), id: doc.id }) as ManagedTracker);
  const simLast = new Map(simSnap.docs.map(doc => [doc.id, asMs(doc.get('lastCommunicationAt'))]));
  const vehicleIds = [...new Set(trackers.map(tracker => tracker.vehicleId).filter(Boolean) as string[])];
  // Horário da posição atual do veículo e de qual equipamento ela é: só serve de pista para um rastreador se for dele
  // (em contingência a posição do veículo é a da tag e não pode fazer um rastreador mudo parecer vivo).
  const vehicleLast = new Map<string, { at: number | null; positionId: string }>();
  if (vehicleIds.length) {
    const vehicles = await adminDb.getAll(...vehicleIds.map(id => adminDb.doc(`tenants/${tenantId}/vehicles/${id}`)));
    vehicles.forEach(vehicle => vehicleLast.set(vehicle.id, { at: asMs(vehicle.get('lastPosition.timestamp')) ?? asMs(vehicle.get('lastPositionUpdatedAt')), positionId: String(vehicle.get('lastPosition.tagId') || '') }));
  }

  let warning: string | undefined;
  const devices = new Map<number, TraccarDevice>();
  const positions = new Map<number, TraccarPosition>();
  let traccarFailed = false;
  const needsTraccar = trackers.some(tracker => Number.isInteger(tracker.traccarDeviceId));
  if (needsTraccar && !traccarClient.safeConfig.configured) {
    traccarFailed = true; warning = 'Traccar não configurado; usando os últimos dados conhecidos.';
  } else if (needsTraccar) {
    try {
      const [deviceList, positionList] = await Promise.all([traccarClient.getDevices(), traccarClient.getLatestPositions()]);
      deviceList.forEach(device => devices.set(device.id, device));
      positionList.forEach(position => positions.set(position.deviceId, position));
    } catch {
      traccarFailed = true; warning = 'Traccar indisponível; usando os últimos dados conhecidos.';
    }
  }

  const items = trackers.map(tracker => deriveTrackerStatus({
    tracker,
    device: tracker.traccarDeviceId != null ? devices.get(tracker.traccarDeviceId) : null,
    position: tracker.traccarDeviceId != null ? positions.get(tracker.traccarDeviceId) : null,
    simLastAt: tracker.simCardId ? simLast.get(tracker.simCardId) : null,
    vehicleLastAt: (last => last && last.positionId === `tracker:${tracker.id}` ? last.at : null)(tracker.vehicleId ? vehicleLast.get(tracker.vehicleId) : undefined),
    traccarFailed: traccarFailed && Number.isInteger(tracker.traccarDeviceId),
    now,
  }));

  // Cache no documento (limitado: só quando o Traccar traz algo >5 min mais novo que o gravado).
  const stale = items.filter(item => {
    if (item.source !== 'traccar' || !item.lastConnectionAt) return false;
    const current = trackers.find(tracker => tracker.id === item.id);
    return item.lastConnectionAt > (current?.lastCommunicationAt || 0) + 5 * 60_000;
  }).slice(0, 400);
  if (stale.length) {
    const batch = adminDb.batch();
    stale.forEach(item => {
      const tracker = trackers.find(candidate => candidate.id === item.id)!;
      const position = tracker.traccarDeviceId != null ? positions.get(tracker.traccarDeviceId) : null;
      batch.update(adminDb.doc(`tenants/${tenantId}/trackers/${item.id}`), {
        lastCommunicationAt: item.lastConnectionAt,
        ...(position ? { lastPosition: { lat: position.latitude, lon: position.longitude, timestamp: item.lastPositionAt || item.lastConnectionAt } } : {}),
        lastTelemetry: { ignition: item.ignition, charging: item.charging, powerVoltage: item.powerVoltage },
      });
    });
    batch.commit().catch(error => console.error('Falha ao gravar cache de comunicação dos rastreadores:', error?.message || error));
  }
  return { items, generatedAt: now, ...(warning ? { warning } : {}) };
}
