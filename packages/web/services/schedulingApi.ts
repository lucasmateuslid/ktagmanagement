import type { DayConflict, OperationalAvailabilityResult } from '@ktag/shared';
import { authenticatedFetch, readApiResponse } from './authenticatedFetch';
import { trackingHttpUrl } from './trackingEndpoint';

/** Cliente da API de agenda (`/api/scheduling`): disponibilidade, reserva atômica, responsável e número da OS. */
export class SchedulingApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await authenticatedFetch(trackingHttpUrl(`/api/scheduling${path}`), {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new SchedulingApiError((error as Error).message || 'Não foi possível conectar ao servidor.', 0, 'NETWORK_ERROR');
  }
  const body = await readApiResponse(response);
  if (!response.ok) throw new SchedulingApiError(String(body.error || 'Não foi possível concluir a operação.'), response.status, body.code);
  return (body.data ?? body) as T;
}

export type AvailabilityScope = 'home' | 'fixed' | 'managed';

export interface DayAvailability {
  availability: OperationalAvailabilityResult;
  conflicts: Record<string, DayConflict>;
}

export interface SalesWindow { code: string; name: string; startTime: string; endTime: string; available: number; status: string }
export interface SalesDay { date: string; windows: SalesWindow[] }
export interface SalesAvailability { region?: { id: string; name: string }; days: SalesDay[]; nextAvailable?: { date: string; windowCode: string } | null }

export interface CommitInput {
  technicianId: string;
  managedTechnicianId?: string;
  date: string;
  time: string;
  durationMinutes?: number;
  override?: { reason: string };
  confirmConditional?: boolean;
}

export const schedulingApi = {
  availability: (date: string, scope: AvailabilityScope, opts: { managerId?: string; durationMinutes?: number } = {}) => {
    const params = new URLSearchParams({ date, scope });
    if (opts.managerId) params.set('managerId', opts.managerId);
    if (opts.durationMinutes) params.set('durationMinutes', String(opts.durationMinutes));
    return request<DayAvailability>(`/availability?${params}`);
  },
  availabilityRange: (from: string, to: string, scope: AvailabilityScope) =>
    request<Array<{ date: string; capacity: OperationalAvailabilityResult['capacity']; periods: OperationalAvailabilityResult['periods'] }>>(
      `/availability-range?${new URLSearchParams({ from, to, scope })}`),
  salesAvailability: (input: { date?: string; days?: number; durationMinutes?: number; lat?: number; lng?: number }) =>
    request<SalesAvailability>('/sales-availability', { method: 'POST', body: JSON.stringify(input) }),
  commit: (scheduleId: string, input: CommitInput) =>
    request<{ scheduleId: string; risk: string; windowCode?: string }>(`/schedules/${encodeURIComponent(scheduleId)}/commit`, { method: 'POST', body: JSON.stringify(input) }),
  claim: (scheduleId: string) => request<{ scheduleId: string }>(`/schedules/${encodeURIComponent(scheduleId)}/claim`, { method: 'POST', body: '{}' }),
  assign: (scheduleId: string, responsibleAdmin: string) =>
    request<{ scheduleId: string }>(`/schedules/${encodeURIComponent(scheduleId)}/assignment`, { method: 'POST', body: JSON.stringify({ responsibleAdmin }) }),
  nextOsNumber: (companyId?: string) =>
    request<{ osNumber: string }>(`/next-os-number${companyId ? `?${new URLSearchParams({ companyId })}` : ''}`),
};
