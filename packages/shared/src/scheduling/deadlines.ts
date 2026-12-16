import { DEFAULT_OPERATIONAL_CONFIG } from './config';
import { isTerminalStatus } from './status';
import { zonedTimeToMs } from './time';
import type { SchedulingSchedule } from './types';

/**
 * Prazos da fila de solicitações: assumir → agendar → concluir. Só gera prazo quando há evento
 * confiável (`submittedAt`, `firstConfirmedAt`): registros antigos não recebem alerta retroativo.
 */
export type AgendaDeadlineConfig = { claimDeadlineMinutes: number; confirmationDeadlineMinutes: number; deadlineWarningMinutes: number };
export const DEFAULT_AGENDA_DEADLINES: AgendaDeadlineConfig = {
  claimDeadlineMinutes: DEFAULT_OPERATIONAL_CONFIG.claimDeadlineMinutes,
  confirmationDeadlineMinutes: DEFAULT_OPERATIONAL_CONFIG.confirmationDeadlineMinutes,
  deadlineWarningMinutes: DEFAULT_OPERATIONAL_CONFIG.deadlineWarningMinutes,
};

const positive = (value: unknown): number | null => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null;
const firstEvent = (schedule: SchedulingSchedule, pick: (event: NonNullable<SchedulingSchedule['history']>[number]) => boolean) =>
  positive([...(schedule.history || [])].filter(pick).sort((a, b) => a.timestamp - b.timestamp)[0]?.timestamp);

export const submittedTime = (schedule: SchedulingSchedule): number | null =>
  positive(schedule.submittedAt)
  ?? firstEvent(schedule, event => event.action === 'Solicitação enviada')
  ?? (schedule.requestFlow === 'quick' ? null : positive(schedule.createdAt));

export const claimTime = (schedule: SchedulingSchedule): number | null =>
  positive(schedule.claimedAt) ?? positive(schedule.analysisStartedAt)
  ?? firstEvent(schedule, event => ['Assumiu', 'Verificando'].includes(event.action));

export const confirmationTime = (schedule: SchedulingSchedule): number | null =>
  positive(schedule.firstConfirmedAt)
  ?? firstEvent(schedule, event => ['Agendamento confirmado', 'Confirmou', 'AGENDADO', 'AGENDADA'].includes(event.action) || ['AGENDADO', 'AGENDADA'].includes(String(event.statusSnapshot || '')));

/** Fim previsto do serviço no fuso da empresa. */
export function serviceEndTime(schedule: SchedulingSchedule, timeZone: string = DEFAULT_OPERATIONAL_CONFIG.timezone): number | null {
  if (schedule.scheduledEnd) {
    const zoned = /[zZ]|[+-]\d{2}:\d{2}$/.test(schedule.scheduledEnd);
    const parsed = zoned ? Date.parse(schedule.scheduledEnd) : (() => {
      const [date, time] = schedule.scheduledEnd!.split('T');
      return time ? zonedTimeToMs(date, time.slice(0, 5), timeZone) : NaN;
    })();
    if (Number.isFinite(parsed)) return parsed;
  }
  if (!schedule.confirmedDate || !schedule.confirmedTime) return null;
  const start = zonedTimeToMs(schedule.confirmedDate, schedule.confirmedTime, timeZone);
  return Number.isFinite(start) ? start + (schedule.estimatedServiceDurationMinutes || DEFAULT_OPERATIONAL_CONFIG.defaultServiceDurationMinutes) * 60_000 : null;
}

export type DeadlineKind = 'assumir' | 'agendar' | 'concluir';
export type DeadlineState = 'overdue' | 'warning' | 'ok';
export interface AgendaDeadline { kind: DeadlineKind; dueAt: number; minutesRemaining: number; state: DeadlineState }

export function agendaDeadlineState(
  schedule: SchedulingSchedule, now: number, config: AgendaDeadlineConfig = DEFAULT_AGENDA_DEADLINES, timeZone?: string,
): AgendaDeadline | null {
  if (isTerminalStatus(schedule)) return null;
  const submitted = positive(schedule.submittedAt), claimed = claimTime(schedule), confirmed = positive(schedule.firstConfirmedAt);
  const steps: Array<{ kind: DeadlineKind; dueAt: number | null }> = [
    { kind: 'assumir', dueAt: submitted && !claimed ? submitted + config.claimDeadlineMinutes * 60_000 : null },
    { kind: 'agendar', dueAt: submitted && !confirmed ? submitted + config.confirmationDeadlineMinutes * 60_000 : null },
    { kind: 'concluir', dueAt: confirmed ? serviceEndTime(schedule, timeZone) : null },
  ];
  const active = steps.filter((step): step is { kind: DeadlineKind; dueAt: number } => step.dueAt !== null).sort((a, b) => a.dueAt - b.dueAt)[0];
  if (!active) return null;
  return {
    ...active,
    minutesRemaining: Math.ceil((active.dueAt - now) / 60_000),
    state: now >= active.dueAt ? 'overdue' : now >= active.dueAt - config.deadlineWarningMinutes * 60_000 ? 'warning' : 'ok',
  };
}

const RANK: Record<DeadlineState, number> = { overdue: 0, warning: 1, ok: 2 };

/** Ordena por urgência: vencidos, perto de vencer, no prazo; sem prazo por último. */
export function compareByDeadline(a: SchedulingSchedule, b: SchedulingSchedule, now: number, config: AgendaDeadlineConfig = DEFAULT_AGENDA_DEADLINES, timeZone?: string): number {
  const left = agendaDeadlineState(a, now, config, timeZone), right = agendaDeadlineState(b, now, config, timeZone);
  const rank = (deadline: AgendaDeadline | null) => deadline ? RANK[deadline.state] : 3;
  return rank(left) - rank(right) || (left && right ? left.dueAt - right.dueAt : 0);
}

const KIND_LABEL: Record<DeadlineKind, string> = { assumir: 'Assumir', agendar: 'Agendar', concluir: 'Concluir' };
const formatMinutes = (minutes: number) => minutes >= 60 ? `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}` : `${minutes} min`;

/** "Agendar em 3h15" ou "Assumir vencido há 1h05". */
export function deadlineLabel(deadline: Pick<AgendaDeadline, 'kind' | 'state' | 'minutesRemaining'>): string {
  const kind = KIND_LABEL[deadline.kind] || deadline.kind;
  return deadline.state === 'overdue'
    ? `${kind} vencido há ${formatMinutes(Math.max(1, Math.abs(deadline.minutesRemaining)))}`
    : `${kind} em ${formatMinutes(Math.max(0, deadline.minutesRemaining))}`;
}

/**
 * Ordem da fila "prioridade e chegada": atrasados primeiro, depois a ordem de chegada.
 * `isOverdue` vem de quem conhece o atraso do serviço (a tela).
 */
export function compareByPriorityAndArrival(
  a: SchedulingSchedule, b: SchedulingSchedule, isOverdue: (schedule: SchedulingSchedule) => boolean,
): number {
  const overdue = Number(isOverdue(b)) - Number(isOverdue(a));
  if (overdue) return overdue;
  const arrival = (schedule: SchedulingSchedule) => submittedTime(schedule) ?? positive(schedule.createdAt) ?? 0;
  return arrival(a) - arrival(b);
}
