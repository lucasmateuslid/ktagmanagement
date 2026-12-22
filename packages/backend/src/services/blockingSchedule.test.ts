import assert from 'node:assert/strict';
import test from 'node:test';
import { decideSchedule, scheduleId, SCHEDULE_TTL_MS, type ScheduleFacts } from './blockingSchedule.js';

const ok: ScheduleFacts = { now: 1_000, expiresAt: 1_000 + SCHEDULE_TTL_MS, action: 'block', tenantBlockingEnabled: true, trackerLinked: true, blockingDisabled: false, profileApproved: true, online: true, safeToBlock: true };

test('agendado sai quando o equipamento está online e o bloqueio é seguro', () => {
  assert.equal(decideSchedule(ok).decision, 'send');
  assert.equal(decideSchedule({ ...ok, action: 'unblock', safeToBlock: false }).decision, 'send');
});

test('espera enquanto o equipamento está offline', () => {
  assert.equal(decideSchedule({ ...ok, online: false }).decision, 'wait');
});

test('bloqueio agendado nunca sai com o veículo em movimento ou sem posição recente', () => {
  const verdict = decideSchedule({ ...ok, safeToBlock: false });
  assert.equal(verdict.decision, 'wait');
  assert.match(verdict.reason!, /parar/);
});

test('vence depois do prazo, mesmo com o equipamento online', () => {
  assert.equal(decideSchedule({ ...ok, now: ok.expiresAt }).decision, 'expire');
  assert.equal(decideSchedule({ ...ok, now: ok.expiresAt + 1, online: false }).decision, 'expire');
});

test('cancela quando a autorização mudou desde o agendamento', () => {
  for (const change of [{ tenantBlockingEnabled: false }, { trackerLinked: false }, { blockingDisabled: true }, { profileApproved: false }] as Partial<ScheduleFacts>[]) {
    assert.equal(decideSchedule({ ...ok, ...change }).decision, 'cancel');
  }
});

test('id do agendamento é por empresa e veículo', () => {
  assert.equal(scheduleId('teste', 'v1'), 'teste__v1');
});
