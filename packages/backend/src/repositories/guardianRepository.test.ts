import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { closePostgres, postgres } from '../services/postgres.js';
import { runMigrations } from '../cli/migrate.js';
import {
  OpenTreatmentExistsError, TreatmentNotFoundError, TreatmentValidationError, guardianRepository,
} from './guardianRepository.js';

// Teste de integração: precisa de um Postgres descartável (DATABASE_URL). Sem ele, é ignorado.
const enabled = Boolean(process.env.DATABASE_URL);
const A = `guardian-a-${Date.now()}`;
const B = `guardian-b-${Date.now()}`;
const ana = { id: 'uid-ana', name: 'Ana' };
const bruno = { id: 'uid-bruno', name: 'Bruno' };
const skip = !enabled && 'sem DATABASE_URL';

const base = (vehicleId: string, plate: string) => ({ vehicleId, vehiclePlate: plate, vehicleModel: 'Fiat Mobi', tagId: 'tag-1', outageSince: Date.now() - 3 * 86_400_000 });

before(async () => { if (enabled) await runMigrations(); });
after(async () => {
  if (enabled) {
    await postgres().query('DELETE FROM guardian_treatments WHERE tenant_id = ANY($1)', [[A, B]]);
    await postgres().query('DELETE FROM guardian_settings WHERE tenant_id = ANY($1)', [[A, B]]);
  }
  await closePostgres();
});

test('abre a ficha, registra o evento e devolve o DTO', { skip }, async () => {
  const created = await guardianRepository.create(A, { ...base('v1', 'ABC1D23'), clientName: 'Cliente X', claim: true }, ana);
  assert.equal(created.status, 'pending');
  assert.equal(created.assignedTo, ana.id);
  assert.equal(created.vehiclePlate, 'ABC1D23');
  assert.deepEqual(created.actions, { smsSent: false, maintenanceDone: false, contact: 'not_tried' });
  assert.ok(created.outageSince && created.outageSince < Date.now());
  const events = await guardianRepository.events(A, created.id);
  assert.deepEqual(events.map(event => event.type).sort(), ['claimed', 'created']);
});

test('aceita só uma ficha aberta por veículo e libera depois de resolver', { skip }, async () => {
  const first = await guardianRepository.create(A, base('v2', 'DEF2G34'), ana);
  await assert.rejects(() => guardianRepository.create(A, base('v2', 'DEF2G34'), bruno), (error: unknown) => error instanceof OpenTreatmentExistsError && error.existingId === first.id);
  await guardianRepository.update(A, first.id, { status: 'resolved' }, ana);
  const second = await guardianRepository.create(A, base('v2', 'DEF2G34'), bruno);
  assert.notEqual(second.id, first.id);
  const current = await guardianRepository.getForVehicle(A, 'v2');
  assert.equal(current?.id, second.id, 'a ficha aberta vem antes da resolvida');
});

test('atualiza situação, causa, ações e responsável com um evento por mudança', { skip }, async () => {
  const ficha = await guardianRepository.create(A, base('v3', 'GHI3J45'), ana);
  const updated = await guardianRepository.update(A, ficha.id, {
    status: 'contacting', cause: 'chip_operator', actions: { smsSent: true, contact: 'no_answer' }, contactPhone: '84 99999-0000',
    assignedTo: bruno.id, assignedToName: bruno.name,
  }, ana);
  assert.equal(updated.status, 'contacting');
  assert.equal(updated.cause, 'chip_operator');
  assert.deepEqual(updated.actions, { smsSent: true, maintenanceDone: false, contact: 'no_answer' });
  assert.equal(updated.assignedTo, bruno.id);
  const types = (await guardianRepository.events(A, ficha.id)).map(event => event.type);
  for (const expected of ['status_changed', 'cause_set', 'actions_updated', 'contact_updated', 'assigned']) assert.ok(types.includes(expected as never), expected);

  const unchanged = await guardianRepository.update(A, ficha.id, { status: 'contacting', cause: 'chip_operator' }, ana);
  assert.equal(unchanged.status, 'contacting');
  assert.equal((await guardianRepository.events(A, ficha.id)).length, types.length, 'sem mudança real, sem evento novo');

  await assert.rejects(() => guardianRepository.update(A, ficha.id, { actions: { contact: 'xyz' as never } }, ana), TreatmentValidationError);
  await assert.rejects(() => guardianRepository.update(A, ficha.id, { status: 'invalido' as never }, ana), TreatmentValidationError);
});

