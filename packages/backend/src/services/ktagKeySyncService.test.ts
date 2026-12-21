import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { KTAG_KEYS_BACKOFF_MS, resetKtagKeySyncBackoff, syncKtagKeysForTenant } from './ktagKeySyncService.js';

const item = () => ({ doc: {} as FirebaseFirestore.DocumentSnapshot, accessoryId: 'SN-1', hashedAdvKey: '', privateKey: '' });
const T0 = 1_800_000_000_000;

function setup(t: TestContext, responses: Array<{ status: number; body: unknown }>) {
  const saved = { user: process.env.KTAG_API_USER, pass: process.env.KTAG_API_PASS, url: process.env.KTAG_KEYS_API_URL };
  process.env.KTAG_API_USER = 'user'; process.env.KTAG_API_PASS = 'pass'; delete process.env.KTAG_KEYS_API_URL;
  resetKtagKeySyncBackoff();
  const calls: string[] = [];
  const warnings: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(String(url));
    const next = responses[Math.min(calls.length - 1, responses.length - 1)];
    return new Response(JSON.stringify(next.body), { status: next.status });
  });
  t.mock.method(console, 'warn', (line: string) => { warnings.push(String(line)); });
  t.after(() => {
    for (const [name, value] of [['KTAG_API_USER', saved.user], ['KTAG_API_PASS', saved.pass], ['KTAG_KEYS_API_URL', saved.url]] as const) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
    resetKtagKeySyncBackoff();
  });
  return { calls, warnings };
}

const rejected = { status: 200, body: { code: 500, msg: '密码错误' } };

test('recusa de senha (HTTP 200 com code 500 no corpo) não lança e é registrada uma única vez', async t => {
  const { calls, warnings } = setup(t, [rejected]);
  const summary = await syncKtagKeysForTenant('previna', [item()], T0);
  assert.equal(summary.rejectedCode, 500);
  assert.equal(calls.length, 1);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /keys_sync_rejected/);
  assert.doesNotMatch(warnings[0], /pass/);
});

test('depois da recusa, não repete o login nas próximas 24 h (nem para outro tenant)', async t => {
  const { calls, warnings } = setup(t, [rejected]);
  await syncKtagKeysForTenant('previna', [item()], T0);
  const again = await syncKtagKeysForTenant('inovar', [item()], T0 + KTAG_KEYS_BACKOFF_MS - 1);
  assert.equal(again.skipped, 'backoff');
  assert.equal(calls.length, 1);
  assert.equal(warnings.length, 1);
});

test('passadas 24 h da recusa, tenta o login de novo', async t => {
  const { calls } = setup(t, [rejected]);
  await syncKtagKeysForTenant('previna', [item()], T0);
  await syncKtagKeysForTenant('previna', [item()], T0 + KTAG_KEYS_BACKOFF_MS);
  assert.equal(calls.length, 2);
});

test('falha que não é recusa de credencial (HTTP 503) continua lançando e não ativa o recuo', async t => {
  const { calls } = setup(t, [{ status: 503, body: { msg: 'indisponível' } }]);
  await assert.rejects(syncKtagKeysForTenant('previna', [item()], T0), /Sincronização K-TAG respondeu código 503/);
  await assert.rejects(syncKtagKeysForTenant('previna', [item()], T0 + 60_000), /código 503/);
  assert.equal(calls.length, 2);
});

test('sem credenciais configuradas não chama a API', async t => {
  const { calls } = setup(t, [rejected]);
  delete process.env.KTAG_API_PASS;
  const summary = await syncKtagKeysForTenant('previna', [item()], T0);
  assert.equal(calls.length, 0);
  assert.equal(summary.rejectedCode, undefined);
});
