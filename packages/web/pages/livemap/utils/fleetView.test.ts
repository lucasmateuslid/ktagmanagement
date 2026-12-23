import { describe, expect, it } from 'vitest';
import type { Client, LocationHistory, Tag, Vehicle } from '../../../types';
import { fleetCounts, fleetStatus, indexFleetLocations, limitLocationsByVehicle, searchVehicles, vehicleDivergence, vehicleLocation, vehiclePrimarySource, vehicleSourceLocations, visibleFleetLocations } from './fleetView';

const vehicle = (id: string, extra: Partial<Vehicle> = {}) => ({ id, plate: id, model: 'ONIX', type: 'car', tagId: `tag-${id}`, createdAt: 1, ...extra }) as Vehicle;
const location = (tagId: string, timestamp: number) => ({ id: tagId, tagId, lat: -5.7, lon: -35.2, timestamp }) as LocationHistory;

describe('fleet view', () => {
  it('classifies communication at the agreed thresholds and counts missing positions', () => {
    const now = 1_000_000_000;
    const vehicles = [vehicle('online'), vehicle('delayed'), vehicle('offline'), vehicle('missing')];
    const locations = [location('tag-online', now - 300_000), location('tag-delayed', now - 300_001), location('tag-offline', now - 12 * 3_600_000 - 1)];
    expect(fleetStatus(vehicles[0], locations, now)).toBe('online');
    expect(fleetStatus(vehicles[1], locations, now)).toBe('delayed');
    expect(fleetStatus(vehicles[2], locations, now)).toBe('offline');
    expect(fleetStatus(vehicles[3], locations, now)).toBe('no_position');
    expect(fleetCounts(vehicles, locations, now)).toEqual({ all: 4, online: 1, delayed: 1, offline: 1, no_position: 1 });
  });

  it('separates equipment that communicated before from equipment that never reported a position', () => {
    const previouslySeen = vehicle('seen');
    const neverSeen = vehicle('never');
    const seen = new Set(['tag-seen']);
    expect(fleetStatus(previouslySeen, [], 1_000_000_000, seen)).toBe('offline');
    expect(fleetStatus(neverSeen, [], 1_000_000_000, seen)).toBe('no_position');
    expect(fleetCounts([previouslySeen, neverSeen], [], 1_000_000_000, seen)).toEqual({ all: 2, online: 0, delayed: 0, offline: 1, no_position: 1 });
  });

  it('uses the newest equipment location and searches vehicle, client and equipment data', () => {
    const item = vehicle('QGM9G85', { trackerId: '123456', clientId: 'c1' });
    const locations = [location('tag-QGM9G85', 100), location('tracker:123456', 200)];
    const clients = [{ id: 'c1', name: 'Douglas Marinheiro' }] as Client[];
    const tags = [{ id: 'tag-QGM9G85', name: 'K-TAG', accessoryId: 'K300070' }] as Tag[];
    expect(vehicleLocation(item, locations)?.tagId).toBe('tracker:123456');
    const index = indexFleetLocations(locations);
    expect(vehicleLocation(item, locations, index)?.tagId).toBe('tracker:123456');
    expect(visibleFleetLocations([item], [item], [], locations, '', index)).toEqual([locations[1]]);
    for (const query of ['qgm9', 'onix', 'douglas', '123456', 'K300070']) {
      expect(searchVehicles([item], query, clients, tags)).toEqual([item]);
    }
    expect(searchVehicles([item], 'nao existe', clients, tags)).toEqual([]);
  });

  it('shows selected vehicles on the map and falls back to filtered results', () => {
    const first = vehicle('ONE');
    const second = vehicle('TWO');
    const locations = [location('tag-ONE', 100), location('tag-TWO', 200)];
    expect(visibleFleetLocations([first, second], [second], [], locations)).toEqual([locations[1]]);
    expect(visibleFleetLocations([first, second], [second], ['ONE'], locations)).toEqual([locations[0]]);
    expect(visibleFleetLocations([first, second], [second], ['ONE'], locations, 'tag-TWO')).toEqual(locations);
  });

  describe('veículo com tag e rastreador', () => {
    const both = vehicle('BOTH', { trackerId: 'trk' });
    const at = (tagId: string, timestamp: number, extra: Partial<LocationHistory> = {}) => ({ ...location(tagId, timestamp), vehicleId: 'BOTH', ...extra }) as LocationHistory;

    it('o rastreador é a posição principal mesmo com a tag mais nova, com ou sem índice', () => {
      const now = Date.now();
      const locations = [at('tracker:trk', now - 120_000), at('tag-BOTH', now - 10_000)];
      expect(vehicleLocation(both, locations)?.tagId).toBe('tracker:trk');
      expect(vehicleLocation(both, locations, indexFleetLocations(locations))?.tagId).toBe('tracker:trk');
      expect(visibleFleetLocations([both], [both], [], locations)).toEqual([locations[0]]);
    });

    it('contingência: rastreador mudo há mais de 15 min e tag reportando → a tag assume; quando o rastreador volta, ele retoma', () => {
      const now = Date.now();
      const silent = [at('tracker:trk', now - 20 * 60_000), at('tag-BOTH', now - 30_000)];
      expect(vehicleLocation(both, silent, undefined, now)?.tagId).toBe('tag-BOTH');
      expect(vehicleLocation(both, silent, indexFleetLocations(silent), now)?.tagId).toBe('tag-BOTH');
      expect(vehiclePrimarySource(both, silent, undefined, now)).toMatchObject({ source: 'tag', failover: true });
      expect(visibleFleetLocations([both], [both], [], silent)).toEqual([silent[1]]);
      expect(fleetStatus(both, silent, now)).toBe('online');
      const back = [at('tracker:trk', now - 5_000), at('tag-BOTH', now - 30_000)];
      expect(vehiclePrimarySource(both, back, undefined, now)).toMatchObject({ source: 'tracker', failover: false });
      expect(vehicleLocation(both, back, undefined, now)?.tagId).toBe('tracker:trk');
    });

    it('contingência: não troca se a tag também está parada há mais tempo que o rastreador', () => {
      const now = Date.now();
      const locations = [at('tracker:trk', now - 20 * 60_000), at('tag-BOTH', now - 40 * 60_000)];
      expect(vehicleLocation(both, locations, undefined, now)?.tagId).toBe('tracker:trk');
    });

    it('a tag (redundância) vira a posição do veículo só enquanto o rastreador não tem posição', () => {
      const locations = [at('tag-BOTH', 900)];
      expect(vehicleLocation(both, locations)?.tagId).toBe('tag-BOTH');
      expect(vehicleLocation(both, locations, indexFleetLocations(locations))?.tagId).toBe('tag-BOTH');
    });

    it('empate de horário também fica com o rastreador, com ou sem índice', () => {
      const locations = [at('tag-BOTH', 500), at('tracker:trk', 500)];
      expect(vehicleLocation(both, locations)?.tagId).toBe('tracker:trk');
      expect(vehicleLocation(both, locations, indexFleetLocations(locations))?.tagId).toBe('tracker:trk');
      const swapped = [at('tracker:trk', 500), at('tag-BOTH', 500)];
      expect(vehicleLocation(both, swapped, indexFleetLocations(swapped))?.tagId).toBe('tracker:trk');
    });

    it('devolve a última posição de cada fonte, ignorando pontos de outro veículo', () => {
      const locations = [at('tag-BOTH', 100), at('tag-BOTH', 300), at('tracker:trk', 200), { ...at('tracker:trk', 900), vehicleId: 'outro' }];
      const found = vehicleSourceLocations(both, locations);
      expect(found.tag?.timestamp).toBe(300);
      expect(found.tracker?.timestamp).toBe(200);
      expect(vehicleSourceLocations(vehicle('SO', { tagId: undefined, trackerId: 'x' }), locations)).toEqual({ tracker: undefined });
    });

    it('o mapa mostra uma posição por veículo; com bothSources (uso interno) mostra as duas', () => {
      const locations = [at('tag-BOTH', 100), at('tracker:trk', 200)];
      expect(visibleFleetLocations([both], [both], [], locations)).toEqual([locations[1]]);
      expect(visibleFleetLocations([both], [both], [], locations, '', undefined, true)).toEqual(locations);
      const index = indexFleetLocations(locations);
      expect(visibleFleetLocations([both], [both], [], locations, '', index, true)).toEqual(locations);
      expect(visibleFleetLocations([both], [both], [], locations, '', index)).toEqual([locations[1]]);
    });

    it('selecionar uma das fontes mostra as duas só em bothSources', () => {
      const locations = [at('tag-BOTH', 100), at('tracker:trk', 200)];
      const other = vehicle('OTHER');
      const all = [...locations, location('tag-OTHER', 50)];
      expect(visibleFleetLocations([both, other], [], ['BOTH'], all, 'tag-BOTH', undefined, true)).toEqual(locations);
      expect(visibleFleetLocations([both, other], [], [], all, 'tag-BOTH', undefined, true)).toEqual(locations);
      expect(visibleFleetLocations([both, other], [], [], all, 'tag-BOTH')).toEqual([locations[0]]);
    });

    it('veículo com uma fonte só segue com um pino em bothSources', () => {
      const single = vehicle('ONE');
      const locations = [location('tag-ONE', 100)];
      expect(visibleFleetLocations([single], [single], [], locations, '', undefined, true)).toEqual(locations);
    });

    it('divergência: mesma regra do módulo compartilhado, por veículo', () => {
      const now = 1_000_000;
      const same = [at('tag-BOTH', now - 5_000), at('tracker:trk', now - 5_000)];
      expect(vehicleDivergence(both, same, now).state).toBe('aligned');
      const far = [at('tag-BOTH', now - 5_000), at('tracker:trk', now - 5_000, { lat: -5.69 })];
      expect(vehicleDivergence(both, far, now).state).toBe('diverged');
      expect(vehicleDivergence(vehicle('ONE'), [location('tag-ONE', now)], now).state).toBe('single');
    });

    it('limita o mapa por veículo: nunca separa as duas posições de um mesmo veículo', () => {
      const other = vehicle('OTHER');
      const locations = [at('tag-BOTH', 100), at('tracker:trk', 200), location('tag-OTHER', 50)];
      expect(limitLocationsByVehicle(locations, [both, other], 1)).toEqual([locations[0], locations[1]]);
      expect(limitLocationsByVehicle(locations, [both, other], 2)).toEqual(locations);
      expect(limitLocationsByVehicle(locations, [both, other], 0)).toEqual([]);
    });
  });
});
