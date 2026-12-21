import React from 'react';
import { scheduleTime, zonedNow } from '@ktag/shared';
import type { Schedule, Technician } from '../../types';
import { cn } from '../../lib/utils';
import { dayOfMonth, weekDates, WEEKDAY_SHORT } from './dates';
import { eventsForDate, scopedTechnicians, UNASSIGNED_ID, type CalendarData } from './dayModel';
import { getServiceStyle } from './serviceStyle';

/** EQUIPE: semana inteira, uma linha por técnico e um dia por coluna. */
export const TeamView: React.FC<{ data: CalendarData; date: string; onSelect: (schedule: Schedule) => void; onOpenDay: (date: string) => void }> = ({ data, date, onSelect, onOpenDay }) => {
  const days = React.useMemo(() => weekDates(date), [date]);
  const today = zonedNow(data.nowMs, data.context.config.timezone).date;
  const byDay = React.useMemo(() => new Map(days.map(day => [day, eventsForDate(data, day)])), [data, days]);
  const rows: Technician[] = scopedTechnicians(data).filter(item => item.active).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const idOf = (event: Schedule) => event.technicianId || event.fixedPointId || UNASSIGNED_ID;
  const hasUnassigned = days.some(day => (byDay.get(day) || []).some(event => idOf(event) === UNASSIGNED_ID));

  const cell = (events: Schedule[]) => (
    <div className="space-y-1">
      {events.map(event => {
        const style = getServiceStyle(event.serviceType, event.status);
        return (
          <button key={event.id} type="button" onClick={() => onSelect(event)} aria-label={`${scheduleTime(event)} ${event.vehiclePlate}, ${event.serviceType}`} className={cn('flex min-h-10 w-full flex-col rounded-md border px-2 py-1 text-left', style.bg, style.border)}>
            <span className={cn('font-mono text-2xs font-bold', style.subtext)}>{scheduleTime(event)}</span>
            <span className={cn('text-2xs font-black', style.text)}>{event.vehiclePlate}</span>
          </button>
        );
      })}
    </div>
  );

  if (!rows.length && !hasUnassigned) return <p className="px-4 py-8 text-center text-sm text-fg-2">Nenhum técnico ativo neste escopo.</p>;

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- região rolável precisa de foco para uso só com teclado
    <div className="overflow-x-auto custom-scrollbar" role="region" aria-label="Agenda semanal por técnico; deslize para ver todos os dias" tabIndex={0}>
      <table className="w-full min-w-[56rem] border-collapse text-sm">
        <thead>
          <tr className="bg-surface-2 text-left">
            <th scope="col" className="sticky left-0 z-sticky w-44 bg-surface-2 px-4 py-3 text-2xs font-black uppercase tracking-widest text-fg-3">Técnico</th>
            {days.map((day, index) => (
              <th key={day} scope="col" className={cn('px-2 py-1 text-2xs font-black uppercase tracking-widest', day === today ? 'text-primary-600 dark:text-primary-400' : 'text-fg-3')}>
                <button type="button" onClick={() => onOpenDay(day)} className="min-h-10 rounded-md px-1 text-left uppercase">{WEEKDAY_SHORT[index]} {dayOfMonth(day)}</button>
              </th>
            ))}
            <th scope="col" className="px-3 py-3 text-right text-2xs font-black uppercase tracking-widest text-fg-3">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(technician => {
            const lists = days.map(day => (byDay.get(day) || []).filter(event => idOf(event) === technician.id));
            return (
              <tr key={technician.id} className="align-top">
                <th scope="row" className="sticky left-0 z-sticky bg-surface px-4 py-3 text-left text-xs font-black text-fg-1">
                  <span className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-fg-3" style={{ backgroundColor: technician.color }} />{technician.name}</span>
                </th>
                {lists.map((events, index) => <td key={days[index]} className={cn('min-w-28 px-2 py-2', days[index] === today && 'bg-primary-500/5')}>{cell(events)}</td>)}
                <td className="px-3 py-3 text-right text-xs font-black tabular-nums text-fg-2">{lists.reduce((sum, events) => sum + events.length, 0)}</td>
              </tr>
            );
          })}
          {hasUnassigned && (
            <tr className="align-top">
              <th scope="row" className="sticky left-0 z-sticky bg-surface px-4 py-3 text-left text-xs font-black text-fg-2">Aguardando técnico</th>
              {days.map(day => <td key={day} className="min-w-28 px-2 py-2">{cell((byDay.get(day) || []).filter(event => idOf(event) === UNASSIGNED_ID))}</td>)}
              <td />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};
