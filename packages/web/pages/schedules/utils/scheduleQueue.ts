import {
  agendaDeadlineState, compareByDeadline, compareByPriorityAndArrival, submittedTime,
  type AgendaDeadlineConfig,
} from '@ktag/shared';
import type { Schedule } from '../../../types';
import { parseISODate, toLocalISODate } from '../../../utils/scheduleDates';
import { effectiveStatus, isTerminalSchedule } from './scheduleStatusUtils';
import { getDelayState, scheduleMatchesSearch } from './scheduleDomain';

export const DAY_MS = 86_400_000;
/** Janela de exibição da fila: OS em aberto e as criadas nos últimos 120 dias. */
export const SCHEDULE_WINDOW_DAYS = 120;
/** Quanto "Carregar histórico" amplia a janela a cada clique. */
export const HISTORY_STEP_DAYS = 365;

export type QueueStage = 'pendentes' | 'agendados' | 'historico';
export type QueueOrder = 'priority' | 'arrival' | 'deadline';

export interface QueueContext {
  now: number;
  deadlines: AgendaDeadlineConfig;
  timeZone?: string;
}

/** Aba da fila em que a OS aparece. "Autorizada" continua em Pendentes (falta confirmar a agenda). */
export const queueStage = (schedule: Pick<Schedule, 'status'>): QueueStage => {
  const status = effectiveStatus(schedule);
  if (status === 'CONCLUIDO' || status === 'CANCELADO' || status === 'NAO_REALIZADO') return 'historico';
  if (['AGENDADO', 'EM_DESLOCAMENTO', 'NO_LOCAL', 'EM_ATENDIMENTO', 'AGUARDANDO_VINCULO'].includes(status)) return 'agendados';
  return 'pendentes';
};

// --- Responsável ---------------------------------------------------------------------------

const CLAIM_ACTIONS = ['Assumiu', 'Verificando'];

const lastClaimEvent = (schedule: Schedule) => [...(schedule.history || [])].reverse().find(event => CLAIM_ACTIONS.includes(event.action));

export interface ResponsibleInfo { id?: string; name?: string }

/** Responsável pela análise: campos do servidor primeiro; registros antigos usam o histórico ("Assumiu"/"Verificando"). */
export const responsibleOf = (schedule: Schedule): ResponsibleInfo | null => {
  const id = schedule.responsibleAdmin || schedule.claimedById || undefined;
  const fromHistory = lastClaimEvent(schedule)?.actionBy;
  const name = schedule.responsibleName || schedule.claimedByName || fromHistory || undefined;
  return id || name ? { id, name } : null;
};

export const hasResponsible = (schedule: Schedule): boolean => responsibleOf(schedule) !== null;

/** Pode ser assumida: aberta e sem responsável. */
export const canClaimSchedule = (schedule: Schedule): boolean => !isTerminalSchedule(schedule) && !hasResponsible(schedule);

/** Chave estável do responsável (id; sem id, o nome do histórico). */
export const responsibleKey = (schedule: Schedule): string => {
  const info = responsibleOf(schedule);
  return info?.id || (info?.name ? `name:${info.name}` : '');
};

/** "Somente minhas OS's": compara por ID (solicitante, responsável ou quem assumiu), nunca por nome. */
export const isMine = (schedule: Schedule, userId: string | undefined | null): boolean =>
  !!userId && (schedule.requesterId === userId || schedule.responsibleAdmin === userId || schedule.claimedById === userId);

/** "Minhas solicitações": as que o usuário abriu. */
export const isRequestedBy = (schedule: Schedule, userId: string | undefined | null): boolean => !!userId && schedule.requesterId === userId;

// --- Ficha ---------------------------------------------------------------------------------

