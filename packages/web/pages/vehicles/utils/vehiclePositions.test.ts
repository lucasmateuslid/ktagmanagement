import { describe, expect, it } from 'vitest';
import { parseVehiclePositions } from './vehiclePositions';

const point = { lat: -8.05, lon: -34.9, timestamp: 1_800_000_000_000, address: 'Rua A' };
const ok = (data: Record<string, unknown>) => ({ ok: true, data });

describe('resposta de posições do veículo', () => {
  it('lê as duas fontes, a atual e a divergência', () => {
    const parsed = parseVehiclePositions(ok({
      tag: { equipmentId: 't1', position: point }, tracker: { equipmentId: '490154', position: { ...point, timestamp: point.timestamp + 5000 } },
      current: 'tracker', divergence: { state: 'diverged', distanceM: 420.5, skewMs: 5000, toleranceM: 100 },
    }));
    expect(parsed?.current).toBe('tracker');
    expect(parsed?.tag?.position?.address).toBe('Rua A');
    expect(parsed?.tracker?.equipmentId).toBe('490154');
    expect(parsed?.divergence).toEqual({ state: 'diverged', distanceM: 420.5, skewMs: 5000, toleranceM: 100 });
  });

  it('fonte sem posição válida vira posição nula, sem derrubar a leitura', () => {
    const parsed = parseVehiclePositions(ok({
      tag: { equipmentId: 't1', position: { ...point, lat: 999 } }, tracker: { equipmentId: 'x', position: null },
      current: null, divergence: { state: 'single', distanceM: null, skewMs: null, toleranceM: null },
    }));
    expect(parsed?.tag?.position).toBeNull();
    expect(parsed?.tracker?.position).toBeNull();
    expect(parsed?.current).toBeNull();
  });

  it('formato inesperado é null (a ficha mostra erro, não inventa dado)', () => {
    expect(parseVehiclePositions(null)).toBeNull();
    expect(parseVehiclePositions({ ok: true })).toBeNull();
    expect(parseVehiclePositions(ok({ divergence: { state: 'qualquer' } }))).toBeNull();
    expect(parseVehiclePositions({ ok: true, data: { online: true, lastCommand: null } })).toBeNull();
  });
});
