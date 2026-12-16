import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { INTEGRATION_SECRET_MASK, type IntegrationProviderId } from '@ktag/shared';
import { IntegrationError } from './errors.js';
import { createIntegrationService, type IntegrationRecord, type IntegrationRepository } from './integrationStore.js';
import { createSecretVault } from './secretVault.js';

function memoryRepository() {
  const data = new Map<string, IntegrationRecord>();
  const key = (tenantId: string, provider: string) => `${tenantId}/${provider}`;
  const repository: IntegrationRepository = {
    get: async (tenantId, provider) => structuredClone(data.get(key(tenantId, provider)) ?? null),
    put: async (tenantId, record) => { data.set(key(tenantId, record.provider), structuredClone(record)); },
    remove: async (tenantId, provider) => { data.delete(key(tenantId, provider)); },
    list: async tenantId => [...data.entries()].filter(([k]) => k.startsWith(`${tenantId}/`)).map(([, value]) => structuredClone(value)),
  };
  return { data, repository };
}

function setup() {
  const keyring = { currentId: '1', keys: new Map([['1', randomBytes(32)]]) };
  const { data, repository } = memoryRepository();
  const service = createIntegrationService(repository, createSecretVault(() => keyring));
  return { data, service };
}

const sga: IntegrationProviderId = 'sga';
const credentials = { token: 'tok-1234567890-abcd', user: 'operador', password: 'senha-super-secreta' };

test('salvar cifra segredos e a visão devolve só a máscara', async () => {
  const { data, service } = setup();
  const view = await service.save('acme', sga, { values: credentials }, 'uid-1');
  const stored = data.get('acme/sga')!;
  assert.ok(!JSON.stringify(stored).includes('senha-super-secreta'));
  assert.ok(!JSON.stringify(stored).includes('tok-1234567890'));
  assert.equal(stored.config.user, 'operador');
  assert.equal(view.values.token, `${INTEGRATION_SECRET_MASK}abcd`);
  assert.ok(!JSON.stringify(view).includes('senha-super-secreta'));
  assert.deepEqual(view.secretsSet, { token: true, password: true });
  assert.equal(view.status, 'configured');
});

test('valor mascarado ou vazio mantém o segredo atual; valor novo substitui', async () => {
  const { service } = setup();
  await service.save('acme', sga, { values: credentials }, null);
  await service.save('acme', sga, { values: { token: `${INTEGRATION_SECRET_MASK}abcd`, password: '', user: 'novo-user' } }, null);
  let resolved = await service.resolve('acme', sga);
  assert.equal(resolved.token, credentials.token);
  assert.equal(resolved.password, credentials.password);
  assert.equal(resolved.user, 'novo-user');
  await service.save('acme', sga, { values: { password: 'outra-senha' } }, null);
  resolved = await service.resolve('acme', sga);
  assert.equal(resolved.password, 'outra-senha');
});

test('campo obrigatório ausente, chave desconhecida e URL fora da allowlist são rejeitados', async () => {
  const { service } = setup();
  await assert.rejects(service.save('acme', sga, { values: { token: 'x' } }, null), (e: unknown) => e instanceof IntegrationError && e.code === 'INVALID_INPUT');
  await assert.rejects(service.save('acme', sga, { values: { ...credentials, extra: 'x' } }, null), (e: unknown) => e instanceof IntegrationError && e.code === 'INVALID_INPUT');
  for (const baseUrl of ['http://api.hinova.com.br/x', 'https://evil.example.com/hinova.com.br', 'https://169.254.169.254/']) {
    await assert.rejects(service.save('acme', sga, { values: { ...credentials, baseUrl } }, null), (e: unknown) => e instanceof IntegrationError && e.code === 'URL_NOT_ALLOWED');
  }
  await service.save('acme', sga, { values: { ...credentials, baseUrl: 'https://api.hinova.com.br/api/sga/v2' } }, null);
});

test('isolamento: tenants diferentes têm credenciais próprias e um não lê o outro', async () => {
  const { service } = setup();
  await service.save('acme', sga, { values: credentials }, null);
  await service.save('beta', sga, { values: { ...credentials, user: 'beta-user', token: 'token-da-beta-9999' } }, null);
  assert.equal((await service.resolve('acme', sga)).user, 'operador');
  assert.equal((await service.resolve('beta', sga)).user, 'beta-user');
  await assert.rejects(service.resolve('gama', sga), (e: unknown) => e instanceof IntegrationError && e.code === 'NOT_CONFIGURED');
  assert.equal((await service.listViews('gama', [sga]))[0].status, 'not_configured');
});

test('blob copiado de um tenant para outro não decifra', async () => {
  const { data, service } = setup();
  await service.save('acme', sga, { values: credentials }, null);
  await service.save('beta', sga, { values: credentials }, null);
  data.get('beta/sga')!.secrets.token = data.get('acme/sga')!.secrets.token;
  await assert.rejects(service.resolve('beta', sga), (e: unknown) => e instanceof IntegrationError && e.code === 'VAULT_UNAVAILABLE');
});

test('integração desativada não resolve; recordResult atualiza status; editar zera o resultado', async () => {
  const { service } = setup();
  await service.save('acme', sga, { values: credentials }, null);
  await service.recordResult('acme', sga, { status: 'auth_invalid', error: 'Credenciais inválidas' });
  let view = await service.getView('acme', sga);
  assert.equal(view.status, 'auth_invalid');
  assert.equal(view.lastError, 'Credenciais inválidas');
  assert.ok(view.lastTestedAt);
  view = await service.save('acme', sga, { enabled: false, values: { user: 'x' } }, null);
  assert.equal(view.status, 'configured');
  assert.equal(view.lastError, null);
  await assert.rejects(service.resolve('acme', sga), (e: unknown) => e instanceof IntegrationError && e.code === 'NOT_CONFIGURED');
});

test('remover apaga o registro', async () => {
  const { service } = setup();
  await service.save('acme', sga, { values: credentials }, null);
  await service.remove('acme', sga);
  assert.equal((await service.getView('acme', sga)).status, 'not_configured');
});
