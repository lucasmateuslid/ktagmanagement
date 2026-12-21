import React from 'react';
import { ChevronRight } from 'lucide-react';
import { scheduleTime, zonedNow } from '@ktag/shared';
import type { Schedule } from '../../types';
import { cn } from '../../lib/utils';
import { availabilityForDay, eventsForDate, type CalendarData } from './dayModel';
import { dayOfMonth, formatBr, monthGrid, weekdayLong, WEEKDAY_SHORT } from './dates';
import { isCompleted, serviceKind } from './serviceStyle';

export const capacityChipClass = (available: number) =>
  available === 0 ? 'bg-red-500/10 text-red-600' : available <= 2 ? 'bg-yellow-500/10 text-warning' : 'bg-emerald-500/10 text-emerald-600';

export interface DaySummary { date: string; events: Schedule[]; capacity?: { total: number; occupied: number; available: number } }

/** Um cálculo do motor por dia, memoizado pelo conjunto de dados. */
export function useDaySummaries(data: CalendarData, dates: string[], withCapacity: boolean): Map<string, DaySummary> {
  return React.useMemo(() => new Map(dates.map(date => [date, {
    date,
    events: eventsForDate(data, date),
    capacity: withCapacity ? availabilityForDay(data, date).capacity : undefined,
  }])), [data, dates, withCapacity]);
}

const COUNT_STYLES: Array<{ label: string; match: (event: Schedule) => boolean; color: string }> = [
  { label: 'Concluído', match: event => isCompleted(event.status), color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200' },
  { label: 'Instalação', match: event => !isCompleted(event.status) && serviceKind(event.serviceType) === 'install', color: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300' },
  { label: 'Manutenção', match: event => !isCompleted(event.status) && serviceKind(event.serviceType) === 'maintenance', color: 'bg-orange-50 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300' },
  { label: 'Retirada', match: event => !isCompleted(event.status) && serviceKind(event.serviceType) === 'removal', color: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300' },
  { label: 'Vistoria', match: event => !isCompleted(event.status) && event.serviceType === 'Vistoria', color: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300' },
];

const plural = (count: number) => `${count} ${count === 1 ? 'serviço' : 'serviços'}`;

export const MonthView: React.FC<{ data: CalendarData; date: string; onOpenDay: (date: string) => void }> = ({ data, date, onOpenDay }) => {
  const grid = React.useMemo(() => monthGrid(date), [date]);
  const summaries = useDaySummaries(data, grid.days, true);
  const today = zonedNow(data.nowMs, data.context.config.timezone).date;

  return (
    <div className="min-w-0 bg-surface">
      <div className="space-y-2 p-3 xl:hidden">
        {grid.days.map(day => {
          const summary = summaries.get(day)!;
          const completed = summary.events.filter(event => isCompleted(event.status)).length;
          return (
            <button
              key={day} type="button" onClick={() => onOpenDay(day)}
              aria-label={`${formatBr(day)}: ${plural(summary.events.length)}. Abrir visão diária`}
              className={cn('flex min-h-14 w-full min-w-0 items-center gap-3 rounded-xl border p-3 text-left', day === today ? 'border-primary-500 bg-primary-500/5' : 'border-line')}
            >
              <span className="flex w-12 shrink-0 flex-col items-center rounded-lg bg-surface-2 py-1 text-fg-1">
                <strong className="text-base leading-none">{dayOfMonth(day)}</strong>
                <small className="mt-1 text-2xs font-bold uppercase">{weekdayLong(day).slice(0, 3)}</small>
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block text-xs">{plural(summary.events.length)}</strong>
                <small className="mt-1 block truncate text-2xs text-fg-2">{summary.events.length ? summary.events.map(event => `${scheduleTime(event)} ${event.vehiclePlate}${isCompleted(event.status) ? ' · Concluído' : ''}`).join(' · ') : 'Sem serviços'}</small>
              </span>
              {completed > 0 && <span className="shrink-0 rounded-lg bg-emerald-100 px-2 py-1 text-2xs font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200">{completed} concluído{completed === 1 ? '' : 's'}</span>}
              {summary.capacity && <span className={cn('shrink-0 rounded-lg px-2 py-1 text-2xs font-bold', capacityChipClass(summary.capacity.available))}>{summary.capacity.occupied}/{summary.capacity.total}</span>}
              <ChevronRight size={16} aria-hidden className="shrink-0 text-fg-3" />
            </button>
          );
        })}
      </div>

      <div className="hidden w-full min-w-0 overflow-x-auto custom-scrollbar xl:block">
        <div className="grid w-full grid-cols-7 border-l border-t border-line bg-surface-2">
          {WEEKDAY_SHORT.map(name => <div key={name} className="sticky top-0 z-20 border-b border-r border-line bg-surface-2 py-3 text-center text-2xs font-black uppercase tracking-widest text-fg-3">{name}</div>)}
          {Array.from({ length: grid.leading }, (_, index) => <div key={`blank-${index}`} className="min-h-40 border-b border-r border-line bg-surface-2" />)}
          {grid.days.map(day => {
            const summary = summaries.get(day)!;
            const isToday = day === today;
            return (
              <button
                key={day} type="button" onClick={() => onOpenDay(day)}
                aria-label={`${dayOfMonth(day)} de ${weekdayLong(day)}: ${plural(summary.events.length)}. Abrir visão diária`}
                className={cn('flex min-h-40 flex-col items-stretch justify-start border-b border-r border-line bg-surface p-2 text-left transition-colors hover:bg-surface-2', isToday && 'relative z-10 ring-2 ring-inset ring-primary-500')}
              >
                <span className="mb-2 flex items-start justify-between gap-1">
                  <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg text-xs font-black', isToday ? 'bg-primary-500 text-white shadow-lg' : 'bg-surface-2 text-fg-2')}>{dayOfMonth(day)}</span>
                  {summary.capacity && <span title={`${summary.capacity.occupied} utilizados de ${summary.capacity.total}`} className={cn('rounded-md px-1.5 py-0.5 text-2xs font-black', capacityChipClass(summary.capacity.available))}>{summary.capacity.occupied}/{summary.capacity.total}</span>}
                </span>
                <span className="mb-2 block text-sm font-black text-fg-1">{plural(summary.events.length)}</span>
                <span className="flex flex-col gap-1">
                  {COUNT_STYLES.map(item => ({ item, count: summary.events.filter(item.match).length })).filter(entry => entry.count > 0).map(({ item, count }) => (
                    <span key={item.label} className={cn('flex items-center justify-between gap-1 rounded-md px-1.5 py-1 text-2xs font-bold', item.color)}>
                      <span className="truncate">{item.label}</span><span className="shrink-0">{count}</span>
                    </span>
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
