import assert from 'node:assert/strict';
import test from 'node:test';
import { createVehicleListService, toListVehicle, vehicleListKey, type VehicleDoc } from './vehicleListService.js';
import { encryptTenantValue } from './vehicleSearch.js';

const doc = (tenant: string, id: string, plate: string, extra: Record<string, unknown> = {}): VehicleDoc =>
  ({ id, data: { plate: encryptTenantValue(tenant, plate), model: 'GOL', searchNgrams: ['abc', 'bcd'], ...extra } });

test('a lista sai com placa e chassi legíveis e sem os campos internos de busca', () => {
  const vehicle = toListVehicle('t1', doc('t1', 'v1', 'ABC1D23', { chassis: encryptTenantValue('t1', '9BWZZZ377VT004251') }));
  assert.equal(vehicle.plate, 'ABC1D23');
  assert.equal(vehicle.chassis, '9BWZZZ377VT004251');
  assert.equal(vehicle.id, 'v1');
  assert.equal(vehicle.model, 'GOL');
  assert.equal('searchNgrams' in vehicle, false);
});

test('placa já em texto puro passa direto e sem chassi não inventa o campo', () => {
  const vehicle = toListVehicle('t1', { id: 'v2', data: { plate: 'QWE1R23' } });
  assert.equal(vehicle.plate, 'QWE1R23');
  assert.equal(vehicle.chassis, undefined);
});

test('a chave do cache separa a visão do cliente da visão interna', () => {
  assert.equal(vehicleListKey('t1', null), 't1:all');
  assert.equal(vehicleListKey('t1', 'c9'), 't1:c:c9');
});

test('dentro do TTL a segunda chamada vem do cache e depois dele a lista é relida', async () => {
  let clock = 1_000; let loads = 0;
  const service = createVehicleListService({ ttlMs: 15_000, now: () => clock, load: async tenant => { loads++; return [doc(tenant, 'v1', 'ABC1D23')]; } });
  const first = await service.get('t1', null);
  clock += 14_000;
  const second = await service.get('t1', null);
  assert.equal(loads, 1);
  assert.equal(second, first);
  clock += 2_000;
  const third = await service.get('t1', null);
  assert.equal(loads, 2);
  assert.equal(third.etag, first.etag, 'mesma lista, mesmo ETag');
});

test('o ETag muda quando a lista muda e o corpo traz a contagem', async () => {
  let plates = ['AAA1A11'];
  const service = createVehicleListService({ load: async tenant => plates.map((p, i) => doc(tenant, `v${i}`, p)) });
  const before = await service.get('t1', null);
  plates = ['AAA1A11', 'BBB2B22'];
  const after = await service.get('t1', null, { fresh: true });
  assert.notEqual(after.etag, before.etag);
  assert.equal(JSON.parse(after.body).count, 2);
  assert.deepEqual(JSON.parse(after.body).data.map((v: { plate: string }) => v.plate), ['AAA1A11', 'BBB2B22']);
});

test('chamadas simultâneas dividem uma única leitura', async () => {
  let loads = 0;
  const service = createVehicleListService({ load: async tenant => { loads++; await new Promise(r => setTimeout(r, 10)); return [doc(tenant, 'v1', 'ABC1D23')]; } });
  const results = await Promise.all([service.get('t1', null), service.get('t1', null), service.get('t1', null)]);
  assert.equal(loads, 1);
  assert.ok(results.every(entry => entry === results[0]));
});

test('invalidar um tenant não apaga o cache dos outros', async () => {
  let loads = 0;
  const service = createVehicleListService({ load: async tenant => { loads++; return [doc(tenant, 'v1', 'ABC1D23')]; } });
  await service.get('t1', null); await service.get('t1', 'c9'); await service.get('t2', null);
  assert.equal(service.size(), 3);
  service.invalidate('t1');
  assert.equal(service.size(), 1);
  await service.get('t2', null);
  assert.equal(loads, 3, 't2 continua em cache');
  await service.get('t1', null);
  assert.equal(loads, 4, 't1 foi relido');
});

test('uma leitura iniciada antes da invalidação não repõe dado velho no cache', async () => {
  let release: () => void = () => {}; let calls = 0;
  const service = createVehicleListService({
    load: async tenant => { calls++; if (calls === 1) await new Promise<void>(r => { release = r; }); return [doc(tenant, 'v1', calls === 1 ? 'OLD1A11' : 'NEW2B22')]; },
  });
  const slow = service.get('t1', null);
  await new Promise(r => setTimeout(r, 5));
  service.invalidate('t1');
  release();
  await slow;
  assert.equal(service.size(), 0, 'a leitura velha não foi guardada');
  const fresh = await service.get('t1', null);
  assert.equal(JSON.parse(fresh.body).data[0].plate, 'NEW2B22');
});

test('o cache tem limite de entradas', async () => {
  const service = createVehicleListService({ maxEntries: 2, load: async tenant => [doc(tenant, 'v1', 'ABC1D23')] });
  await service.get('a', null); await service.get('b', null); await service.get('c', null);
  assert.equal(service.size(), 2);
});
