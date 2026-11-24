import { normalizePhone } from '@ktag/shared';
import type { Schedule, ScheduleStatus, Technician } from '../../../types';
import { scheduleDateKey, scheduleStartMs, toLocalISODate } from '../../../utils/scheduleDates';

export const PENDING_STATUSES: ScheduleStatus[] = ['Solicitada', 'Em análise', 'Em orçamento', 'Autorizada'];
export const SCHEDULED_STATUSES: ScheduleStatus[] = ['Confirmada', 'Reagendada', 'Técnico no local', 'Cliente no local', 'Em andamento', 'Aguardando Vínculo'];
export const FINAL_STATUSES: ScheduleStatus[] = ['Concluída', 'Cancelada', 'Frustrada'];
export const ALL_STATUSES: ScheduleStatus[] = ['Solicitada', 'Em análise', 'Em orçamento', 'Autorizada', 'Confirmada', 'Reagendada', 'Técnico no local', 'Cliente no local', 'Em andamento', 'Aguardando Vínculo', 'Concluída', 'Frustrada', 'Cancelada'];
/** Status em que o técnico já está a caminho ou atendendo (não conta como atraso). */
export const IN_SERVICE_STATUSES: ScheduleStatus[] = ['Técnico no local', 'Cliente no local', 'Em andamento'];

export const isFinalStatus = (status: string) => (FINAL_STATUSES as string[]).includes(status);

export type StatusTone = 'neutral' | 'accent' | 'emerald' | 'red' | 'blue' | 'purple';

/** Cor do selo por status; estado nunca depende só da cor (o selo sempre traz o texto). */
export const statusTone = (status: string): StatusTone => {
  switch (status) {
    case 'Concluída': case 'Autorizada': return 'emerald';
    case 'Cancelada': case 'Frustrada': return 'red';
    case 'Confirmada': case 'Reagendada': case 'Técnico no local': case 'Cliente no local': case 'Em andamento': return 'blue';
    case 'Aguardando Vínculo': return 'purple';
    case 'Em análise': case 'Em orçamento': return 'accent';
    default: return 'neutral';
  }
};

export interface DelayState {
  /** Já passou do horário confirmado e o serviço não começou nem terminou. */
  isOverdue: boolean;
  overdueMinutes: number;
  /** Minutos até o início (negativo = já passou). null quando não há horário confirmado. */
  minutesToStart: number | null;
}

export const getDelayState = (schedule: Schedule, now: number = Date.now()): DelayState => {
  const start = scheduleStartMs(schedule);
  if (start === null || isFinalStatus(schedule.status) || (IN_SERVICE_STATUSES as string[]).includes(schedule.status)) {
    return { isOverdue: false, overdueMinutes: 0, minutesToStart: start === null ? null : Math.ceil((start - now) / 60000) };
  }
  const diff = Math.ceil((start - now) / 60000);
  const isWaitingConfirmation = (PENDING_STATUSES as string[]).includes(schedule.status) && schedule.status !== 'Autorizada';
  return { isOverdue: diff < 0 && !isWaitingConfirmation, overdueMinutes: diff < 0 ? -diff : 0, minutesToStart: diff };
};

export type QueueOrder = 'priority' | 'arrival' | 'date';

/** Ordena a fila: prioridade (atrasados e depois ordem de chegada), chegada (mais antigos primeiro) ou data do serviço. */
export const sortQueue = (items: Schedule[], order: QueueOrder, now: number = Date.now()): Schedule[] => {
  const arrival = (a: Schedule, b: Schedule) => (a.createdAt || 0) - (b.createdAt || 0);
  const byDate = (a: Schedule, b: Schedule) => {
    const ka = `${scheduleDateKey(a) || '9999-99-99'} ${a.confirmedTime || a.preferredTime || '99:99'}`;
    const kb = `${scheduleDateKey(b) || '9999-99-99'} ${b.confirmedTime || b.preferredTime || '99:99'}`;
    return ka.localeCompare(kb) || arrival(a, b);
  };
  const copy = [...items];
  if (order === 'arrival') return copy.sort(arrival);
  if (order === 'date') return copy.sort(byDate);
  return copy.sort((a, b) => {
    const oa = getDelayState(a, now), ob = getDelayState(b, now);
    if (oa.isOverdue !== ob.isOverdue) return oa.isOverdue ? -1 : 1;
    if (oa.isOverdue && ob.isOverdue) return ob.overdueMinutes - oa.overdueMinutes;
    return arrival(a, b);
  });
};

export interface QueueCounts { pending: number; scheduled: number; history: number; overdue: number; unassigned: number }

export const countQueues = (items: Schedule[], now: number = Date.now()): QueueCounts => ({
  pending: items.filter(s => (PENDING_STATUSES as string[]).includes(s.status)).length,
  scheduled: items.filter(s => (SCHEDULED_STATUSES as string[]).includes(s.status)).length,
  history: items.filter(s => isFinalStatus(s.status)).length,
  overdue: items.filter(s => getDelayState(s, now).isOverdue).length,
  unassigned: items.filter(s => !s.technicianId && !isFinalStatus(s.status)).length,
});

export const technicianName = (technicians: Technician[], id?: string): string =>
  (id && technicians.find(t => t.id === id)?.name) || 'A definir';

/** Dados de pessoas vêm de bases externas e podem faltar: nunca deixe `undefined.split`/`localeCompare` quebrar a tela. */
export const safeText = (value: unknown): string => (typeof value === 'string' ? value : '');

export const firstName = (value: unknown, fallback = 'Cliente'): string => safeText(value).trim().split(/\s+/)[0] || fallback;

export const isTechnicianUnavailable = (technician: Technician, date: Date | string): boolean =>
  !!technician.unavailableDates?.includes(typeof date === 'string' ? date : toLocalISODate(date));

/** Busca por placa, modelo, nomes, endereço, OS, IMEIs e telefone. Campos ausentes nunca quebram a busca. */
export const scheduleMatchesSearch = (s: Schedule, term: string): boolean => {
  const lower = term.trim().toLowerCase();
  if (!lower) return true;
  const phoneTerm = normalizePhone(term);
  return [s.vehiclePlate, s.vehicleModel, s.requesterName, s.clientName, s.locationAddress, s.osNumber, s.installedImei, s.installedTagImei]
    .some(v => safeText(v).toLowerCase().includes(lower)) || (phoneTerm.length > 0 && normalizePhone(s.clientPhone).includes(phoneTerm));
};

/**
 * Pendências de conclusão: o que falta para fechar a ficha de um serviço já executado
 * (equipamento vinculado e assinatura da OS). Só vale para instalação e manutenção.
 */
export const completionMissing = (s: Schedule): string[] => {
  if (!['Aguardando Vínculo', 'Concluída'].includes(s.status)) return [];
  if (!['Instalação', 'Manutenção'].includes(s.serviceType)) return [];
  const missing: string[] = [];
  if (['Rastreador', 'Rastreador + Tag'].includes(s.deviceType) && !s.installedImei && !s.assignedTrackerId) missing.push('rastreador vinculado');
  if (['Tag', 'Rastreador + Tag'].includes(s.deviceType) && !s.installedTagImei && !s.assignedTagId) missing.push('tag vinculada');
  if (s.status === 'Concluída' && !s.osSignature) missing.push('assinatura da OS');
  return missing;
};