test('resolver e reabrir ajustam as datas e os eventos', { skip }, async () => {
  const ficha = await guardianRepository.create(A, base('v4', 'KLM4N56'), ana);
  const resolved = await guardianRepository.update(A, ficha.id, { status: 'resolved' }, ana);
  assert.ok(resolved.resolvedAt);
  const reopened = await guardianRepository.update(A, ficha.id, { status: 'pending' }, ana);
  assert.equal(reopened.resolvedAt, null);
  const types = (await guardianRepository.events(A, ficha.id)).map(event => event.type);
  assert.ok(types.includes('resolved') && types.includes('reopened'));
});

test('reabrir ficha resolvida com outra já aberta no veículo é recusado em vez de estourar', { skip }, async () => {
  const first = await guardianRepository.create(A, base('v-reopen', 'REO1A23'), ana);
  await guardianRepository.update(A, first.id, { status: 'resolved' }, ana);
  const second = await guardianRepository.create(A, base('v-reopen', 'REO1A23'), ana);
  await assert.rejects(() => guardianRepository.update(A, first.id, { status: 'pending' }, ana), (error: any) => error instanceof OpenTreatmentExistsError && error.existingId === second.id);
  const still = await guardianRepository.get(A, first.id);
  assert.equal(still?.status, 'resolved', 'a ficha resolvida continua resolvida');
});

test('anotações entram na linha do tempo e reconexão é registrada uma vez', { skip }, async () => {
  const ficha = await guardianRepository.create(A, base('v5', 'OPQ5R67'), ana);
  const note = await guardianRepository.addNote(A, ficha.id, '  Cliente informou que o carro estava na oficina.  ', bruno);
  assert.equal(note.type, 'note');
  assert.equal(note.data.text, 'Cliente informou que o carro estava na oficina.');
  await assert.rejects(() => guardianRepository.addNote(A, ficha.id, '   ', ana), TreatmentValidationError);
  assert.equal(await guardianRepository.markReconnected(A, ficha.id, Date.now(), ana), true);
  assert.equal(await guardianRepository.markReconnected(A, ficha.id, Date.now(), ana), false);
  const confirmed = await guardianRepository.confirmReview(A, ficha.id, ana);
  assert.equal(confirmed.status, 'resolved');
});

test('isola os tenants: um não vê nem altera a ficha do outro', { skip }, async () => {
  const fichaA = await guardianRepository.create(A, base('v6', 'STU6V78'), ana);
  await guardianRepository.create(B, base('v6', 'STU6V78'), bruno);
  assert.equal(await guardianRepository.get(B, fichaA.id), null);
  assert.ok((await guardianRepository.list(A)).every(item => item.id !== undefined));
  assert.equal((await guardianRepository.list(B)).some(item => item.id === fichaA.id), false);
  await assert.rejects(() => guardianRepository.update(B, fichaA.id, { status: 'resolved' }, bruno), TreatmentNotFoundError);
  await assert.rejects(() => guardianRepository.addNote(B, fichaA.id, 'invasão', bruno), TreatmentNotFoundError);
  assert.equal((await guardianRepository.get(A, fichaA.id))?.status, 'pending');
  assert.equal((await guardianRepository.getForVehicle(B, 'v6'))?.vehiclePlate, 'STU6V78');
});

test('configuração das faixas é por tenant e normalizada', { skip }, async () => {
  assert.deepEqual(await guardianRepository.getSettings(A), { thresholdsDays: [3, 7, 15] });
  const saved = await guardianRepository.saveSettings(A, { thresholdsDays: [15, 3, 3, 0, -2, 7, 999] }, ana);
  assert.deepEqual(saved, { thresholdsDays: [3, 7, 15] });
  await guardianRepository.saveSettings(A, { thresholdsDays: [2, 5] }, ana);
  assert.deepEqual(await guardianRepository.getSettings(A), { thresholdsDays: [2, 5] });
  assert.deepEqual(await guardianRepository.getSettings(B), { thresholdsDays: [3, 7, 15] });
});
