import React from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import { Schedule } from '../../../types';
import { useNow } from '../../../hooks/useNow';
import { cn } from '../../../lib/utils';
import { getDelayState } from '../utils/scheduleDomain';
import { effectiveStatus } from '../utils/scheduleStatusUtils';

const WAITING = ['PRE_RESERVA', 'AGUARDANDO_DOCUMENTO', 'AGUARDANDO_CONFIRMACAO_OPERACIONAL', 'EM_ORCAMENTO'];
const SCHEDULED = ['AGENDADO', 'EM_DESLOCAMENTO'];

const hm = (minutes: number) => `${minutes >= 60 ? `${Math.floor(minutes / 60)}h ` : ''}${minutes % 60}m`;
const base = 'flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-2xs font-bold tabular-nums';

interface ScheduleTimerProps {
  schedule: Schedule;
  /** O cartão já mostra o selo de atraso: não repetir "Atrasado há …" nem o pulso. */
  omitOverdue?: boolean;
  /** Mostra há quanto tempo a solicitação espera (pré-reserva, aguardando, orçamento). */
  showWaiting?: boolean;
}

/** Cronômetro do cartão: "Aguardando há 45m", "Faltam 1h 5m" ou "Atrasado há 20m". */
export const ScheduleTimer: React.FC<ScheduleTimerProps> = ({ schedule, omitOverdue = false, showWaiting = false }) => {
  const now = useNow();
  const status = effectiveStatus(schedule);

  if (WAITING.includes(status)) {
    if (!showWaiting) return null;
    const since = Number(schedule.submittedAt || schedule.createdAt || now);
    const minutes = Math.floor(Math.max(0, now - since) / 60000);
    return <div className={cn(base, 'border-line bg-surface-2 text-fg-2')}><Clock size={12} aria-hidden />Aguardando há {hm(minutes)}</div>;
  }

  if (!SCHEDULED.includes(status)) return null;
  const delay = getDelayState(schedule, now);
  if (delay.minutesToStart === null) return null;
  if (omitOverdue && delay.isOverdue) return null;

  const minutes = delay.minutesToStart;
  let tone = 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
  if (delay.isOverdue) tone = 'animate-pulse border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400';
  else if (minutes <= 0) tone = 'border-line bg-surface-2 text-fg-2';
  else if (minutes <= 15) tone = 'animate-pulse border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-400';
  else if (minutes <= 60) tone = 'border-yellow-500/30 bg-yellow-500/10 text-yellow-700 dark:text-yellow-400';

  const text = delay.isOverdue ? `Atrasado há ${hm(delay.overdueMinutes)}` : minutes <= 0 ? 'Horário vencido' : `Faltam ${hm(minutes)}`;
  return <div className={cn(base, tone)}>{delay.isOverdue || minutes <= 15 ? <AlertTriangle size={12} aria-hidden /> : <Clock size={12} aria-hidden />}{text}</div>;
};
