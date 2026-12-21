import { authenticatedFetch } from '../../../services/authenticatedFetch';

export async function trackersApi<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedFetch(path, init);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Falha no módulo de rastreadores.');
  return payload.data as T;
}

export const jsonInit = (method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: object): RequestInit => ({
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}),
});
