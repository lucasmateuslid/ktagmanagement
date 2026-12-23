import type { LiveMapTrackedAsset, TraccarPosition } from '@ktag/shared';

/**
 * Quais rastreadores gerenciados (Concox, TrackerKing...) o tempo real do Traccar transmite ao mapa.
 * Só entra quem está registrado no Traccar, vinculado a um veículo que aponta de volta para ele, e cujo
 * aparelho não é reivindicado por outro cadastro: uma posição nunca pode chegar à empresa errada.
 */
export interface TrackerRow { tenantId: string; trackerId: string; vehicleId?: unknown; traccarDeviceId?: unknown; integrationStatus?: unknown }
export interface VehicleLink { tenantId: string; vehicleId: string; trackerId?: unknown }
export interface RealtimeTracker { tenantId: string; equipmentId: string; vehicleId: string; deviceId: number }

export function mapRealtimeTrackers(trackers: TrackerRow[], vehicles: VehicleLink[], alreadyMapped: ReadonlySet<number>): Map<number, RealtimeTracker> {
  const trackerOfVehicle = new Map(vehicles.map(vehicle => [`${vehicle.tenantId}/${vehicle.vehicleId}`, String(vehicle.trackerId || '')]));
  const claims = new Map<number, RealtimeTracker[]>();
  for (const tracker of trackers) {
    const deviceId = tracker.traccarDeviceId;
    const vehicleId = typeof tracker.vehicleId === 'string' ? tracker.vehicleId : '';
    if (!tracker.tenantId || !vehicleId || tracker.integrationStatus !== 'registered' || typeof deviceId !== 'number' || !Number.isInteger(deviceId)) continue;
    if (trackerOfVehicle.get(`${tracker.tenantId}/${vehicleId}`) !== tracker.trackerId) continue;
    claims.set(deviceId, [...(claims.get(deviceId) || []), { tenantId: tracker.tenantId, equipmentId: tracker.trackerId, vehicleId, deviceId }]);
  }
  const mapped = new Map<number, RealtimeTracker>();
  for (const [deviceId, owners] of claims) if (owners.length === 1 && !alreadyMapped.has(deviceId)) mapped.set(deviceId, owners[0]);
  return mapped;
}

/**
 * Ativo do mapa ao vivo para um rastreador. É o mesmo formato que `/live-map` monta, para o mapa aceitar sem tradução;
 * `linkedEntityId` é o veículo e também o filtro do cliente no WebSocket (cliente só recebe os veículos dele).
 */
export function trackerLiveAsset(tracker: { tenantId: string; trackerId: string; vehicleId: string }, raw: TraccarPosition, fixMs: number, now = Date.now()): LiveMapTrackedAsset {
  return {
    id: `tracker_${tracker.trackerId}`, equipmentId: tracker.trackerId, equipmentType: 'TRACKER', source: 'traccar', tenantId: tracker.tenantId,
    imei: tracker.trackerId, uniqueId: tracker.trackerId, traccarDeviceId: raw.deviceId, linkedEntityId: tracker.vehicleId,
    status: now - fixMs <= 300_000 ? 'online' : 'delayed',
    latitude: raw.latitude, longitude: raw.longitude, altitude: raw.altitude, speed: raw.speed, course: raw.course, valid: raw.valid,
    deviceTime: raw.deviceTime, fixTime: raw.fixTime, serverTime: raw.serverTime, address: raw.address || null, attributes: raw.attributes || {},
  } as LiveMapTrackedAsset;
}
