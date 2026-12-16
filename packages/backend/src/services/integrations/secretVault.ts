import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { IntegrationError } from './errors.js';

/**
 * Cofre de segredos por tenant: AES-256-GCM com IV aleatório e chave mestra vinda do ambiente.
 *
 * Formato do blob: `<keyId>.<iv>.<tag>.<cifra>` (base64url). O AAD amarra o blob ao
 * tenant, ao provedor e ao campo: copiar um blob para outro tenant ou campo falha na decifragem.
 * Diferente da cifra legada (chave derivada do tenantId), aqui a chave nunca está no código.
 *
 * Rotação: defina a nova chave em INTEGRATIONS_MASTER_KEY (+ INTEGRATIONS_MASTER_KEY_ID) e liste as
 * antigas em INTEGRATIONS_OLD_KEYS="id:base64,id:base64". Blobs antigos continuam legíveis e são
 * regravados com a chave atual no próximo salvamento.
 */

export interface VaultContext { tenantId: string; provider: string; field: string }

export interface Keyring { currentId: string; keys: Map<string, Buffer> }

export interface SecretVault {
  encrypt(plain: string, ctx: VaultContext): string;
  decrypt(blob: string, ctx: VaultContext): string;
  /** true quando o blob foi cifrado com uma chave que não é a atual. */
  needsRotation(blob: string): boolean;
}

const KEY_BYTES = 32;
const IV_BYTES = 12;

function parseKey(raw: string, label: string): Buffer {
  const key = Buffer.from(raw.trim(), 'base64');
  if (key.length !== KEY_BYTES) throw new IntegrationError('VAULT_UNAVAILABLE', `${label} deve ter 32 bytes em base64 (use openssl rand -base64 32).`);
  return key;
}

export function keyringFromEnv(env: NodeJS.ProcessEnv = process.env): Keyring | null {
  const current = env.INTEGRATIONS_MASTER_KEY;
  if (!current) return null;
  const currentId = (env.INTEGRATIONS_MASTER_KEY_ID || '1').trim();
  if (!/^[A-Za-z0-9_-]{1,16}$/.test(currentId)) throw new IntegrationError('VAULT_UNAVAILABLE', 'INTEGRATIONS_MASTER_KEY_ID inválido.');
  const keys = new Map<string, Buffer>([[currentId, parseKey(current, 'INTEGRATIONS_MASTER_KEY')]]);
  for (const entry of (env.INTEGRATIONS_OLD_KEYS || '').split(',').map(item => item.trim()).filter(Boolean)) {
    const separator = entry.indexOf(':');
    if (separator < 1) throw new IntegrationError('VAULT_UNAVAILABLE', 'INTEGRATIONS_OLD_KEYS deve seguir o formato id:base64.');
    keys.set(entry.slice(0, separator), parseKey(entry.slice(separator + 1), `INTEGRATIONS_OLD_KEYS[${entry.slice(0, separator)}]`));
  }
  return { currentId, keys };
}

const aad = (ctx: VaultContext) => Buffer.from(`${ctx.tenantId}\u0000${ctx.provider}\u0000${ctx.field}`, 'utf8');

export function createSecretVault(getKeyring: () => Keyring | null): SecretVault {
  const ring = () => {
    const keyring = getKeyring();
    if (!keyring) throw new IntegrationError('VAULT_UNAVAILABLE', 'Cofre de integrações não configurado no servidor (INTEGRATIONS_MASTER_KEY).');
    return keyring;
  };
  return {
    encrypt(plain, ctx) {
      const { currentId, keys } = ring();
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv('aes-256-gcm', keys.get(currentId)!, iv);
      cipher.setAAD(aad(ctx));
      const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
      return [currentId, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), body.toString('base64url')].join('.');
    },
    decrypt(blob, ctx) {
      const { keys } = ring();
      const [keyId, iv, tag, body] = String(blob).split('.');
      const key = keyId ? keys.get(keyId) : undefined;
      if (!key || !iv || !tag || body === undefined) throw new IntegrationError('VAULT_UNAVAILABLE', 'Segredo armazenado em formato ou chave desconhecidos.');
      try {
        const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
        decipher.setAAD(aad(ctx));
        decipher.setAuthTag(Buffer.from(tag, 'base64url'));
        return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
      } catch {
        throw new IntegrationError('VAULT_UNAVAILABLE', 'Não foi possível decifrar o segredo (adulterado ou chave incorreta).');
      }
    },
    needsRotation(blob) {
      return String(blob).split('.')[0] !== ring().currentId;
    },
  };
}

/** Cofre padrão, lido do ambiente a cada uso (permite testes e rotação sem reiniciar o módulo). */
export const secretVault: SecretVault = createSecretVault(() => keyringFromEnv());

/** Chamado no boot: em produção, sem chave mestra o servidor não sobe. */
export function assertVaultConfiguredForProduction(env: NodeJS.ProcessEnv = process.env) {
  if (env.NODE_ENV !== 'production') return;
  if (!keyringFromEnv(env)) throw new Error('INTEGRATIONS_MASTER_KEY é obrigatória em produção (openssl rand -base64 32).');
}
