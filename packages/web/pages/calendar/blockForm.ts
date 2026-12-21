import { timeToMinutes, type OperationalConfig, type ScheduleBlock, type UnavailabilityKind } from '@ktag/shared';

export const DEFAULT_BLOCK_REASON = 'Serviço para outra empresa';

export const BLOCK_PERIODS: Array<{ value: UnavailabilityKind; label: string }> = [
  { value: 'FULL_DAY', label: 'Dia inteiro' },
  { value: 'MORNING', label: 'Manhã' },
  { value: 'AFTERNOON', label: 'Tarde' },
  { value: 'CUSTOM', label: 'Intervalo' },
];

export interface BlockDraft {
  id?: string;
  technicianId: string;
  date: string;
  period: UnavailabilityKind;
  startTime: string;
  endTime: string;
  reason: string;
}

export interface BlockErrors { reason?: string; time?: string }

/** Validação do formulário de bloqueio (mensagens para exibir inline no campo). */
export function validateBlock(draft: BlockDraft): BlockErrors {
  const errors: BlockErrors = {};
  if (!draft.reason.trim()) errors.reason = 'Informe onde ou por que o técnico estará ocupado.';
  if (draft.period === 'CUSTOM' && (!draft.startTime || !draft.endTime || timeToMinutes(draft.endTime) <= timeToMinutes(draft.startTime))) errors.time = 'O horário final deve ser posterior ao inicial.';
  return errors;
}

/** Bloqueio a gravar: horários só existem no intervalo livre. */
export function toScheduleBlock(draft: BlockDraft, newId: () => string): ScheduleBlock {
  const block: ScheduleBlock = { id: draft.id || newId(), technicianId: draft.technicianId, date: draft.date, period: draft.period, reason: draft.reason.trim() };
  if (draft.period === 'CUSTOM') { block.startTime = draft.startTime; block.endTime = draft.endTime; }
  return block;
}

/** Faixa das janelas de uma parte do dia, para mostrar o que o bloqueio cobre. */
export function periodSpan(config: OperationalConfig, period: UnavailabilityKind): { start: string; end: string } | null {
  const windows = config.windows.filter(window => window.enabled && window.acceptsAppointments);
  const picked = period === 'FULL_DAY' ? windows : period === 'CUSTOM' ? [] : windows.filter(window => window.period === period);
  if (!picked.length) return null;
  const sorted = [...picked].sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
  return { start: sorted[0].startTime, end: sorted.reduce((end, window) => timeToMinutes(window.endTime) > timeToMinutes(end) ? window.endTime : end, sorted[0].endTime) };
}
