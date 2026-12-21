import React from 'react';
import { Schedule } from '../../../types';
import { completionMissing } from '../utils/scheduleDomain';
import { fichaMissing } from '../utils/scheduleQueue';

/** Faixa de ficha do cartão: verde "Ficha completa" ou amarela com o que falta. Cancelada e frustrada não mostram. */
export const ScheduleCompletionNotice: React.FC<{ schedule: Schedule }> = ({ schedule }) => {
  if (['Cancelada', 'Frustrada'].includes(schedule.status)) return null;
  const missing = [...fichaMissing(schedule), ...completionMissing(schedule)];
  if (!missing.length) return <p className="rounded-xl bg-emerald-500/10 p-3 text-xs font-bold text-emerald-700 dark:text-emerald-300">Ficha completa</p>;
  return (
    <div role="status" className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-3 text-xs text-yellow-800 dark:text-yellow-200">
      <strong className="font-black">Ficha incompleta</strong>
      <p className="mt-1">Falta: {missing.join(', ')}.</p>
    </div>
  );
};
