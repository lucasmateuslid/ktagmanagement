import {
  CONFLICT_REASON_OVERLAP, COMMIT_REASON_CAPACITY, COMMIT_REASON_NO_SLOT, addDaysISO, managedResourceId,
  type CommitDecision, type OperationalConfig, type SchedulingSchedule, type SchedulingTechnician,
} from '@ktag/shared';

/** Funções puras da API de agenda: validação de entrada, escopo de recursos e formatação. Sem I/O. */

export type AvailabilityScope = 'home' | 'fixed' | 'managed';
export const AVAILABILITY_SCOPES: readonly AvailabilityScope[] = ['home', 'fixed', 'managed'];

export class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string, readonly extra: Record<string, unknown> = {}) { super(message); }
}

export const isIsoDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
};

export const isClockTime = (value: unknown): value is string => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** Ids de documento: texto simples, sem barra (evita sair do caminho da coleção). */
export const isSafeId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_.:@-]{1,160}$/.test(value);

export function parseDuration(value: unknown, fallback?: number): number | undefined {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 5 || parsed > 720) throw new HttpError(400, 'Duração inválida: informe de 5 a 720 minutos.', 'INVALID_DURATION');
  return parsed;
}

export function parseDateParam(value: unknown, name = 'date'): string {
  if (!isIsoDate(value)) throw new HttpError(400, `Data inválida em "${name}": use AAAA-MM-DD.`, 'INVALID_DATE');
  return value;
}

export function parseScope(value: unknown): AvailabilityScope {
  if (value === undefined || value === '') return 'home';
  if (typeof value === 'string' && (AVAILABILITY_SCOPES as readonly string[]).includes(value)) return value as AvailabilityScope;
  throw new HttpError(400, 'Escopo inválido: use home, fixed ou managed.', 'INVALID_SCOPE');
}

export function daysInclusive(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000) + 1;
}

export function listDates(from: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addDaysISO(from, index));
}

/** Aceita `{technicianId, managedTechnicianId}` ou o id composto `manager:{gestora}:{membro}`. */
export function parseResource(technicianId: unknown, managedTechnicianId: unknown): { technicianId: string; managedTechnicianId?: string; resourceId: string } {
  if (!isSafeId(technicianId)) throw new HttpError(400, 'Técnico inválido.', 'INVALID_TECHNICIAN');
  const composite = /^manager:([^:]+):([^:]+)$/.exec(technicianId);
  if (composite) {
    if (managedTechnicianId && managedTechnicianId !== composite[2]) throw new HttpError(400, 'Técnico e membro da gestora não conferem.', 'INVALID_TECHNICIAN');
    return { technicianId: composite[1], managedTechnicianId: composite[2], resourceId: technicianId };
  }
  if (managedTechnicianId === undefined || managedTechnicianId === null || managedTechnicianId === '') return { technicianId, resourceId: technicianId };
  if (!isSafeId(managedTechnicianId)) throw new HttpError(400, 'Membro da gestora inválido.', 'INVALID_TECHNICIAN');
  return { technicianId, managedTechnicianId, resourceId: managedResourceId(technicianId, managedTechnicianId) };
}

const isFixedProvider = (technician: SchedulingTechnician & { serviceLocationType?: string }) =>
  technician.providerType === 'EQUIPMENT_COMPANY' || technician.serviceLocationType === 'Ponto Fixo' || technician.serviceLocationType === 'Ambos';
const isHomeProvider = (technician: SchedulingTechnician & { serviceLocationType?: string }) =>
  technician.providerType !== 'EQUIPMENT_COMPANY'
  && (!technician.serviceLocationType || technician.serviceLocationType === 'Domicílio' || technician.serviceLocationType === 'Ambos');

/** Recursos de cada visão da agenda. */
export function techniciansForScope<T extends SchedulingTechnician>(technicians: T[], scope: AvailabilityScope, managerId?: string): T[] {
  if (scope === 'managed') return technicians.filter(item => item.providerType === 'MANAGEMENT_COMPANY' && (!managerId || item.id === managerId));
  if (scope === 'fixed') return technicians.filter(item => isFixedProvider(item as any));
  return technicians.filter(item => isHomeProvider(item as any));
}

