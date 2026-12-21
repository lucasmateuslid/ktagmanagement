import type {
  GuardianActions, GuardianCause, GuardianSettings, GuardianTreatment, GuardianTreatmentEvent, GuardianTreatmentStatus,
} from '@ktag/shared';
import { authenticatedFetch, readApiResponse } from './authenticatedFetch';
import { trackingHttpUrl } from './trackingEndpoint';

/** Cliente do Guardião 360 (backend + PostgreSQL). A tela lê frota e posições do cadastro; as fichas vêm daqui. */
export class GuardianApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly treatmentId?: string | null) { super(message); }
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
    throw new GuardianApiError((error as Error).message || 'Não foi possível conectar ao servidor.', 0, 'NETWORK_ERROR');
  }
  const body = await readApiResponse(response);
  if (!response.ok) {
    throw new GuardianApiError(String(body.error || 'Não foi possível concluir a operação.'), response.status, body.code, body.treatmentId ?? null);
  }
  return body.data as T;
}

export interface TreatmentDetail { treatment: GuardianTreatment | null; events: GuardianTreatmentEvent[] }

export interface TreatmentPatch {
  status?: GuardianTreatmentStatus;
  cause?: GuardianCause | null;
  actions?: Partial<GuardianActions>;
  contactPhone?: string | null;
  notes?: string;
  /** 'me' assume a ficha, `null` solta, ou o uid de outra pessoa da empresa. */
  assignedTo?: string | null;
}

const id = encodeURIComponent;

export const guardianApi = {
  settings: () => request<GuardianSettings>('/api/guardian/settings'),
  saveSettings: (settings: GuardianSettings) => request<GuardianSettings>('/api/guardian/settings', { method: 'PUT', body: JSON.stringify(settings) }),
  treatments: () => request<GuardianTreatment[]>('/api/guardian/treatments'),
  forVehicle: (vehicleId: string) => request<TreatmentDetail>(`/api/guardian/vehicles/${id(vehicleId)}/treatment`),
  open: (input: { vehicleId: string; outageSince?: number | null; claim?: boolean }) =>
    request<TreatmentDetail>('/api/guardian/treatments', { method: 'POST', body: JSON.stringify(input) }),
  update: (treatmentId: string, patch: TreatmentPatch) =>
    request<TreatmentDetail>(`/api/guardian/treatments/${id(treatmentId)}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  addNote: (treatmentId: string, text: string) =>
    request<GuardianTreatmentEvent>(`/api/guardian/treatments/${id(treatmentId)}/notes`, { method: 'POST', body: JSON.stringify({ text }) }),
  reconnected: (treatmentId: string, lastSeenAt: number) =>
    request<{ recorded: boolean }>(`/api/guardian/treatments/${id(treatmentId)}/reconnected`, { method: 'POST', body: JSON.stringify({ lastSeenAt }) }),
  confirmReview: (treatmentId: string) =>
    request<TreatmentDetail>(`/api/guardian/treatments/${id(treatmentId)}/confirm-review`, { method: 'POST' }),
};
