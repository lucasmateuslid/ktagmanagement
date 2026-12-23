import { describe, expect, it } from 'vitest';
import type { LocationHistory, Vehicle } from '../../../types';
import { filterLocationsToRender } from './livemapFilters';
import { hasRecentVehiclePosition, vehicleDisplayTagId, vehicleEquipmentKind } from './vehicleTracking';

const vehicle = { id: 'vehicle-1', tagId: 'tag-1', trackerId: '490154203237518' } as Vehicle;
const position = (tagId: string, timestamp: number) => ({ id: tagId, tagId, timestamp, lat: -8.05, lon: -34.9 }) as LocationHistory;

describe('exibição de tag e rastreador no mapa', () => {
  it('identifica os equipamentos vinculados', () => {
    expect(vehicleEquipmentKind(vehicle)).toBe('both');
    expect(vehicleEquipmentKind({ tagId: 'tag-1' })).toBe('tag');
    expect(vehicleEquipmentKind({ trackerId: '490154203237518' })).toBe('tracker');
  });

  it('o rastreador é a posição principal, mesmo com a tag mais nova, e a lista simples mostra um marcador por veículo', () => {
    const now = Date.now();
    const locations = [position('tracker:490154203237518', now - 120_000), position('tag-1', now - 10_000)];
    expect(vehicleDisplayTagId(vehicle, locations)).toBe('tracker:490154203237518');
    expect(filterLocationsToRender(locations, '', 'all', 'all', [vehicle]).map(item => item.tagId)).toEqual(['tracker:490154203237518']);
    expect(filterLocationsToRender(locations, '', 'all', 'all', [vehicle], 'tracker')).toEqual([]); // o filtro é pelo tipo de instalação do veículo (tag + rastreador)
    expect(filterLocationsToRender(locations, '', 'all', 'all', [vehicle], 'both').map(item => item.tagId)).toEqual(['tracker:490154203237518']);
  });

  it('contingência: com o rastreador mudo há mais de 15 min e a tag reportando, a posição do veículo é a da tag', () => {
    const now = Date.now();
    const locations = [position('tracker:490154203237518', now - 20 * 60_000), position('tag-1', now - 30_000)];
    expect(vehicleDisplayTagId(vehicle, locations, now)).toBe('tag-1');
    expect(vehicleDisplayTagId(vehicle, [position('tracker:490154203237518', now - 5_000), position('tag-1', now - 30_000)], now)).toBe('tracker:490154203237518');
  });

  it('a tag só vira a posição do veículo enquanto o rastreador não tem posição', () => {
    expect(vehicleDisplayTagId(vehicle, [position('tag-1', 2000)])).toBe('tag-1');
    expect(vehicleDisplayTagId(vehicle, [])).toBe('tracker:490154203237518');
  });

  it('marca como offline uma posição antiga', () => {
    expect(hasRecentVehiclePosition(vehicle, [position('tag-1', 1000)], 301_001)).toBe(false);
    expect(hasRecentVehiclePosition(vehicle, [position('tag-1', 1000)], 300_999)).toBe(true);
  });

  it('ignora coordenadas inválidas do rastreador e usa a tag como redundância', () => {
    const locations = [position('tag-1', 2000), { ...position('tracker:490154203237518', 3000), lat: 999 }];
    expect(vehicleDisplayTagId(vehicle, locations)).toBe('tag-1');
    expect(filterLocationsToRender(locations, '', 'all', 'all', [vehicle]).map(item => item.tagId)).toEqual(['tag-1']);
  });
  it('não coloca a posição de outro veículo sob esta placa', () => {
    const wrong = { ...position('tag-1', 3000), vehicleId: 'vehicle-2' };
    expect(vehicleDisplayTagId(vehicle, [wrong])).toBe('tracker:490154203237518');
    expect(hasRecentVehiclePosition(vehicle, [wrong], 3000)).toBe(false);
  });
});
