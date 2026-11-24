import type { Schedule, ScheduleStatus } from '../../../types';

export type KanbanLaneId = 'solicitadas' | 'agendadas' | 'em_servico' | 'concluidas';

export interface KanbanLane { id: KanbanLaneId; title: string; statuses: ScheduleStatus[]; /** Status aplicado ao soltar um cartão nesta coluna. */ target: ScheduleStatus }

export const KANBAN_LANES: KanbanLane[] = [
  { id: 'solicitadas', title: 'Solicitadas', statuses: ['Solicitada', 'Em análise', 'Em orçamento', 'Autorizada'], target: 'Em análise' },
  { id: 'agendadas', title: 'Agendadas', statuses: ['Confirmada', 'Reagendada'], target: 'Confirmada' },
  { id: 'em_servico', title: 'Em serviço', statuses: ['Técnico no local', 'Cliente no local', 'Em andamento'], target: 'Em andamento' },
  { id: 'concluidas', title: 'Concluídas', statuses: ['Aguardando Vínculo', 'Concluída'], target: 'Concluída' },
];

export const laneForSchedule = (schedule: Pick<Schedule, 'status'>): KanbanLaneId | null =>
  KANBAN_LANES.find(lane => lane.statuses.includes(schedule.status))?.id ?? null;

/**
 * Movimentos permitidos no quadro. Só avança um passo ou volta uma etapa;
 * agendar exige técnico, data e horário confirmados, e concluir exige que o serviço tenha começado.
 */
export const canMoveKanban = (schedule: Schedule, target: KanbanLaneId): boolean => {
  const from = laneForSchedule(schedule);
  if (!from || from === target) return false;
  if (target === 'agendadas') {
    if (from === 'solicitadas') return !!(schedule.technicianId && schedule.confirmedDate && schedule.confirmedTime);
    return from === 'em_servico';
  }
  if (target === 'solicitadas') return from === 'agendadas';
  if (target === 'em_servico') return from === 'agendadas';
  return from === 'em_servico';
};

export const moveBlockedReason = (schedule: Schedule, target: KanbanLaneId): string | null => {
  if (canMoveKanban(schedule, target)) return null;
  if (target === 'agendadas' && laneForSchedule(schedule) === 'solicitadas') return 'Defina técnico, data e horário no cartão antes de agendar.';
  return 'Esse movimento não é permitido a partir da etapa atual.';
};

export const applyKanbanMove = (schedule: Schedule, target: KanbanLaneId, actor: string, now: number = Date.now()): Schedule => {
  const lane = KANBAN_LANES.find(l => l.id === target)!;
  return {
    ...schedule,
    status: lane.target,
    history: [...(schedule.history || []), { actionBy: actor, action: 'Moveu no quadro', timestamp: now, details: `${schedule.status} → ${lane.target}`, statusSnapshot: lane.target }],
  };
};
