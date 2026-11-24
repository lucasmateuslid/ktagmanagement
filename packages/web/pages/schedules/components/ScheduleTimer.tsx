import React from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import { Schedule } from '../../../types';
import { useNow } from '../../../hooks/useNow';
import { formatDuration } from '../../../utils/scheduleDates';
import { getDelayState, isFinalStatus, PENDING_STATUSES } from '../utils/scheduleDomain';

/**
 * Temporizador do cartão: "Aguardando há …" nas solicitações, "Faltam …" antes do horário e
 * "Atrasado há …" depois dele. Estado vai em texto e ícone, não só em cor.
 */
export const ScheduleTimer: React.FC<{ schedule: Schedule }> = ({ schedule }) => {
  const now = useNow();
  if (isFinalStatus(schedule.status)) return null;

  const delay = getDelayState(schedule, now);
  if (delay.isOverdue) {
    return <span className="inline-flex items-center gap-1.5 text-caption font-medium text-danger tabular-nums"><AlertTriangle size={14} aria-hidden />Atrasado há {formatDuration(delay.overdueMinutes)}</span>;
  }
  if (delay.minutesToStart !== null && delay.minutesToStart >= 0 && !(PENDING_STATUSES as string[]).includes(schedule.status)) {
    const soon = delay.minutesToStart <= 60;
    return <span className={`inline-flex items-center gap-1.5 text-caption tabular-nums ${soon ? 'font-medium text-warning' : 'text-fg-2'}`}><Clock size={14} aria-hidden />{delay.minutesToStart === 0 ? 'Começa agora' : `Faltam ${formatDuration(delay.minutesToStart)}`}</span>;
  }
  if ((PENDING_STATUSES as string[]).includes(schedule.status) && schedule.createdAt) {
    return <span className="inline-flex items-center gap-1.5 text-caption text-fg-2 tabular-nums"><Clock size={14} aria-hidden />Aguardando há {formatDuration((now - schedule.createdAt) / 60000)}</span>;
  }
  return null;
};
