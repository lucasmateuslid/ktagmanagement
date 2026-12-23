import { newestPosition, positionDivergence, trackerPositionId, type PositionDivergence } from '@ktag/shared';
import type { Client, LocationHistory, Tag, Vehicle } from '../../../types';
import { vehicleDisplayTagId } from './vehicleTracking';
import { hasValidCoordinates } from './livemapFilters';

export type FleetStatus = 'all' | 'online' | 'delayed' | 'offline' | 'no_position';
export type FleetLocationIndex = Map<string, LocationHistory[]>;

export function indexFleetLocations(locations: LocationHistory[]): FleetLocationIndex {
  const index: FleetLocationIndex = new Map();
  locations.forEach(location => {
    if (!location.tagId || !hasValidCoordinates(location)) return;
    const values = index.get(location.tagId) || [];
    values.push(location);
    index.set(location.tagId, values);
  });
  return index;
}

export interface VehicleSourceLocations { tag?: LocationHistory; tracker?: LocationHistory }

/** Última posição de cada fonte (tag e rastreador) do veículo, já limitada ao próprio veículo. */
export function vehicleSourceLocations(vehicle: Vehicle, locations: LocationHistory[], index?: FleetLocationIndex): VehicleSourceLocations {
  const latestOf = (id: string): LocationHistory | undefined => (index ? index.get(id) || [] : locations.filter(location => location.tagId === id && hasValidCoordinates(location)))
    .filter(location => !location.vehicleId || location.vehicleId === vehicle.id)
    .reduce<LocationHistory | undefined>((latest, location) => !latest || location.timestamp > latest.timestamp ? location : latest, undefined);
  return {
    ...(vehicle.tagId ? { tag: latestOf(vehicle.tagId) } : {}),
    ...(vehicle.trackerId ? { tracker: latestOf(trackerPositionId(vehicle.trackerId)) } : {}),
  };
}

/** Posição atual do veículo: a mais recente das duas fontes; empate de horário fica com o rastreador (`newestPosition`). */
export function vehicleLocation(vehicle: Vehicle, locations: LocationHistory[], index?: FleetLocationIndex) {
  const { tag, tracker } = vehicleSourceLocations(vehicle, locations, index);
  return newestPosition(tag, tracker) ?? undefined;
}

/**
 * Posição do veículo aberto (painel e foco do mapa). Com tag E rastreador é sempre a mais recente das duas, mesmo que o
 * veículo tenha sido aberto pelo id da outra fonte (a ficha e a lista abrem pelo id da tag). Senão, a do id aberto.
 */
export function selectedVehicleLocation(vehicle: Vehicle | undefined, locations: LocationHistory[], selectedId: string, index?: FleetLocationIndex) {
  if (vehicle?.tagId && vehicle.trackerId) {
    const newest = vehicleLocation(vehicle, locations, index);
    if (newest) return newest;
  }
  return locations.find(location => location.tagId === selectedId);
}

/** Tag x rastreador do veículo: distância, diferença de horário e se divergem (ver `positionDivergence`). */
export function vehicleDivergence(vehicle: Vehicle, locations: LocationHistory[], now = Date.now(), index?: FleetLocationIndex): PositionDivergence {
  const { tag, tracker } = vehicleSourceLocations(vehicle, locations, index);
  return positionDivergence(tag, tracker, now);
}

export function fleetStatus(vehicle: Vehicle, locations: LocationHistory[], now = Date.now(), communicationSeen = new Set<string>(), index?: FleetLocationIndex): Exclude<FleetStatus, 'all'> {
  const location = vehicleLocation(vehicle, locations, index);
  if (!location || !Number.isFinite(location.timestamp) || location.timestamp <= 0) {
    const previous = vehicle.lastPosition;
    const validPrevious = previous && previous.timestamp > 0 && (previous.tagId === vehicle.tagId || previous.tagId === `tracker:${vehicle.trackerId}`);
    return validPrevious || (vehicle.tagId && communicationSeen.has(vehicle.tagId)) ? 'offline' : 'no_position';
  }
  const age = now - location.timestamp;
  if (age >= 0 && age <= 5 * 60_000) return 'online';
  if (age >= 0 && age <= 12 * 60 * 60_000) return 'delayed';
  return 'offline';
}

