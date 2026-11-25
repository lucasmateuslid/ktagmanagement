import { isValidPhone, minutesToTime, timeToMinutes, zonedTimeToMs, type OperationalWindow, type ResourceAvailability } from '@ktag/shared';
import type { DeviceType, ServiceType } from '../types';
import { isISODate, normalizeTime, toLocalISODate } from './scheduleDates';

export interface ScheduleRequestValues {
  vehiclePlate: string;
  vehicleModel: string;
  clientName: string;
  clientPhone: string;
  deviceType?: DeviceType;
  serviceType?: ServiceType;
  needsInspection?: boolean;
  paymentOnSite?: boolean;
  /** `ponto_fixo` atende numa base com técnico definido; `volante` vai até o endereço. */
  place: 'volante' | 'ponto_fixo' | null;
  technicianId: string;
  locationAddress: string;
  preferredDate: string;
  /** Início da janela escolhida (modo janela) ou horário digitado (modo livre). */
  preferredTime: string;
  /** Código da janela operacional escolhida; vazio no modo livre. */
  windowCode?: string;
}

export type ScheduleRequestField = keyof ScheduleRequestValues;
export type ScheduleRequestErrors = Partial<Record<ScheduleRequestField, string>>;
export type ScheduleRequestStep = 1 | 2 | 3;

/** Campos de cada passo do formulário (o passo 4 é só revisão). */
export const STEP_FIELDS: Record<ScheduleRequestStep, ScheduleRequestField[]> = {
  1: ['vehiclePlate', 'vehicleModel', 'clientName', 'clientPhone'],
  2: ['serviceType', 'deviceType', 'needsInspection', 'paymentOnSite'],
  3: ['place', 'technicianId', 'locationAddress', 'preferredDate', 'preferredTime'],
};

export const STEP_LABELS = ['Veículo e cliente', 'Serviço', 'Data e local', 'Revisão'] as const;

/** Placa antiga (ABC1234) ou Mercosul (ABC1D23). */
export const isValidPlate = (plate: string): boolean => /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(plate);

export interface ValidationContext {
  /** A empresa não tem integração SGA: o nome do cliente é obrigatório. */
  requiresClientName: boolean;
  /** Edição de um agendamento existente aceita datas passadas. */
  isEditing: boolean;
  today?: Date;
  /** A data/hora vem da escolha de uma janela da empresa. Falso quando a API de vagas falhou ou na edição (horário livre). */
  windowMode?: boolean;
}

export const validateScheduleRequest = (v: ScheduleRequestValues, ctx: ValidationContext): ScheduleRequestErrors => {
  const e: ScheduleRequestErrors = {};
  const plate = v.vehiclePlate.trim().toUpperCase();
  if (!plate) e.vehiclePlate = 'Informe a placa do veículo.';
  else if (!isValidPlate(plate)) e.vehiclePlate = 'Placa inválida. Use o formato ABC1234 ou ABC1D23.';
  if (!v.vehicleModel.trim()) e.vehicleModel = 'Informe o modelo do veículo.';
  if (ctx.requiresClientName && !v.clientName.trim()) e.clientName = 'Informe o nome do cliente (obrigatório para esta empresa).';
  if (v.clientPhone && !isValidPhone(v.clientPhone)) e.clientPhone = 'Informe o DDD e um telefone com 10 ou 11 dígitos.';

  if (!v.serviceType) e.serviceType = 'Escolha o tipo de serviço.';
  if (!v.deviceType) e.deviceType = 'Selecione o tipo de dispositivo.';
  if (v.needsInspection === undefined) e.needsInspection = 'Informe se o veículo precisa de vistoria.';
  if (v.paymentOnSite === undefined) e.paymentOnSite = 'Informe se o pagamento será feito no local.';

  if (!v.place) e.place = 'Escolha o local de atendimento.';
  if (v.place === 'ponto_fixo' && !v.technicianId) e.technicianId = 'Selecione o técnico do ponto fixo.';
  if (v.place === 'volante' && !v.locationAddress.trim()) e.locationAddress = 'Busque e confirme o endereço do atendimento.';
  if (!v.preferredDate) e.preferredDate = 'Informe a data do serviço.';
  else if (!isISODate(v.preferredDate)) e.preferredDate = 'Data inválida.';
  else if (!ctx.isEditing && v.preferredDate < toLocalISODate(ctx.today ?? new Date())) e.preferredDate = 'A data não pode estar no passado.';
  if (ctx.windowMode) {
    if (v.place && (!v.preferredTime || !v.windowCode)) e.preferredTime = 'Escolha uma janela com vaga.';
  } else if (!v.preferredTime) e.preferredTime = 'Informe o horário.';
  else if (!normalizeTime(v.preferredTime)) e.preferredTime = 'Horário inválido.';
  return e;
};

export const validateStep = (step: ScheduleRequestStep, v: ScheduleRequestValues, ctx: ValidationContext): ScheduleRequestErrors => {
  const all = validateScheduleRequest(v, ctx);
  const own = STEP_FIELDS[step];
  return Object.fromEntries(Object.entries(all).filter(([field]) => own.includes(field as ScheduleRequestField))) as ScheduleRequestErrors;
};

