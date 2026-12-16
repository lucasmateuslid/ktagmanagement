/**
 * Cliente SGA/Hinova no servidor.
 * As credenciais ficam em tenants/{tid}/settings/config (somente admin lê pelo Firestore),
 * então a consulta passa pelo backend para funcionar com qualquer perfil autorizado
 * e para que token/usuário/senha nunca cheguem ao navegador.
 */
import type { SgaClientInfo, SgaVehicleInfo } from '@ktag/shared';
import { IntegrationError } from '../integrations/errors.js';
import { integrationService } from '../integrations/integrationStore.js';

const DEFAULT_BASE_URL = 'https://api.hinova.com.br/api/sga/v2';
const MIN_REQUEST_INTERVAL_MS = 800;
const REQUEST_TIMEOUT_MS = 15_000;
const LOOKUP_CACHE_TTL_MS = 90_000;
const TOKEN_TTL_MS = 25 * 60_000;

export class SgaError extends Error {
  constructor(readonly code: 'SGA_NOT_CONFIGURED' | 'SGA_AUTH_INVALID' | 'SGA_UNAVAILABLE' | 'SGA_INVALID_INPUT' | 'SGA_URL_NOT_ALLOWED', message: string, readonly status = 502) {
    super(message);
  }
}

interface SgaCredentials { baseUrl: string; token: string; user: string; password: string }

export type { SgaClientInfo, SgaVehicleInfo };

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const text = (value: unknown) => (value === null || value === undefined ? '' : String(value).trim());
const digits = (value: unknown) => text(value).replace(/\D/g, '');