export function fleetCounts(vehicles: Vehicle[], locations: LocationHistory[], now = Date.now(), communicationSeen = new Set<string>(), index = indexFleetLocations(locations)) {
  const counts = { all: vehicles.length, online: 0, delayed: 0, offline: 0, no_position: 0 };
  vehicles.forEach(vehicle => { counts[fleetStatus(vehicle, locations, now, communicationSeen, index)] += 1; });
  return counts;
}

export function searchVehicles(vehicles: Vehicle[], term: string, clients: Client[], tags: Tag[]) {
  const query = term.trim().toLocaleLowerCase('pt-BR');
  if (!query) return vehicles;
  const clientNames = new Map(clients.map(client => [client.id, client.name.toLocaleLowerCase('pt-BR')]));
  const tagNames = new Map(tags.map(tag => [tag.id, `${tag.name} ${tag.accessoryId} ${tag.imei || ''}`.toLocaleLowerCase('pt-BR')]));
  return vehicles.filter(vehicle => [
    vehicle.plate, vehicle.model, vehicle.trackerId || '',
    clientNames.get(vehicle.clientId || '') || '', tagNames.get(vehicle.tagId || '') || '',
  ].some(value => value.toLocaleLowerCase('pt-BR').includes(query)));
}

/**
 * Posições que o mapa desenha. Por padrão uma por veículo (a atual). Com `bothSources`, o veículo que tem tag E
 * rastreador mostra as duas (uso interno: o cliente final continua vendo um pino só).
 */
export function visibleFleetLocations(vehicles: Vehicle[], results: Vehicle[], selectedIds: string[], locations: LocationHistory[], activeTagId = '', index?: FleetLocationIndex, bothSources = false) {
  const selected = new Set(selectedIds);
  const chosen = selected.size ? vehicles.filter(vehicle => selected.has(vehicle.id)) : results;
  const idsOf = (vehicle: Vehicle): string[] => {
    if (bothSources) {
      const found = vehicleSourceLocations(vehicle, locations, index);
      const both = [found.tag?.tagId, found.tracker?.tagId].filter((id): id is string => Boolean(id));
      if (both.length) return both;
    }
    return [index ? vehicleLocation(vehicle, locations, index)?.tagId || vehicle.trackerId && trackerPositionId(vehicle.trackerId) || vehicle.tagId || '' : vehicleDisplayTagId(vehicle, locations)];
  };
  const visibleIds = new Set(chosen.flatMap(idsOf));
  if (activeTagId) {
    const activeVehicle = bothSources ? vehicles.find(vehicle => vehicle.tagId === activeTagId || (vehicle.trackerId && trackerPositionId(vehicle.trackerId) === activeTagId)) : undefined;
    (activeVehicle ? [activeTagId, ...idsOf(activeVehicle)] : [activeTagId]).forEach(id => visibleIds.add(id));
  }
  const expectedVehicle = new Map(vehicles.flatMap(vehicle => [vehicle.tagId, vehicle.trackerId ? trackerPositionId(vehicle.trackerId) : '']
    .filter(Boolean).map(id => [id, vehicle.id] as const)));
  return locations.filter(location => visibleIds.has(location.tagId) && hasValidCoordinates(location)
    && (!location.vehicleId || expectedVehicle.get(location.tagId) === location.vehicleId));
}

/** Limita o mapa a `limit` VEÍCULOS (não a pontos): um veículo com duas posições nunca é cortado ao meio. */
export function limitLocationsByVehicle(locations: LocationHistory[], vehicles: Vehicle[], limit: number): LocationHistory[] {
  const vehicleByEquipment = new Map(vehicles.flatMap(vehicle => [vehicle.tagId, vehicle.trackerId ? trackerPositionId(vehicle.trackerId) : '']
    .filter(Boolean).map(id => [id, vehicle.id] as const)));
  const kept = new Set<string>();
  return locations.filter(location => {
    const key = location.vehicleId || vehicleByEquipment.get(location.tagId) || location.tagId;
    if (kept.has(key)) return true;
    if (kept.size >= limit) return false;
    kept.add(key);
    return true;
  });
}