/** Primeiro passo (1 a 3) com erro, ou null quando está tudo certo. */
export const firstInvalidStep = (errors: ScheduleRequestErrors): ScheduleRequestStep | null =>
  ([1, 2, 3] as ScheduleRequestStep[]).find(step => STEP_FIELDS[step].some(f => errors[f])) ?? null;

/* ───────────── Janelas de vagas ───────────── */

/** Uma janela oferecida na escolha de data/hora. `startTime` é o que vai para `preferredTime`. */
export interface WindowOption {
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  /** Vagas livres (ponto fixo: 0 ou 1). */
  available: number;
  /** Janela extra (fora do expediente). */
  extra: boolean;
  /** Lotada, indisponível ou já passou: não pode ser escolhida. */
  disabled: boolean;
  /** Motivo curto exibido quando desabilitada. */
  reason?: string;
}

interface SalesWindowLike { code: string; name: string; startTime: string; endTime: string; available: number; status?: string; extra?: boolean }

export const windowRange = (window: Pick<WindowOption, 'startTime' | 'endTime'>) => `${window.startTime}–${window.endTime}`;

export const availableLabel = (window: Pick<WindowOption, 'available' | 'disabled'>): string =>
  window.disabled ? 'Lotada' : window.available === 1 ? '1 vaga' : `${window.available} vagas`;

/** Janelas de um dia da consulta de vendas (domicílio). */
export function salesWindowOptions(windows: SalesWindowLike[] | undefined): WindowOption[] {
  return (windows || []).map(window => ({
    code: window.code, name: window.name || window.code, startTime: window.startTime, endTime: window.endTime,
    available: Math.max(0, window.available || 0), extra: Boolean(window.extra),
    disabled: !(window.available > 0), reason: window.available > 0 ? undefined : 'Lotada',
  }));
}

/**
 * Janelas de um ponto fixo: as janelas da empresa que aceitam agendamento, livres quando o recurso
 * tem um intervalo viável dentro delas. O horário gravado é o início do primeiro intervalo livre.
 */
export function fixedPointWindowOptions(resource: ResourceAvailability | undefined, windows: OperationalWindow[]): WindowOption[] {
  return windows
    .filter(window => window.enabled && window.acceptsAppointments && !window.isBreak)
    .map(window => {
      const free = (resource?.availableIntervals || []).filter(item => item.windowCode === window.code && item.risk !== 'UNFEASIBLE');
      const start = normalizeTime(free[0]?.start) || window.startTime;
      const working = Boolean(resource?.working);
      const disabled = !working || free.length === 0;
      return {
        code: window.code, name: window.name, startTime: start, endTime: window.endTime,
        available: disabled ? 0 : free.length, extra: window.isExtra, disabled,
        reason: !resource ? 'Sem dados' : !working ? (resource.conflicts?.[0] || 'Fora da escala') : disabled ? 'Lotada' : undefined,
      };
    });
}

/** A janela escolhida ainda existe e tem vaga? Usado ao trocar de data ou endereço. */
export const isWindowStillAvailable = (options: WindowOption[], code?: string): boolean => options.some(option => option.code === code && !option.disabled);

/** Instantes ISO de início e fim do serviço, no fuso da empresa. */
export function buildScheduleTimes(date: string, time: string, durationMinutes: number, timezone: string): { scheduledStart: string; scheduledEnd: string } | null {
  const hhmm = normalizeTime(time);
  if (!isISODate(date) || !hhmm) return null;
  try {
    const start = zonedTimeToMs(date, hhmm, timezone);
    if (!Number.isFinite(start)) return null;
    return { scheduledStart: new Date(start).toISOString(), scheduledEnd: new Date(start + Math.max(1, durationMinutes) * 60_000).toISOString() };
  } catch {
    return null;
  }
}

/** Fim da janela a partir do início e da duração padrão (mostrado no resumo). */
export const endTimeFrom = (start: string, durationMinutes: number): string => minutesToTime(Math.min(timeToMinutes(start) + durationMinutes, 24 * 60 - 1));

/** Prefixo do número da OS: `OS:{prefixo}/dd/mm/aa-`. */
export const osPrefix = (companyPrefix: string | undefined, now: Date): string =>
  `OS:${companyPrefix || 'GEN'}/${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getFullYear()).slice(-2)}-`;

/** Número da OS pelo método local (contagem do dia), usado quando a API de numeração não responde. */
export const localOsNumber = (companyPrefix: string | undefined, now: Date, existing: Array<{ osNumber?: string }>): string => {
  const prefix = osPrefix(companyPrefix, now);
  return `${prefix}${String(existing.filter(item => item.osNumber?.startsWith(prefix)).length + 1).padStart(4, '0')}`;
};

/** Aceita as formas que a API pode devolver (`{ osNumber }`, `{ number }` ou texto puro); vazio quando inválido. */
export const parseOsNumber = (result: unknown): string => {
  const value = typeof result === 'string' ? result : (result as { osNumber?: unknown; number?: unknown } | null)?.osNumber ?? (result as { number?: unknown } | null)?.number;
  return typeof value === 'string' && value.trim().startsWith('OS:') ? value.trim() : '';
};
