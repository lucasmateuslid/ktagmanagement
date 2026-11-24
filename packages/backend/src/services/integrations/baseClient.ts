import { IntegrationError } from './errors.js';

/**
 * Peças comuns dos clientes de integração: allowlist de hosts (SSRF), requisição com timeout,
 * throttle, cache de token e deduplicação. Todo estado é indexado por uma chave que inclui o tenant
 * (`tenant:provider:...`), para que nada vaze entre empresas.
 */

export const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export interface HostPolicy {
  /** Sufixos permitidos. `hinova.com.br` libera o domínio e seus subdomínios. */
  allowedHosts: readonly string[];
  /** Nome exibido nos erros (ex.: "SGA"). */
  label: string;
}

/** Só HTTPS e só hosts da allowlist do provedor: a URL base pode ser editada pelo tenant. */
export function assertAllowedUrl(rawUrl: string, policy: HostPolicy): URL {
  let url: URL;
  try { url = new URL(rawUrl); } catch { throw new IntegrationError('URL_NOT_ALLOWED', `URL de ${policy.label} inválida.`); }
  if (url.protocol !== 'https:') throw new IntegrationError('URL_NOT_ALLOWED', `A URL de ${policy.label} deve usar HTTPS.`);
  if (url.username || url.password) throw new IntegrationError('URL_NOT_ALLOWED', `A URL de ${policy.label} não pode conter credenciais.`);
  const host = url.hostname.toLowerCase();
  const allowed = policy.allowedHosts.map(item => item.trim().toLowerCase()).filter(Boolean)
    .some(item => host === item || host.endsWith(`.${item}`));
  if (!allowed) throw new IntegrationError('URL_NOT_ALLOWED', `Host de ${policy.label} não permitido.`);
  return url;
}

export interface RequestOptions {
  policy: HostPolicy;
  timeoutMs?: number;
  /** Tentativas extras quando o provedor responde 429 (espera exponencial a partir de 2 s). */
  retries429?: number;
  /** Chamado antes de cada tentativa (throttle). */
  beforeRequest?: () => Promise<void>;
}

export interface RawResponse { status: number; body: any }

/** Requisição JSON com allowlist, sem seguir redirects (evita fuga de SSRF) e com timeout. */
export async function integrationRequest(url: string, init: RequestInit, options: RequestOptions, attempt = 0): Promise<RawResponse> {
  await options.beforeRequest?.();
  assertAllowedUrl(url, options.policy);
  let response: Response;
  try {
    response = await fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(options.timeoutMs ?? 15_000) });
  } catch (error: any) {
    throw new IntegrationError('UNAVAILABLE', `${options.policy.label} indisponível: ${error?.name === 'TimeoutError' ? 'tempo esgotado' : 'falha de rede'}.`);
  }
  if (response.status === 429 && attempt < (options.retries429 ?? 3)) {
    await sleep(2 ** attempt * 2000);
    return integrationRequest(url, init, options, attempt + 1);
  }
  const raw = await response.text();
  let body: any = null;
  try { body = raw ? JSON.parse(raw) : null; } catch { body = { error: raw.slice(0, 300) }; }
  return { status: response.status, body };
}

/** Intervalo mínimo entre requisições por chave (tenant + provedor). */
export function createThrottle(minIntervalMs: number, now: () => number = Date.now) {
  const last = new Map<string, number>();
  return async (key: string) => {
    const wait = (last.get(key) || 0) + minIntervalMs - now();
    if (wait > 0) await sleep(wait);
    last.set(key, now());
  };
}

/** Cache de tokens com validade, por chave (tenant + provedor). */
export function createTokenCache(now: () => number = Date.now) {
  const entries = new Map<string, { value: string; expiresAt: number }>();
  return {
    get: (key: string) => {
      const hit = entries.get(key);
      return hit && hit.expiresAt > now() ? hit.value : null;
    },
    set: (key: string, value: string, ttlMs: number) => { entries.set(key, { value, expiresAt: now() + ttlMs }); },
    /** Sem argumento limpa tudo; com prefixo (ex.: `tenant:`) limpa só aquele tenant. */
    clear: (prefix?: string) => {
      if (!prefix) return entries.clear();
      for (const key of entries.keys()) if (key.startsWith(prefix)) entries.delete(key);
    },
  };
}

/** Junta chamadas simultâneas iguais numa só. */
export function createDeduper<T>() {
  const pending = new Map<string, Promise<T>>();
  return (key: string, run: () => Promise<T>): Promise<T> => {
    const hit = pending.get(key);
    if (hit) return hit;
    const promise = run().finally(() => { pending.delete(key); });
    pending.set(key, promise);
    return promise;
  };
}
