import type { IntegrationProviderDefinition, IntegrationProviderId, IntegrationView } from '@ktag/shared';
import { authenticatedFetch, readApiResponse } from './authenticatedFetch';
import { trackingHttpUrl } from './trackingEndpoint';

/** Cliente das integrações por tenant. Segredos só vão no salvamento; as respostas vêm mascaradas. */
export class IntegrationsApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}

export interface IntegrationListItem { definition: IntegrationProviderDefinition; integration: IntegrationView }

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await authenticatedFetch(trackingHttpUrl(path), { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers || {}) } });
  } catch (error) {
    throw new IntegrationsApiError((error as Error).message || 'Não foi possível conectar ao servidor.', 0, 'NETWORK_ERROR');
  }
  const body = await readApiResponse(response);
  if (!response.ok) throw new IntegrationsApiError(String(body.error || 'Não foi possível concluir a operação.'), response.status, body.code);
  return body as T;
}

export const integrationsApi = {
  list: async () => (await request<{ providers: IntegrationListItem[] }>('/api/integrations')).providers,
  get: (provider: IntegrationProviderId) => request<IntegrationListItem>(`/api/integrations/${provider}`),
  save: async (provider: IntegrationProviderId, input: { enabled: boolean; values: Record<string, string> }) =>
    (await request<{ integration: IntegrationView }>(`/api/integrations/${provider}`, { method: 'PUT', body: JSON.stringify(input) })).integration,
  test: async (provider: IntegrationProviderId) =>
    (await request<{ integration: IntegrationView }>(`/api/integrations/${provider}/test`, { method: 'POST' })).integration,
  remove: (provider: IntegrationProviderId) => request<{ ok: true }>(`/api/integrations/${provider}`, { method: 'DELETE' }),
};