export function normalizeLookupKey(value: unknown): string {
  return text(value).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

/** "46.415,00" | "46415.5" | 46415 → número; vazio/ inválido → null. */
export function parseBrlValue(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  const raw = text(value).replace(/[^\d,.-]/g, '');
  if (!raw) return null;
  const normalized = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

const bearer = (token: string) => `Bearer ${token.trim().replace(/^["']|["']$/g, '').replace(/^Bearer\s+/i, '')}`;

/** Evita SSRF: URL do SGA é configurável por tenant, então só https e hosts esperados. */
export function assertAllowedSgaUrl(rawUrl: string): URL {
  let url: URL;
  try { url = new URL(rawUrl); } catch { throw new SgaError('SGA_URL_NOT_ALLOWED', 'URL do SGA inválida.', 400); }
  if (url.protocol !== 'https:') throw new SgaError('SGA_URL_NOT_ALLOWED', 'A URL do SGA deve usar HTTPS.', 400);
  const host = url.hostname.toLowerCase();
  const extra = (process.env.SGA_ALLOWED_HOSTS || '').split(',').map(item => item.trim().toLowerCase()).filter(Boolean);
  const allowed = host === 'hinova.com.br' || host.endsWith('.hinova.com.br')
    || extra.some(item => host === item || host.endsWith(`.${item}`));
  if (!allowed) throw new SgaError('SGA_URL_NOT_ALLOWED', 'Host do SGA não permitido. Use SGA_ALLOWED_HOSTS para liberar domínios próprios.', 400);
  return url;
}

function toSgaCredentials(raw: { baseUrl?: string; token?: string; user?: string; password?: string }): SgaCredentials {
  const token = text(raw.token);
  const user = text(raw.user);
  const password = text(raw.password);
  if (!token || !user || !password) {
    throw new SgaError('SGA_NOT_CONFIGURED', 'Integração SGA não configurada para esta empresa.', 409);
  }
  const baseUrl = text(raw.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  assertAllowedSgaUrl(baseUrl);
  return { baseUrl, token, user, password };
}

/** Legado: credenciais em texto puro em settings/config. Só lido enquanto o tenant não migrou para o cofre. */
async function loadLegacySgaCredentials(tenantId: string): Promise<SgaCredentials> {
  // Import tardio: mantém o módulo testável sem inicializar o Firebase Admin.
  const { adminDb } = await import('../firebaseAdmin.js');
  const snapshot = await adminDb.doc(`tenants/${tenantId}/settings/config`).get();
  const data = snapshot.data() || {};
  return toSgaCredentials({ baseUrl: data.hinovaUrl, token: data.hinovaToken, user: data.hinovaUser, password: data.hinovaPass });
}

/** Cofre por tenant primeiro; sem registro no cofre, cai no legado até a migração terminar. */
export async function loadSgaCredentials(tenantId: string): Promise<SgaCredentials> {
  try {
    return toSgaCredentials(await integrationService.resolve(tenantId, 'sga'));
  } catch (error) {
    if (error instanceof SgaError) throw error;
    if (error instanceof IntegrationError) {
      if (error.code === 'NOT_CONFIGURED') return loadLegacySgaCredentials(tenantId);
      throw new SgaError(error.code === 'URL_NOT_ALLOWED' ? 'SGA_URL_NOT_ALLOWED' : 'SGA_UNAVAILABLE', error.message, error.status);
    }
    throw error;
  }
}

const tokens = new Map<string, { value: string; expiresAt: number }>();
const lastRequestAt = new Map<string, number>();
const lookupCache = new Map<string, { expiresAt: number; value: SgaVehicleInfo | null }>();
const inflight = new Map<string, Promise<SgaVehicleInfo | null>>();

async function throttled(tenantId: string) {
  const wait = (lastRequestAt.get(tenantId) || 0) + MIN_REQUEST_INTERVAL_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt.set(tenantId, Date.now());
}

async function sgaRequest(tenantId: string, url: string, init: RequestInit, attempt = 0): Promise<{ status: number; body: any }> {
  await throttled(tenantId);
  assertAllowedSgaUrl(url);
  let response: Response;
  try {
    response = await fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (error: any) {
    throw new SgaError('SGA_UNAVAILABLE', `SGA indisponível: ${error?.name === 'TimeoutError' ? 'tempo esgotado' : error?.message || 'falha de rede'}.`);
  }
  if (response.status === 429 && attempt < 3) {
    await sleep(2 ** attempt * 2000);
    return sgaRequest(tenantId, url, init, attempt + 1);
  }
  const raw = await response.text();
  let body: any = null;
  try { body = raw ? JSON.parse(raw) : null; } catch { body = { error: raw.slice(0, 300) }; }
  return { status: response.status, body };
}

async function authenticate(tenantId: string, credentials: SgaCredentials): Promise<string> {
  const { status, body } = await sgaRequest(tenantId, `${credentials.baseUrl}/usuario/autenticar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: bearer(credentials.token) },
    body: JSON.stringify({ usuario: credentials.user, senha: credentials.password }),
  });
  if (status === 401 || status === 403) throw new SgaError('SGA_AUTH_INVALID', 'Credenciais do SGA inválidas.', 409);
  if (status < 200 || status >= 300) throw new SgaError('SGA_UNAVAILABLE', body?.mensagem || body?.error || `SGA respondeu ${status} na autenticação.`);
  if (!body?.token_usuario) throw new SgaError('SGA_AUTH_INVALID', 'SGA aceitou o login mas não devolveu token.', 409);
  tokens.set(tenantId, { value: String(body.token_usuario), expiresAt: Date.now() + TOKEN_TTL_MS });
  return String(body.token_usuario);
}

async function userToken(tenantId: string, credentials: SgaCredentials, force = false): Promise<string> {
  const cached = tokens.get(tenantId);
  if (!force && cached && cached.expiresAt > Date.now()) return cached.value;
  return authenticate(tenantId, credentials);
}

/** Teste de conexão: força um login novo com as credenciais informadas. */
export async function testSgaConnection(tenantId: string, raw: { baseUrl?: string; token?: string; user?: string; password?: string }): Promise<void> {
  const credentials = toSgaCredentials(raw);
  tokens.delete(tenantId);
  try {
    await authenticate(tenantId, credentials);
  } catch (error) {
    if (!(error instanceof SgaError)) throw error;
    const code = error.code === 'SGA_AUTH_INVALID' ? 'AUTH_INVALID' : error.code === 'SGA_URL_NOT_ALLOWED' ? 'URL_NOT_ALLOWED' : 'UNAVAILABLE';
    throw new IntegrationError(code, error.message, error.status);
  }
}

function vehicleTypeOf(raw: unknown): SgaVehicleInfo['vehicleType'] {
  const type = text(raw).toUpperCase();
  if (type.includes('MOTO') || type.includes('CICL')) return 'motos';
  if (type.includes('CAMIN') || type.includes('TRUCK')) return 'caminhoes';
  return 'carros';
}

function phoneOf(item: any): string {
  if (item.telefone_celular) return digits(`${item.ddd_celular || ''}${item.telefone_celular}`);
  if (item.telefone) return digits(`${item.ddd || ''}${item.telefone}`);
  return '';
}

export function mapSgaVehicle(item: any): SgaVehicleInfo {
  const street = [text(item.logradouro), text(item.numero)].filter(Boolean).join(', ');
  const address = [street, text(item.bairro)].filter(Boolean).join(' - ');
  const situation = text(item.situacao ?? item.descricao_situacao ?? item.situacao_veiculo ?? item.status);
  return {
    hinovaId: item.codigo_veiculo === undefined || item.codigo_veiculo === null ? null : String(item.codigo_veiculo),
    plate: normalizeLookupKey(item.placa),
    chassis: text(item.chassi),
    model: [text(item.marca), text(item.modelo)].filter(Boolean).join(' '),
    year: text(item.ano_modelo),
    color: text(item.cor),
    fipeCode: text(item.codigo_fipe),
    fipeValue: parseBrlValue(item.valor_fipe),
    vehicleType: vehicleTypeOf(item.tipo),
    situation: situation || null,
    client: {
      name: text(item.nome),
      cpf: digits(item.cpf),
      phone: phoneOf(item),
      email: text(item.email),
      address,
      city: text(item.cidade),
      state: text(item.estado),
    },
  };
}

async function fetchVehicle(tenantId: string, query: string): Promise<SgaVehicleInfo | null> {
  const credentials = await loadSgaCredentials(tenantId);
  const kind = query.length === 7 ? 'placa' : 'chassi';
  const url = `${credentials.baseUrl}/veiculo/buscar/${encodeURIComponent(query)}/${kind}`;
  const call = async (force: boolean) => sgaRequest(tenantId, url, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: bearer(await userToken(tenantId, credentials, force)) },
  });

  let result = await call(false);
  if (result.status === 401) result = await call(true);
  if (result.status === 401 || result.status === 403) throw new SgaError('SGA_AUTH_INVALID', 'Credenciais do SGA inválidas.', 409);
  if (result.status === 404) return null;
  if (result.status < 200 || result.status >= 300) {
    throw new SgaError('SGA_UNAVAILABLE', result.body?.mensagem || result.body?.error || `SGA respondeu ${result.status}.`);
  }
  if (!Array.isArray(result.body) || !result.body.length) return null;
  return mapSgaVehicle(result.body[0]);
}

/** Consulta ao vivo por placa (7 caracteres) ou chassi. Cache de 90 s e deduplicação por tenant. */
export async function lookupSgaVehicle(tenantId: string, plateOrChassis: string, options: { refresh?: boolean } = {}): Promise<SgaVehicleInfo | null> {
  const query = normalizeLookupKey(plateOrChassis);
  if (query.length < 7) throw new SgaError('SGA_INVALID_INPUT', 'Informe ao menos 7 caracteres.', 400);
  const key = `${tenantId}:${query}`;
  const hit = lookupCache.get(key);
  if (!options.refresh && hit && hit.expiresAt > Date.now()) return hit.value;
  const pending = inflight.get(key);
  if (pending) return pending;

  const promise = fetchVehicle(tenantId, query)
    .then(value => { lookupCache.set(key, { value, expiresAt: Date.now() + LOOKUP_CACHE_TTL_MS }); return value; })
    .finally(() => { inflight.delete(key); });
  inflight.set(key, promise);
  return promise;
}

export function clearSgaCaches(tenantId?: string) {
  if (!tenantId) { tokens.clear(); lookupCache.clear(); return; }
  tokens.delete(tenantId);
  for (const key of lookupCache.keys()) if (key.startsWith(`${tenantId}:`)) lookupCache.delete(key);
}
