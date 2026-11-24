import { isValidPhone } from '@ktag/shared';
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
  preferredTime: string;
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
  if (!v.preferredTime) e.preferredTime = 'Informe o horário.';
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
