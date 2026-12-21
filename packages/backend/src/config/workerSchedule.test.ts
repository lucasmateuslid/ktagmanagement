import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DEFAULT_KTAG_POLL_MS, ktagPollIntervalMs } from './workerSchedule.js';

test('a rodada de leitura das K-TAG roda a cada 15 minutos por padrão', () => {
  assert.equal(DEFAULT_KTAG_POLL_MS, 15 * 60_000);
  assert.equal(ktagPollIntervalMs({}), 15 * 60_000);
});

test('KTAG_POLL_INTERVAL_MS continua podendo sobrescrever o padrão', () => {
  assert.equal(ktagPollIntervalMs({ KTAG_POLL_INTERVAL_MS: '600000' }), 10 * 60_000);
});

test('valor inválido, zero ou negativo cai no padrão em vez de parar ou martelar a API', () => {
  for (const value of ['', 'abc', '0', '-5', 'NaN']) assert.equal(ktagPollIntervalMs({ KTAG_POLL_INTERVAL_MS: value }), DEFAULT_KTAG_POLL_MS, `valor "${value}"`);
});

test('o exemplo de ambiente da VPS documenta o mesmo intervalo padrão', () => {
  const example = readFileSync(new URL('../../../../deploy/vps/.env.vps.example', import.meta.url), 'utf8');
  assert.match(example, new RegExp(`^KTAG_POLL_INTERVAL_MS=${DEFAULT_KTAG_POLL_MS}\\s*$`, 'm'));
});
