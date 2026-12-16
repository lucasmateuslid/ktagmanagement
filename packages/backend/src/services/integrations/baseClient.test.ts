import assert from 'node:assert/strict';
import test from 'node:test';
import { assertAllowedUrl, createDeduper, createThrottle, createTokenCache, integrationRequest } from './baseClient.js';
import { IntegrationError } from './errors.js';

const policy = { label: 'Teste', allowedHosts: ['exemplo.com.br'] };
const notAllowed = (error: unknown) => error instanceof IntegrationError && error.code === 'URL_NOT_ALLOWED';

test('assertAllowedUrl aceita domínio e subdomínios da allowlist', () => {
  assert.doesNotThrow(() => assertAllowedUrl('https://exemplo.com.br/api', policy));
  assert.doesNotThrow(() => assertAllowedUrl('https://api.exemplo.com.br/v1', policy));
});

test('assertAllowedUrl barra http, IP interno, host parecido, credenciais na URL e lixo', () => {
  for (const bad of ['http://exemplo.com.br', 'https://169.254.169.254/latest', 'https://evilexemplo.com.br', 'https://exemplo.com.br.evil.com', 'https://user:pass@exemplo.com.br', 'nao é url']) {
    assert.throws(() => assertAllowedUrl(bad, policy), notAllowed, bad);
  }
  assert.throws(() => assertAllowedUrl('https://exemplo.com.br', { label: 'X', allowedHosts: ['', '  '] }), notAllowed);
});

test('integrationRequest não segue redirect e valida a URL antes de chamar', async () => {
  const original = globalThis.fetch;
  const calls: Array<{ url: string; redirect?: string }> = [];
  globalThis.fetch = (async (url: any, init: any) => { calls.push({ url: String(url), redirect: init?.redirect }); return new Response('{"ok":true}', { status: 200 }); }) as typeof fetch;
  try {
    const result = await integrationRequest('https://api.exemplo.com.br/x', { method: 'GET' }, { policy });
    assert.deepEqual(result, { status: 200, body: { ok: true } });
    assert.equal(calls[0].redirect, 'manual');
    await assert.rejects(integrationRequest('https://evil.com/x', {}, { policy }), notAllowed);
    assert.equal(calls.length, 1);
  } finally { globalThis.fetch = original; }
});

test('integrationRequest devolve UNAVAILABLE em falha de rede sem vazar detalhes', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => { throw new Error('connect ECONNREFUSED 10.0.0.1 token=segredo'); }) as typeof fetch;
  try {
    await assert.rejects(integrationRequest('https://api.exemplo.com.br/x', {}, { policy }), (error: unknown) =>
      error instanceof IntegrationError && error.code === 'UNAVAILABLE' && !error.message.includes('segredo'));
  } finally { globalThis.fetch = original; }
});

test('throttle espera o intervalo mínimo na mesma chave e não segura outras chaves', async () => {
  const clock = 1000;
  const throttle = createThrottle(120, () => clock);
  await throttle('acme:sga');
  const other = Date.now();
  await throttle('beta:sga');
  assert.ok(Date.now() - other < 60, 'chave diferente não espera');
  const same = Date.now();
  await throttle('acme:sga');
  assert.ok(Date.now() - same >= 100, 'mesma chave espera o intervalo');
});

test('cache de token expira e limpa por prefixo de tenant', () => {
  let clock = 0;
  const cache = createTokenCache(() => clock);
  cache.set('acme:sga', 'a', 1000);
  cache.set('beta:sga', 'b', 1000);
  assert.equal(cache.get('acme:sga'), 'a');
  clock = 1001;
  assert.equal(cache.get('acme:sga'), null);
  clock = 0;
  cache.set('acme:sga', 'a', 1000);
  cache.clear('acme:');
  assert.equal(cache.get('acme:sga'), null);
  assert.equal(cache.get('beta:sga'), 'b');
});

test('deduper junta chamadas simultâneas da mesma chave e libera depois', async () => {
  const dedupe = createDeduper<number>();
  let runs = 0;
  const run = async () => { const id = ++runs; await new Promise(resolve => setTimeout(resolve, 10)); return id; };
  const [a, b, c] = await Promise.all([dedupe('k', run), dedupe('k', run), dedupe('outra', run)]);
  assert.equal(a, b);
  assert.equal(runs, 2);
  assert.notEqual(a, c);
  await dedupe('k', run);
  assert.equal(runs, 3);
});
