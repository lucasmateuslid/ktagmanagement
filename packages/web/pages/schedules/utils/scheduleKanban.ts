import type { Schedule, ScheduleStatus, Technician } from '../../../types';
import { toLocalISODate } from '../../../utils/scheduleDates';
import { effectiveStatus } from './scheduleStatusUtils';
import { hasResponsible, responsibleKey, responsibleOf } from './scheduleQueue';
import { scheduleMatchesSearch } from './scheduleDomain';

export type KanbanLaneId = 'solicitadas' | 'agendadas' | 'em_servico' | 'concluidas' | 'finalizadas';

export interface KanbanLane {
  id: KanbanLaneId;
  title: string;
  /** Classe da borda superior da raia (cor de estado). */
  tone: string;
  /** Status canônicos (do motor) que pertencem à raia. */
  statuses: string[];
  /** Status do app aplicado ao soltar um cartão na raia. */
  target: ScheduleStatus;
}

/** As 5 raias do Lock, mapeadas para os status do app por `effectiveStatus` (motor `canonicalStatus`). */
export const KANBAN_LANES: KanbanLane[] = [
  { id: 'solicitadas', title: 'Solicitadas', tone: 'border-t-yellow-400', statuses: ['PRE_RESERVA', 'AGUARDANDO_DOCUMENTO', 'AGUARDANDO_CONFIRMACAO_OPERACIONAL', 'EM_ORCAMENTO'], target: 'Em análise' },
  { id: 'agendadas', title: 'Agendadas', tone: 'border-t-blue-500', statuses: ['AGENDADO'], target: 'Confirmada' },
  { id: 'em_servico', title: 'Em serviço', tone: 'border-t-sky-500', statuses: ['EM_DESLOCAMENTO', 'NO_LOCAL', 'EM_ATENDIMENTO'], target: 'Em andamento' },
  { id: 'concluidas', title: 'Concluídas', tone: 'border-t-violet-500', statuses: ['AGUARDANDO_VINCULO'], target: 'Aguardando Vínculo' },
  { id: 'finalizadas', title: 'Finalizadas', tone: 'border-t-emerald-500', statuses: ['CONCLUIDO'], target: 'Concluída' },
];

export const laneForSchedule = (schedule: Pick<Schedule, 'status'>): KanbanLaneId | null =>
  KANBAN_LANES.find(lane => lane.statuses.includes(effectiveStatus(schedule)))?.id ?? null;

const INSTALLED_DEVICES = ['Rastreador', 'Tag', 'Rastreador + Tag'];

/**
 * Movimentos permitidos (regras do Lock sobre os nossos status):
 * - Solicitadas → Agendadas só de documento/confirmação/orçamento, e exige técnico, data e horário;
 * - Agendadas → Solicitadas ou Em serviço;
 * - Em serviço → Solicitadas, ou Concluídas (com equipamento a vincular) / Finalizadas (sem equipamento);
 * - Concluídas → Finalizadas. Finalizadas não voltam.
 */
export const canMoveKanban = (schedule: Schedule, target: KanbanLaneId): boolean => {
  const from = laneForSchedule(schedule);
  if (!from || from === target) return false;
  if (from === 'solicitadas') {
    return target === 'agendadas'
      && ['AGUARDANDO_DOCUMENTO', 'AGUARDANDO_CONFIRMACAO_OPERACIONAL', 'EM_ORCAMENTO'].includes(effectiveStatus(schedule))
      && !!(schedule.technicianId && schedule.confirmedDate && schedule.confirmedTime);
  }
  if (from === 'agendadas') return target === 'solicitadas' || target === 'em_servico';
  if (from === 'em_servico') return target === 'solicitadas' || (INSTALLED_DEVICES.includes(schedule.deviceType || '') ? target === 'concluidas' : target === 'finalizadas');
  return from === 'concluidas' && target === 'finalizadas';
};

export const moveBlockedReason = (schedule: Schedule, target: KanbanLaneId): string | null => {
  if (canMoveKanban(schedule, target)) return null;
  if (target === 'agendadas' && laneForSchedule(schedule) === 'solicitadas') return 'Defina técnico, data e horário na ficha antes de agendar.';
  return 'Esse movimento não é permitido a partir da etapa atual.';
};

export const applyKanbanMove = (schedule: Schedule, target: KanbanLaneId, actor: string, now: number = Date.now()): Schedule => {
  const lane = KANBAN_LANES.find(l => l.id === target)!;
  return {
    ...schedule,
    status: lane.target,
    ...(target === 'agendadas' && !schedule.firstConfirmedAt ? { firstConfirmedAt: now } : {}),
    ...(target === 'finalizadas' && !schedule.completedAt ? { completedAt: now } : {}),
    history: [...(schedule.history || []), { actionBy: actor, action: 'Moveu no quadro', timestamp: now, details: `${schedule.status} → ${lane.target}`, statusSnapshot: lane.target }],
  };
};

// --- Filtros do quadro ---------------------------------------------------------------------

export type KanbanPeriod = 'all' | 'day' | 'week' | 'month';

export interface KanbanFilters {
  period: KanbanPeriod;
  /** AAAA-MM-DD de referência para dia/semana/mês. */
  referenceDate: string;
  technicianId: string;
  /** Chave de `responsibleKey`. */
  consultantKey: string;
  serviceType: string;
  installationType: string;
  search: string;
}

export const emptyKanbanFilters = (referenceDate: string): KanbanFilters => ({
  period: 'all', referenceDate, technicianId: '', consultantKey: '', serviceType: '', installationType: '', search: '',
});

/** Data usada pelo quadro: confirmada, preferida ou a da criação. */
export const kanbanDateOf = (schedule: Schedule): string => schedule.confirmedDate || schedule.preferredDate || toLocalISODate(new Date(schedule.createdAt));

export const filterKanban = (schedules: Schedule[], filters: KanbanFilters): Schedule[] => {
  const weekRange = (() => {
    const selected = new Date(`${filters.referenceDate}T12:00:00`);
    selected.setDate(selected.getDate() - ((selected.getDay() + 6) % 7));
    const start = toLocalISODate(selected);
    selected.setDate(selected.getDate() + 6);
    return { start, end: toLocalISODate(selected) };
  })();
  return schedules.filter(item => {
    const date = kanbanDateOf(item);
    if (filters.period === 'day' && date !== filters.referenceDate) return false;
    if (filters.period === 'month' && !date.startsWith(filters.referenceDate.slice(0, 7))) return false;
    if (filters.period === 'week' && (date < weekRange.start || date > weekRange.end)) return false;
    if (filters.technicianId && item.technicianId !== filters.technicianId) return false;
    if (filters.consultantKey && responsibleKey(item) !== filters.consultantKey) return false;
    if (filters.serviceType && item.serviceType !== filters.serviceType) return false;
    if (filters.installationType && item.deviceType !== filters.installationType) return false;
    return scheduleMatchesSearch(item, filters.search);
  });
};

/** Opções do filtro "Consultor": quem assumiu alguma OS (por id; sem id, pelo nome do histórico). */
export const kanbanConsultants = (schedules: Schedule[]): Array<[string, string]> => {
  const map = new Map<string, string>();
  schedules.filter(hasResponsible).forEach(item => {
    const key = responsibleKey(item);
    if (key && !map.has(key)) map.set(key, responsibleOf(item)?.name || key);
  });
  return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
};

export const kanbanTechnicianName = (technicians: Technician[], id?: string) => technicians.find(t => t.id === id)?.name;