/**
 * Serviços que pertencem à visão: os atribuídos a um recurso do escopo e, na visão domicílio,
 * os ainda sem técnico (seguram vaga da janela).
 */
export function schedulesForScope<S extends SchedulingSchedule>(schedules: S[], scoped: SchedulingTechnician[], scope: AvailabilityScope): S[] {
  const ids = new Set(scoped.map(item => item.id));
  return schedules.filter(item => item.technicianId ? ids.has(item.technicianId) : scope === 'home' && item.isRemoteLocation !== false);
}

/** Campos do serviço devolvidos pela agenda: o suficiente para a grade, sem histórico nem dados sensíveis. */
export const SCHEDULE_VIEW_FIELDS = [
  'id', 'status', 'technicianId', 'managedTechnicianId', 'managedTechnicianName', 'confirmedDate', 'confirmedTime', 'preferredDate', 'preferredTime',
  'estimatedServiceDurationMinutes', 'scheduledStart', 'scheduledEnd', 'operationalWindowCode', 'regionId', 'isRemoteLocation', 'fixedPointId',
  'preReservationExpiresAt', 'operationalValidation', 'serviceType', 'vehiclePlate', 'clientName', 'osNumber', 'locationAddress',
  'responsibleAdmin', 'responsibleName', 'claimedById', 'claimedByName', 'version', 'requestFlow', 'createdAt', 'submittedAt', 'claimedAt', 'firstConfirmedAt',
] as const;

export function toScheduleView(id: string, data: Record<string, any>): SchedulingSchedule & Record<string, any> {
  const view: Record<string, any> = { id };
  for (const key of SCHEDULE_VIEW_FIELDS) if (key !== 'id' && data[key] !== undefined && data[key] !== null) view[key] = data[key];
  view.status = String(view.status || 'Solicitada');
  return view as SchedulingSchedule & Record<string, any>;
}

export function toTechnician(id: string, data: Record<string, any>): SchedulingTechnician & Record<string, any> {
  return { ...data, id, name: String(data.name || ''), active: data.active !== false };
}

export const sanitizeOsPrefix = (value: unknown): string => {
  const cleaned = String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
  return cleaned || 'GEN';
};

/** `OS:{prefixo}/{dd}/{mm}/{aa}-{NNNN}` */
export function formatOsNumber(prefix: string, date: string, sequence: number): string {
  const [year, month, day] = date.split('-');
  return `OS:${prefix}/${day}/${month}/${year.slice(2)}-${String(sequence).padStart(4, '0')}`;
}

export const compactDate = (date: string) => date.replace(/-/g, '');

/** Código HTTP da recusa de uma reserva inviável: vaga tomada ou regra operacional que exige sobrescrita. */
export function commitRefusalCode(decision: Pick<CommitDecision, 'reasons'>): 'SLOT_TAKEN' | 'OPERATIONAL_OVERRIDE_REQUIRED' {
  const taken = [CONFLICT_REASON_OVERLAP, COMMIT_REASON_NO_SLOT, COMMIT_REASON_CAPACITY];
  return decision.reasons.some(reason => taken.includes(reason)) ? 'SLOT_TAKEN' : 'OPERATIONAL_OVERRIDE_REQUIRED';
}

export type SalesStatus = 'AVAILABLE' | 'LOW' | 'FULL' | 'CONDITIONAL';
export const salesStatus = (available: number, conditional: number): SalesStatus =>
  available <= 0 ? 'FULL' : conditional > 0 && conditional >= available ? 'CONDITIONAL' : available === 1 ? 'LOW' : 'AVAILABLE';

export const clampSalesDays = (requested: unknown, config: Pick<OperationalConfig, 'nextAvailabilityDays'>): number => {
  const asked = requested === undefined || requested === null || requested === '' ? 14 : Number(requested);
  if (!Number.isInteger(asked) || asked < 1) throw new HttpError(400, 'Quantidade de dias inválida.', 'INVALID_DAYS');
  return Math.max(1, Math.min(asked, Math.max(1, Math.floor(config.nextAvailabilityDays || 30)), 60));
};
