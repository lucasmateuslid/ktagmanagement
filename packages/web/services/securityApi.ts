import type {
  PublicTrackingResponse, SecurityIncident, SecurityIncidentEvent, SecurityIncidentType, SecurityInterestPoint, SecurityRoutePoint,
  SecurityVehicleLookup, TrackingLinkInfo, HeatmapResult, IncidentFilters, TheftSummary,
} from '@ktag/shared';
import { authenticatedFetch, readApiResponse } from './authenticatedFetch';
import { trackingHttpUrl } from './trackingEndpoint';

/** Cliente do Centro de Segurança (backend + PostgreSQL). Nunca fala com Firestore. */
export class SecurityApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly incidentId?: string | null) { super(message); }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await authenticatedFetch(trackingHttpUrl(path), {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new SecurityApiError((error as Error).message || 'Não foi possível conectar ao servidor.', 0, 'NETWORK_ERROR');
  }
  const body = await readApiResponse(response);
  if (!response.ok) {
    throw new SecurityApiError(String(body.error || 'Não foi possível concluir a operação.'), response.status, body.code, body.incidentId ?? null);
  }
  return body as T;
}

export interface NewIncidentInput {
  vehicleId?: string | null;
  vehiclePlate?: string;
  vehicleModel?: string;
  clientName?: string;
  type: SecurityIncidentType;
  timestamp: number;
  location: { lat: number; lon: number; address?: string; neighborhood?: string; city?: string; state?: string };
  policeReport?: string;
  notes?: string;
  stolenValue?: number | null;
  valueSource?: 'sga' | 'ktag' | 'manual';
  source?: 'sga' | 'ktag' | 'manual';
}

export interface IssuedLink { trackingToken: string; trackingLink: TrackingLinkInfo }

const toQuery = (filters: IncidentFilters) => {
  const params = new URLSearchParams();
  if (filters.from !== undefined) params.set('from', String(filters.from));
  if (filters.to !== undefined) params.set('to', String(filters.to));
  if (filters.type) params.set('type', filters.type);
  if (filters.status) params.set('status', filters.status);
  const query = params.toString();
  return query ? `?${query}` : '';
};

const id = encodeURIComponent;

export const securityApi = {
  theftSummary: (months = 6) => request<{ data: TheftSummary }>(`/api/security/summary/thefts?months=${months}`).then(body => body.data),
  list: () => request<{ incidents: SecurityIncident[]; companies: Array<{ id: string; name: string }> }>('/api/security/incidents'),
  get: (incidentId: string) => request<{ incident: SecurityIncident; events: SecurityIncidentEvent[]; links: TrackingLinkInfo[] }>(`/api/security/incidents/${id(incidentId)}`),
  create: (input: NewIncidentInput) => request<{ incident: SecurityIncident } & IssuedLink>('/api/security/incidents', { method: 'POST', body: JSON.stringify(input) }),
  update: (incidentId: string, patch: Partial<Pick<NewIncidentInput, 'type' | 'timestamp' | 'policeReport' | 'notes' | 'stolenValue'>>) =>
    request<{ incident: SecurityIncident }>(`/api/security/incidents/${id(incidentId)}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  setStatus: (incidentId: string, status: 'open' | 'recovered' | 'lost', options: { recoveredValue?: number | null; reason?: string } = {}) =>
    request<{ incident: SecurityIncident }>(`/api/security/incidents/${id(incidentId)}/status`, { method: 'POST', body: JSON.stringify({ status, ...options }) }),
  cancel: (incidentId: string, reason: string) =>
    request<{ incident: SecurityIncident }>(`/api/security/incidents/${id(incidentId)}?mode=cancel`, { method: 'DELETE', body: JSON.stringify({ reason }) }),
  removePermanently: (incidentId: string, confirmPlate: string) =>
    request<{ ok: true }>(`/api/security/incidents/${id(incidentId)}?mode=permanent`, { method: 'DELETE', body: JSON.stringify({ confirmPlate }) }),
  createLink: (incidentId: string, hours = 24) =>
    request<IssuedLink>(`/api/security/incidents/${id(incidentId)}/links`, { method: 'POST', body: JSON.stringify({ hours }) }),
  revokeLink: (incidentId: string, linkId: string) =>
    request<{ link: TrackingLinkInfo }>(`/api/security/incidents/${id(incidentId)}/links/${id(linkId)}`, { method: 'DELETE' }),
  intelligence: (incidentId: string) =>
    request<{ incident: SecurityIncident; locations: SecurityRoutePoint[]; interestPoints: SecurityInterestPoint[]; events: SecurityIncidentEvent[]; analyzable: boolean }>(`/api/security/incidents/${id(incidentId)}/intelligence`),
  analyze: (incidentId: string) =>
    request<{ points: number; interestPoints: number }>(`/api/security/incidents/${id(incidentId)}/analyze`, { method: 'POST', body: '{}' }),
  heatmap: (filters: IncidentFilters = {}) => request<HeatmapResult & { generatedAt: number }>(`/api/security/heatmap${toQuery(filters)}`),
  lookup: (plate: string, refresh = false) =>
    request<SecurityVehicleLookup>('/api/security/vehicle-lookup', { method: 'POST', body: JSON.stringify({ plate, refresh }) }),
};

/** Link público: o navegador do policial abre sem login. Montado com HashRouter (/#/track/:token). */
export const publicTrackingUrl = (token: string) => `${window.location.origin}/#/track/${token}`;

/** Leitura pública (sem Authorization): o token é a credencial. */
export async function fetchPublicTracking(token: string, refresh = false): Promise<PublicTrackingResponse> {
  const response = await fetch(trackingHttpUrl(`/api/public/tracking/${encodeURIComponent(token)}${refresh ? '?refresh=1' : ''}`), { cache: 'no-store' });
  const body = await readApiResponse(response);
  if (!response.ok) throw new SecurityApiError(String(body.error || 'Link indisponível.'), response.status);
  return body as PublicTrackingResponse;
}