/** O que falta na ficha para executar o serviço (placa, modelo, cliente, telefone e endereço). */
export const fichaMissing = (schedule: Schedule): string[] => {
  const missing: string[] = [];
  if (!String(schedule.vehiclePlate || '').trim()) missing.push('placa');
  if (!String(schedule.vehicleModel || '').trim()) missing.push('modelo');
  if (!String(schedule.clientName || '').trim()) missing.push('cliente');
  if (!String(schedule.clientPhone || '').trim()) missing.push('telefone');
  if (!String(schedule.locationAddress || '').trim()) missing.push('endereço');
  return missing;
};

// --- Janela de exibição --------------------------------------------------------------------

/** Início da janela: 120 dias para trás (mais o que o usuário pediu) ou antes, se um filtro de data chegar mais longe. */
export const displayWindowStart = (now: number, extraDays: number, filterStartDate?: string): number => {
  const base = now - (SCHEDULE_WINDOW_DAYS + extraDays) * DAY_MS;
  const filter = parseISODate(filterStartDate);
  return filter ? Math.min(base, filter.getTime() - 2 * DAY_MS) : base;
};

export const isInDisplayWindow = (schedule: Schedule, windowStart: number): boolean =>
  !isTerminalSchedule(schedule) || Number(schedule.createdAt || 0) >= windowStart;

// --- Ordenação -----------------------------------------------------------------------------

/** Fila: prioridade e chegada (atrasos primeiro), ordem de chegada ou prazo vencendo. Desempate estável por id. */
export const sortQueue = (items: Schedule[], order: QueueOrder, ctx: QueueContext): Schedule[] => {
  const arrival = (schedule: Schedule) => submittedTime(schedule) ?? Number(schedule.createdAt || 0);
  const byArrival = (a: Schedule, b: Schedule) => arrival(a) - arrival(b) || a.id.localeCompare(b.id);
  const isOverdue = (schedule: { id: string }) => getDelayState(schedule as Schedule, ctx.now).isOverdue;
  return [...items].sort((a, b) => {
    if (order === 'arrival') return byArrival(a, b);
    if (order === 'deadline') return compareByDeadline(a, b, ctx.now, ctx.deadlines, ctx.timeZone) || byArrival(a, b);
    return compareByPriorityAndArrival(a, b, isOverdue) || a.id.localeCompare(b.id);
  });
};

export const deadlineFor = (schedule: Schedule, ctx: QueueContext) => agendaDeadlineState(schedule, ctx.now, ctx.deadlines, ctx.timeZone);

// --- Filtros -------------------------------------------------------------------------------

export type ShiftFilter = 'all' | 'Manhã' | 'Tarde' | 'Noite';

export interface QueueFilters {
  search: string;
  /** 'all' | 'none' (sem técnico) | id do técnico. */
  tech: string;
  service: string;
  status: string;
  device: string;
  shift: ShiftFilter;
  activeClient: boolean;
  onlyMine: boolean;
  unclaimed: boolean;
  overdue: boolean;
  startDate: string;
  endDate: string;
}

export const DEFAULT_QUEUE_FILTERS: QueueFilters = {
  search: '', tech: 'all', service: 'all', status: 'all', device: 'all', shift: 'all',
  activeClient: false, onlyMine: false, unclaimed: false, overdue: false, startDate: '', endDate: '',
};

/** Quantos filtros além da busca e das datas estão ativos (selo do botão "Filtros" no celular). */
export const activeFilterCount = (filters: QueueFilters): number => [
  filters.tech !== 'all', filters.service !== 'all', filters.device !== 'all', filters.status !== 'all', filters.shift !== 'all',
  filters.activeClient, filters.onlyMine, filters.unclaimed,
].filter(Boolean).length;

export const shiftOf = (schedule: Partial<Pick<Schedule, 'confirmedTime' | 'preferredTime'>>): Exclude<ShiftFilter, 'all'> | null => {
  const time = schedule.confirmedTime || schedule.preferredTime;
  if (!time) return null;
  const hours = parseInt(time.split(':')[0], 10);
  if (!Number.isFinite(hours)) return null;
  return hours < 12 ? 'Manhã' : hours < 18 ? 'Tarde' : 'Noite';
};

