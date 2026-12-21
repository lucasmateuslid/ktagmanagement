import React from 'react';
import { CalendarDays } from 'lucide-react';
import type { OperationalAvailabilityResult, OperationalWindow } from '@ktag/shared';
import { cn } from '../../lib/utils';
import { formatBr } from './dates';
import { barClass, PERIOD_ICON, windowTone, windowUsage, WINDOW_TONE_CARD } from './serviceStyle';

interface WindowCardsProps {
  date: string;
  availability: OperationalAvailabilityResult;
  windows: OperationalWindow[];
}

/** "Janelas de vagas": um cartão por janela que aceita agendamento, com ocupação e números. */
export const WindowCards: React.FC<WindowCardsProps> = ({ date, availability, windows }) => {
  const cards = windows.flatMap(definition => { const capacity = availability.windows.find(item => item.code === definition.code); return capacity ? [{ definition, capacity }] : []; });
  return (
    <section aria-label="Janelas de vagas" className="border-b border-line bg-surface-2 p-4">
      <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-2xs font-black uppercase tracking-widest text-fg-1"><CalendarDays size={16} aria-hidden className="text-primary-500" /> Janelas de vagas</h3>
          <p className="mt-1 max-w-3xl text-2xs font-medium leading-relaxed text-fg-2">Vagas ocupadas consideram serviços que reservam capacidade nas janelas configuradas. O calendário também mostra não realizados e horários fora dessas janelas.</p>
        </div>
        <span className="text-2xs font-black uppercase tracking-wider text-fg-3">{formatBr(date)}</span>
      </div>
      <div className={cn('grid grid-cols-2 gap-2 sm:grid-cols-3', cards.length > 8 ? 'xl:grid-cols-5' : 'xl:grid-cols-8')}>
        {cards.map(({ definition, capacity }) => {
          const usage = windowUsage(capacity.total, capacity.occupied);
          const tone = windowTone(capacity.total, capacity.occupied, capacity.available);
          const period = PERIOD_ICON[definition.period] || PERIOD_ICON.INTERVAL;
          const PeriodIcon = period.icon;
          return (
            <article key={definition.code} className={cn('rounded-2xl border p-3', WINDOW_TONE_CARD[tone])}>
              <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                <div className="flex min-w-0 items-center gap-2">
                  <PeriodIcon size={15} aria-hidden className={cn('shrink-0', period.className)} />
                  <div className="min-w-0">
                    <strong className="block truncate text-sm font-black text-fg-1">{definition.code}</strong>
                    <span className="block whitespace-nowrap text-2xs font-bold text-fg-3">{definition.startTime}–{definition.endTime}</span>
                  </div>
                </div>
                <span className={cn('shrink-0 rounded-lg px-1.5 py-1 text-2xs font-black uppercase', capacity.available ? 'bg-emerald-500/10 text-emerald-600' : 'bg-red-500/10 text-red-600')}>
                  {capacity.available ? `${capacity.available} livres` : 'Lotado'}
                </span>
              </div>
              <div role="progressbar" aria-label={`Ocupação da janela ${definition.code}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={usage} className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
                <div className={cn('h-full rounded-full', barClass(usage))} style={{ width: `${usage}%` }} />
              </div>
              <div className="mt-2 flex justify-between gap-2 text-center">
                <div><b className="block text-xs text-fg-1">{capacity.total}</b><span className="text-2xs font-black uppercase text-fg-3">Total</span></div>
                <div><b className="block text-xs text-blue-600">{capacity.occupied}</b><span className="text-2xs font-black uppercase text-fg-3">Ocupadas</span></div>
                <div><b className="block text-xs text-emerald-600">{capacity.available}</b><span className="text-2xs font-black uppercase text-fg-3">Livres</span></div>
              </div>
              {capacity.conditional > 0 && <p className="mt-2 rounded-lg bg-violet-500/10 px-2 py-1 text-center text-2xs font-black uppercase text-violet-600">+ {capacity.conditional} condicionais</p>}
            </article>
          );
        })}
      </div>
      {!cards.length && <p className="rounded-xl border border-dashed border-line-strong p-4 text-center text-xs font-bold text-fg-3">Nenhuma janela de vagas está habilitada para este dia.</p>}
    </section>
  );
};
