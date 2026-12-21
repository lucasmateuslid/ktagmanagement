import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyRefreshEntry, duplicateKtagKeys, KTAG_NO_NEW_POINT_MESSAGE, normalizeKtagSerial, pairKtagResults, shouldSyncKtagKeys } from './ktagFleetUtils.js';

const point = (key: string, timestamp: number, lat = -8) => ({ key, timestamp, lat, lon: -35 });

test('não atribui posições por ordem quando dois equipamentos têm a mesma chave', () => {
  const items = [{ id: 'a', hashedAdvKey: 'same' }, { id: 'b', hashedAdvKey: 'same' }];
  assert.deepEqual(pairKtagResults(items, [point('same', 1700000000), point('same', 1700000010)]), []);
  assert.deepEqual([...duplicateKtagKeys(items)], ['same']);
});

test('seleciona a posição mais recente por chave com respostas fora de ordem e inválidas', () => {
  const items = [{ id: 'a', hashedAdvKey: 'A' }, { id: 'b', hashedAdvKey: 'B' }];
  const results = [point('B', 1700000020), point('A', 1700000000), point('A', 1700000030), point('B', 1700000010), point('A', 1700000090, 999), point('unknown', 1700000100)];
  assert.deepEqual(pairKtagResults(items, results).map(({ item, raw }) => [item.id, raw.timestamp]), [['b', 1700000020], ['a', 1700000030]]);
});

test('aceita resposta sem key somente em consulta unitária', () => {
  const item = { id: 'a', hashedAdvKey: 'only' };
  assert.equal(pairKtagResults([item], [{ ...point('', 1700000000) }])[0]?.item, item);
  assert.deepEqual(pairKtagResults([item, { id: 'b', hashedAdvKey: 'B' }], [point('', 1700000000)]), []);
});

test('normalizeKtagSerial preserva zeros do serial original', () => {
  assert.equal(normalizeKtagSerial(' 00007260500014 '), '00007260500014');
});

test('sincroniza chaves ausentes ou vencidas sem repetir a consulta em cada coleta', () => {
  const now = 2_000_000_000;
  assert.equal(shouldSyncKtagKeys({ hashedAdvKey: '', privateKey: '' }, now), true);
  assert.equal(shouldSyncKtagKeys({ hashedAdvKey: 'hash', privateKey: 'secret', syncedAt: now - 60_000 }, now), false);
  assert.equal(shouldSyncKtagKeys({ hashedAdvKey: 'hash', privateKey: 'secret', syncedAt: now - 24 * 60 * 60_000 }, now), true);
});

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const base = { hasTarget: true, updated: false, now: NOW };

test('sem ponto novo e posição de até 7 dias não é erro: vira "unchanged" com nota', () => {
  const result = classifyRefreshEntry({ ...base, error: KTAG_NO_NEW_POINT_MESSAGE, locationTimestamp: NOW - 6 * DAY });
  assert.equal(result.status, 'unchanged');
  assert.equal(result.note, 'Sem ponto novo nesta rodada');
});

test('sem ponto novo com posição de mais de 7 dias continua sendo erro (suspeita de chave ou tag parada)', () => {
  const result = classifyRefreshEntry({ ...base, error: KTAG_NO_NEW_POINT_MESSAGE, locationTimestamp: NOW - 8 * DAY });
  assert.equal(result.status, 'error');
  assert.equal(result.note, undefined);
});

test('sem ponto novo e sem nenhuma posição gravada continua sendo erro', () => {
  assert.equal(classifyRefreshEntry({ ...base, error: KTAG_NO_NEW_POINT_MESSAGE, locationTimestamp: null }).status, 'error');
});

test('outros erros nunca são rebaixados, mesmo com posição recente', () => {
  const result = classifyRefreshEntry({ ...base, error: 'Chave de rastreamento vinculada a mais de uma K-TAG. Revise o serial e o cadastro.', locationTimestamp: NOW - 1000 });
  assert.equal(result.status, 'error');
});

test('mantém a classificação anterior quando não há erro', () => {
  assert.equal(classifyRefreshEntry({ hasTarget: false, updated: false, locationTimestamp: null, now: NOW }).status, 'no_tag');
  assert.equal(classifyRefreshEntry({ ...base, locationTimestamp: null }).status, 'no_position');
  assert.equal(classifyRefreshEntry({ ...base, updated: true, locationTimestamp: NOW }).status, 'updated');
  assert.equal(classifyRefreshEntry({ ...base, locationTimestamp: NOW - DAY }).status, 'unchanged');
});