const createdKey = (schedule: Schedule) => (schedule.createdAt ? toLocalISODate(new Date(schedule.createdAt)) : '');

/** Data usada pelo filtro "De/Até" em cada aba (a mesma regra do Lock). */
export const stageDateKey = (schedule: Schedule, stage: QueueStage): string => {
  if (stage === 'pendentes') return schedule.preferredDate || createdKey(schedule);
  if (stage === 'agendados') return schedule.confirmedDate || schedule.preferredDate || createdKey(schedule);
  return schedule.confirmedDate || createdKey(schedule);
};

export interface FilterContext {
  userId?: string | null;
  now: number;
  windowStart: number;
}

/** Aplica busca, janela e filtros da fila (sem a aba). */
export const filterQueueBase = (schedules: Schedule[], filters: QueueFilters, ctx: FilterContext): Schedule[] =>
  schedules.filter(schedule => {
    if (!isInDisplayWindow(schedule, ctx.windowStart)) return false;
    if (filters.search && !scheduleMatchesSearch(schedule, filters.search)) return false;
    if (filters.service !== 'all' && schedule.serviceType !== filters.service) return false;
    if (filters.status !== 'all' && schedule.status !== filters.status) return false;
    if (filters.device !== 'all' && schedule.deviceType !== filters.device) return false;
    if (filters.tech === 'none' ? !!schedule.technicianId : filters.tech !== 'all' && schedule.technicianId !== filters.tech) return false;
    if (filters.shift !== 'all' && shiftOf(schedule) !== filters.shift) return false;
    if (filters.activeClient && String(schedule.clientStatus || '').toUpperCase() !== 'ATIVO') return false;
    if (filters.onlyMine && !isMine(schedule, ctx.userId)) return false;
    if (filters.unclaimed && (hasResponsible(schedule) || isTerminalSchedule(schedule))) return false;
    return true;
  });

/** Lista de uma aba. Com "atrasados" ligado a aba é ignorada e a lista vem do maior atraso para o menor. */
export const filterQueueStage = (base: Schedule[], stage: QueueStage, filters: QueueFilters, ctx: FilterContext): Schedule[] => {
  if (filters.overdue) {
    return base
      .map(schedule => ({ schedule, delay: getDelayState(schedule, ctx.now) }))
      .filter(item => item.delay.isOverdue)
      .sort((a, b) => b.delay.overdueMinutes - a.delay.overdueMinutes)
      .map(item => item.schedule);
  }
  return base.filter(schedule => {
    if (queueStage(schedule) !== stage) return false;
    if (!filters.startDate && !filters.endDate) return true;
    const key = stageDateKey(schedule, stage);
    if (!key) return false;
    return (!filters.startDate || key >= filters.startDate) && (!filters.endDate || key <= filters.endDate);
  });
};

export const queueTabCounts = (base: Schedule[], filters: QueueFilters, ctx: FilterContext): Record<QueueStage, number> => ({
  pendentes: filterQueueStage(base, 'pendentes', { ...filters, overdue: false }, ctx).length,
  agendados: filterQueueStage(base, 'agendados', { ...filters, overdue: false }, ctx).length,
  historico: filterQueueStage(base, 'historico', { ...filters, overdue: false }, ctx).length,
});

// --- Erros da API de agenda ----------------------------------------------------------------

/** Mensagem amigável para falhas de "assumir" e "transferir". 409 usa o texto do servidor; 404/rede viram aviso de indisponibilidade. */
export const describeClaimError = (error: unknown): string => {
  const status = Number((error as { status?: number } | null)?.status ?? -1);
  const message = String((error as { message?: string } | null)?.message || '').trim();
  if (status === 409) return message || 'Esta solicitação já tem outro responsável. Atualize a lista e confira.';
  if (status === 404 || status === 0 || status === -1 || status >= 500) return 'O serviço da agenda não respondeu agora. Tente novamente em instantes.';
  if (status === 401 || status === 403) return 'Você não tem permissão para esta ação.';
  return message || 'Não foi possível concluir a ação. Tente novamente.';
};
