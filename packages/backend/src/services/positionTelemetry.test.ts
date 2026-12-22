import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { positionTelemetry } from './positionTelemetry.js';

describe('positionTelemetry', () => {
  it('lê comunicação, ignição, hodômetro e tensão', () => {
    assert.deepEqual(
      positionTelemetry({ serverTime: '2026-12-22T15:00:00.000Z', attributes: { ignition: false, totalDistance: 40581234, power: 13.64 } }),
      { communicatedAt: Date.parse('2026-12-22T15:00:00.000Z'), ignition: false, odometerKm: 40581.2, voltageV: 13.6 },
    );
  });
  it('ignora o que o equipamento não informou ou veio inválido', () => {
    assert.deepEqual(positionTelemetry({ attributes: {} }), {});
    assert.deepEqual(positionTelemetry({ serverTime: 'lixo', attributes: { ignition: 'on', totalDistance: -5, power: 0 } }), {});
    assert.deepEqual(positionTelemetry({}), {});
  });
});
