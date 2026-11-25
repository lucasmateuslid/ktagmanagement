import React from 'react';
import { ChevronRight } from 'lucide-react';
import { zonedNow } from '@ktag/shared';
import type { Technician, Schedule } from '../../types';
import { cn } from '../../lib/utils';
import { EventCard } from './EventCard';
import { dayOfMonth, weekDates, weekdayLong, WEEKDAY_SHORT } from './dates';
import type { CalendarData } from './dayModel';
import { useDaySummaries } from './MonthView';

const plural = (count: number) => `${count} ${count === 1 ? 'serviço' : 'serviços'}`;

interface WeekViewProps {
  data: CalendarData;
  date: string;
  technicians: Technician[];
  onSelect: (schedule: Schedule) => void;
  onOpenDay: (date: string) => void;
}

export const WeekView: React.FC<WeekViewProps> = ({ data, date, technicians, onSelect, onOpenDay }) => {
  const days = React.useMemo(() => weekDates(date), [date]);
  const summaries = useDaySummaries(data, days, true);
  const today = zonedNow(data.nowMs, data.context.config.timezone).date;
  const periodsTitle = (day: string) => {
    const capacity = summaries.get(day)?.capacity;
    return capacity ? `${capacity.occupied} utilizados de ${capacity.total}` : undefined;
  };

  return (
    <div className="min-w-0">
      <div className="space-y-3 p-3 xl:hidden">
        {days.map(day => {
          const { events } = summaries.get(day)!;
          return (
            <section key={day} aria-label={`${weekdayLong(day)}, ${dayOfMonth(day)}`} className="overflow-hidden rounded-2xl border border-line">
              <button type="button" onClick={() => onOpenDay(day)} className="flex min-h-12 w-full items-center justify-between bg-surface-2 p-4 text-left">
                <span>
                  <b className="block text-sm first-letter:uppercase">{weekdayLong(day)}, {dayOfMonth(day)}</b>
                  <small className="text-2xs font-black uppercase tracking-widest text-fg-3">{plural(events.length)}</small>
                </span>
                <ChevronRight size={17} aria-hidden />
              </button>
              <div className="space-y-2 p-3">
                {events.map(event => <EventCard key={event.id} ev={event} mode="week" technicians={technicians} onSelect={onSelect} />)}
                {!events.length && <p className="py-3 text-center text-2xs font-bold text-fg-3">Sem serviços</p>}
              </div>
            </section>
          );
        })}
      </div>

      <div className="hidden w-full min-w-0 grid-cols-7 xl:grid">
        {days.map((day, index) => {
          const summary = summaries.get(day)!;
          const isToday = day === today;
          return (
            <div key={day} className="flex min-h-96 flex-col border-r border-line last:border-r-0">
              <button
                type="button" onClick={() => onOpenDay(day)}
                aria-label={`${weekdayLong(day)}, ${dayOfMonth(day)}: ${plural(summary.events.length)}. Abrir visão diária`}
                className={cn('sticky top-0 z-10 border-b border-line p-4 text-center transition-colors hover:bg-surface-2', isToday ? 'bg-primary-500/5' : 'bg-surface')}
              >
                <span className={cn('block text-2xs font-black uppercase tracking-widest', isToday ? 'text-primary-600 dark:text-primary-400' : 'text-fg-3')}>{WEEKDAY_SHORT[index]}</span>
                <span className={cn('mx-auto mt-2 flex h-10 w-10 items-center justify-center rounded-2xl text-lg', isToday ? 'bg-primary-500 font-black text-white shadow-lg' : 'bg-surface-2 font-bold text-fg-1')}>{dayOfMonth(day)}</span>
                <span className="mt-2 block text-xs font-black text-fg-1">{plural(summary.events.length)}</span>
                {summary.capacity && <span title={periodsTitle(day)} className="mt-2 inline-block rounded-lg bg-surface-2 px-2 py-1 text-2xs font-black text-fg-2">{summary.capacity.occupied}/{summary.capacity.total}</span>}
              </button>
              <div className="flex-1 bg-surface-2 p-2">
                {summary.events.map(event => <EventCard key={event.id} ev={event} mode="week" technicians={technicians} onSelect={onSelect} />)}
                {!summary.events.length && <p className="py-4 text-center text-xs font-medium text-fg-3">Sem serviços</p>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
