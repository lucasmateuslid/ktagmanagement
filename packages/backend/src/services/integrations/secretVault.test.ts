import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { IntegrationError } from './errors.js';
import { assertVaultConfiguredForProduction, createSecretVault, keyringFromEnv, type Keyring } from './secretVault.js';

const ring = (id = '1'): Keyring => ({ currentId: id, keys: new Map([[id, randomBytes(32)]]) });
const ctx = { tenantId: 'acme', provider: 'sga', field: 'token' };

test('round-trip devolve o texto original e o blob não contém o segredo', () => {
  const keyring = ring();
  const vault = createSecretVault(() => keyring);
  const blob = vault.encrypt('s3gredo-ç', ctx);
  assert.ok(!blob.includes('s3gredo'));
  assert.equal(vault.decrypt(blob, ctx), 's3gredo-ç');
});

test('IV aleatório: o mesmo texto gera blobs diferentes', () => {
  const keyring = ring();
  const vault = createSecretVault(() => keyring);
  assert.notEqual(vault.encrypt('x', ctx), vault.encrypt('x', ctx));
});

test('blob não decifra em outro tenant, provedor ou campo (AAD)', () => {
  const keyring = ring();
  const vault = createSecretVault(() => keyring);
  const blob = vault.encrypt('x', ctx);
  for (const other of [{ ...ctx, tenantId: 'outra' }, { ...ctx, provider: 'getrak' }, { ...ctx, field: 'password' }]) {
    assert.throws(() => vault.decrypt(blob, other), (error: unknown) => error instanceof IntegrationError && error.code === 'VAULT_UNAVAILABLE');
  }
});

test('blob adulterado ou com chave errada falha', () => {
  const keyring = ring();
  const vault = createSecretVault(() => keyring);
  const [kid, iv, tag, body] = vault.encrypt('segredo', ctx).split('.');
  const flipped = Buffer.from(body, 'base64url'); flipped[0] ^= 1;
  assert.throws(() => vault.decrypt([kid, iv, tag, flipped.toString('base64url')].join('.'), ctx), IntegrationError);
  const other = createSecretVault(() => ({ currentId: '1', keys: new Map([['1', randomBytes(32)]]) }));
  assert.throws(() => other.decrypt(vault.encrypt('x', ctx), ctx), IntegrationError);
});

test('rotação: blob com chave antiga continua legível e é marcado para regravar', () => {
  const oldKey = randomBytes(32);
  const before = createSecretVault(() => ({ currentId: '1', keys: new Map([['1', oldKey]]) }));
  const blob = before.encrypt('antigo', ctx);
  const after = createSecretVault(() => ({ currentId: '2', keys: new Map([['2', randomBytes(32)], ['1', oldKey]]) }));
  assert.equal(after.decrypt(blob, ctx), 'antigo');
  assert.equal(after.needsRotation(blob), true);
  assert.equal(after.needsRotation(after.encrypt('novo', ctx)), false);
});

test('sem chave mestra o cofre recusa cifrar e decifrar', () => {
  const vault = createSecretVault(() => null);
  assert.throws(() => vault.encrypt('x', ctx), (error: unknown) => error instanceof IntegrationError && error.code === 'VAULT_UNAVAILABLE');
  assert.throws(() => vault.decrypt('1.a.b.c', ctx), IntegrationError);
});

test('keyringFromEnv valida tamanho da chave, ID e chaves antigas', () => {
  const good = randomBytes(32).toString('base64');
  assert.equal(keyringFromEnv({}), null);
  assert.equal(keyringFromEnv({ INTEGRATIONS_MASTER_KEY: good })!.currentId, '1');
  assert.throws(() => keyringFromEnv({ INTEGRATIONS_MASTER_KEY: randomBytes(16).toString('base64') }), IntegrationError);
  assert.throws(() => keyringFromEnv({ INTEGRATIONS_MASTER_KEY: good, INTEGRATIONS_MASTER_KEY_ID: 'a.b' }), IntegrationError);
  assert.throws(() => keyringFromEnv({ INTEGRATIONS_MASTER_KEY: good, INTEGRATIONS_OLD_KEYS: 'semseparador' }), IntegrationError);
  const withOld = keyringFromEnv({ INTEGRATIONS_MASTER_KEY: good, INTEGRATIONS_MASTER_KEY_ID: '2', INTEGRATIONS_OLD_KEYS: `1:${randomBytes(32).toString('base64')}` })!;
  assert.deepEqual([...withOld.keys.keys()].sort(), ['1', '2']);
});

test('em produção sem chave mestra o boot falha; fora dela não', () => {
  assert.throws(() => assertVaultConfiguredForProduction({ NODE_ENV: 'production' } as NodeJS.ProcessEnv), /INTEGRATIONS_MASTER_KEY/);
  assert.doesNotThrow(() => assertVaultConfiguredForProduction({ NODE_ENV: 'development' } as NodeJS.ProcessEnv));
  assert.doesNotThrow(() => assertVaultConfiguredForProduction({ NODE_ENV: 'production', INTEGRATIONS_MASTER_KEY: randomBytes(32).toString('base64') } as NodeJS.ProcessEnv));
});
