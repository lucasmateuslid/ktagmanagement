import assert from 'node:assert/strict';
import test from 'node:test';
import { mapRealtimeTrackers, trackerLiveAsset, type TrackerRow, type VehicleLink } from './trackerRealtimeMapping.js';

const tracker = (over: Partial<TrackerRow> = {}): TrackerRow => ({ tenantId: 'teste', trackerId: 't1', vehicleId: 'v1', traccarDeviceId: 7, integrationStatus: 'registered', ...over });
const vehicle = (over: Partial<VehicleLink> = {}): VehicleLink => ({ tenantId: 'teste', vehicleId: 'v1', trackerId: 't1', ...over });

test('rastreador registrado e vinculado entra no tempo real com o veículo dele', () => {
  const mapped = mapRealtimeTrackers([tracker()], [vehicle()], new Set());
  assert.deepEqual(mapped.get(7), { tenantId: 'teste', equipmentId: 't1', vehicleId: 'v1', deviceId: 7 });
});

test('fica de fora quem não está registrado, sem veículo, sem número do aparelho ou que o veículo não confirma', () => {
  const cases: [TrackerRow, VehicleLink[]][] = [
    [tracker({ integrationStatus: 'pending' }), [vehicle()]],
    [tracker({ vehicleId: undefined }), [vehicle()]],
    [tracker({ traccarDeviceId: '7' }), [vehicle()]],
    [tracker({ traccarDeviceId: 7.5 }), [vehicle()]],
    [tracker(), [vehicle({ trackerId: 'outro' })]],
    [tracker(), [vehicle({ tenantId: 'outra-empresa' })]],
    [tracker(), []],
  ];
  for (const [row, vehicles] of cases) assert.equal(mapRealtimeTrackers([row], vehicles, new Set()).size, 0);
});

test('aparelho reivindicado por dois cadastros não transmite para ninguém', () => {
  const mapped = mapRealtimeTrackers(
    [tracker(), tracker({ tenantId: 'outra', trackerId: 't9', vehicleId: 'v9' })],
    [vehicle(), vehicle({ tenantId: 'outra', vehicleId: 'v9', trackerId: 't9' })], new Set());
  assert.equal(mapped.size, 0);
});

test('aparelho que já é de uma tag não é tomado pelo rastreador', () => {
  assert.equal(mapRealtimeTrackers([tracker()], [vehicle()], new Set([7])).size, 0);
});

test('o ativo transmitido tem o formato do /live-map de rastreador, com o veículo em linkedEntityId', () => {
  const raw: any = { id: 9, deviceId: 7, latitude: -5.8, longitude: -35.2, speed: 14.6, course: 90, valid: true, fixTime: '2026-12-22T20:00:00Z', serverTime: '2026-12-22T20:00:01Z', attributes: { ignition: true } };
  const asset: any = trackerLiveAsset({ tenantId: 'teste', trackerId: 't1', vehicleId: 'v1' }, raw, Date.parse(raw.fixTime), Date.parse(raw.fixTime) + 60_000);
  assert.equal(asset.id, 'tracker_t1');
  assert.equal(asset.equipmentType, 'TRACKER');
  assert.equal(asset.linkedEntityId, 'v1');
  assert.equal(asset.speed, 14.6);
  assert.equal(asset.status, 'online');
  assert.deepEqual(asset.attributes, { ignition: true });
  assert.equal(trackerLiveAsset({ tenantId: 'teste', trackerId: 't1', vehicleId: 'v1' }, raw, 0, 400_000).status, 'delayed');
});
