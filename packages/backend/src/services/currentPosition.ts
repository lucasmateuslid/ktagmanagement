import { failoverMsFromMinutes, positionDivergence, primaryPosition, trackerPositionId, type PositionDivergence } from '@ktag/shared';

/** Minutos sem posição do rastreador para a tag assumir (`POSITION_FAILOVER_MINUTES`; padrão 15; 0 desliga). */
export const positionFailoverMs = () => failoverMsFromMinutes(process.env.POSITION_FAILOVER_MINUTES);

export type CurrentPosition = { tagId: string; timestamp: number; lat: number; lon: number; id?: string; address?: string | null };

export const validPosition = (point: CurrentPosition | null | undefined, now = Date.now()): point is CurrentPosition =>
  Boolean(point && point.tagId && Number.isFinite(point.timestamp) && point.timestamp > 0
    && point.timestamp <= now + 5 * 60_000 && Number.isFinite(point.lat) && Number.isFinite(point.lon)
    && point.lat >= -90 && point.lat <= 90 && point.lon >= -180 && point.lon <= 180
    && !(point.lat === 0 && point.lon === 0));

/** Never move a vehicle back in time or write a position for an obsolete assignment. */
export const canPromotePosition = (linkedTagId: string | null | undefined, incoming: CurrentPosition,
  previous: CurrentPosition | null | undefined, now = Date.now()) => {
  if (linkedTagId !== incoming.tagId || !validPosition(incoming, now)) return false;
  if (!previous || previous.tagId !== linkedTagId || !validPosition(previous, now)) return true;
  return incoming.timestamp > previous.timestamp || (incoming.timestamp === previous.timestamp && incoming.id === previous.id
    && incoming.lat === previous.lat && incoming.lon === previous.lon);
};

/**
 * A vehicle may have a tag and a tracker. `vehicle.lastPosition` is the PRIMARY position (`primaryPosition` in @ktag/shared):
 * the tracker's, whenever the tracker has reported; the tag is the redundancy. Contingency: when the tracker has been silent
 * for more than `positionFailoverMs()` and the tag reports something newer, the tag takes over, and the tracker takes back
 * as soon as it reports again. So, across sources, the incoming point is promoted only if it would be the primary against
 * the stored one; two points of the same source follow the usual rule (newer wins; the very same point is idempotent).
 */
export const canPromoteVehiclePosition = (linkedTagId: string | null | undefined, linkedTrackerId: string | null | undefined,
  incoming: CurrentPosition, previous: CurrentPosition | null | undefined, now = Date.now(), failoverMs = positionFailoverMs()) => {
  const activeIds = [linkedTagId, linkedTrackerId ? trackerPositionId(linkedTrackerId) : null].filter(Boolean);
  if (!activeIds.includes(incoming.tagId) || !validPosition(incoming, now)) return false;
  if (!previous || !activeIds.includes(previous.tagId) || !validPosition(previous, now)) return true;
  if (incoming.tagId !== previous.tagId) {
    const incomingIsTracker = incoming.tagId.startsWith('tracker:');
    return primaryPosition(incomingIsTracker ? previous : incoming, incomingIsTracker ? incoming : previous, now, failoverMs) === incoming;
  }
  if (incoming.timestamp !== previous.timestamp) return incoming.timestamp > previous.timestamp;
  return incoming.id === previous.id && incoming.lat === previous.lat && incoming.lon === previous.lon;
};

export const positionAgeMinutes = (timestamp: number | null | undefined, now = Date.now()) =>
  timestamp && Number.isFinite(timestamp) && timestamp <= now ? Math.floor((now - timestamp) / 60_000) : null;

export const afterVehicleLink = (positionTimestamp: number, linkedAt: unknown) =>
  !Number.isFinite(Number(linkedAt)) || Number(linkedAt) <= 0 || positionTimestamp >= Number(linkedAt);

export const distanceBetweenPositionsMeters = (
  first: Pick<CurrentPosition, 'lat' | 'lon'> | null | undefined,
  second: Pick<CurrentPosition, 'lat' | 'lon'> | null | undefined,
) => {
  if (!first || !second) return Number.POSITIVE_INFINITY;
  const radius = 6_371_000;
  const lat1 = first.lat * Math.PI / 180;
  const lat2 = second.lat * Math.PI / 180;
  const deltaLat = (second.lat - first.lat) * Math.PI / 180;
  const deltaLon = (second.lon - first.lon) * Math.PI / 180;
  const a = Math.sin(deltaLat / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return radius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const shouldPersistPosition = (
  previous: CurrentPosition | null | undefined,
  next: CurrentPosition,
  lastPersistAt: number | undefined,
  now = Date.now(),
  intervalMs = 300_000,
  distanceMeters = 30,
) => !previous
  || !lastPersistAt
  || now - lastPersistAt >= intervalMs
  || distanceBetweenPositionsMeters(previous, next) >= distanceMeters;

export const withoutUndefined = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;

/**
 * O documento da tag guarda a posição em DUAS formas: a normalizada (`tagId`, `lat`, `lon`, `timestamp`, gravada pelos
 * refreshes) e a crua do Traccar (`latitude`, `longitude`, `fixTime`, gravada por `xadTagRepository.persistPosition`).
 * Devolve sempre a normalizada; `tagId` ausente assume o do documento lido. `null` se não for um objeto.
 */
export const normalizeStoredPosition = (stored: unknown, fallbackTagId: string): (CurrentPosition & { vehicleId?: string }) | null => {
  if (!stored || typeof stored !== 'object') return null;
  const raw = stored as Record<string, any>;
  const explicit = Number(raw.timestamp);
  const timestamp = Number.isFinite(explicit) && explicit > 0 ? explicit : Date.parse(String(raw.fixTime || raw.deviceTime || raw.serverTime || ''));
  return { ...raw, tagId: raw.tagId ?? fallbackTagId, lat: Number(raw.lat ?? raw.latitude), lon: Number(raw.lon ?? raw.longitude), timestamp } as CurrentPosition & { vehicleId?: string };
};

/**
 * Última posição GRAVADA de uma fonte (tag ou rastreador) de um veículo, ou `null` se não vale para ele:
 * ponto de outro equipamento, de outro veículo, inválido, ou anterior ao vínculo atual (`linkedAt`).
 */
export const storedSourcePosition = (stored: unknown, source: { sourceId: string; vehicleId: string; linkedAt?: unknown }, now = Date.now()): CurrentPosition | null => {
  const point = normalizeStoredPosition(stored, source.sourceId);
  if (!validPosition(point, now) || point.tagId !== source.sourceId) return null;
  if (point.vehicleId && point.vehicleId !== source.vehicleId) return null;
  return afterVehicleLink(point.timestamp, source.linkedAt) ? point : null;
};

export interface VehiclePositionsSummary {
  /** Fonte da posição principal do veículo: o rastreador; a tag se ele não tem posição ou está mudo (contingência). `null` sem nenhuma. */
  current: 'tag' | 'tracker' | null;
  divergence: PositionDivergence;
}

export const summarizeVehiclePositions = (tag: CurrentPosition | null | undefined, tracker: CurrentPosition | null | undefined, now = Date.now(), failoverMs = positionFailoverMs()): VehiclePositionsSummary => {
  const chosen = primaryPosition(tag, tracker, now, failoverMs);
  return { current: !chosen ? null : chosen === tracker ? 'tracker' : 'tag', divergence: positionDivergence(tag, tracker, now) };
};
