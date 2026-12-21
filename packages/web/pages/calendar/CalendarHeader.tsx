import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, IconButton } from '../../components/ui';
import { cn } from '../../lib/utils';
import { LEGEND_ITEMS } from './serviceStyle';
import type { RangeMode } from './dates';
import type { CalendarTab } from './scope';

export const TAB_LABEL: Record<CalendarTab, string> = {
  home: 'Domicílio',
  fixed: 'Ponto Fixo',
  managed: 'Técnicos da gestora',
  availability: 'Consultar disponibilidade',
};
const TAB_ORDER: CalendarTab[] = ['home', 'fixed', 'managed', 'availability'];

export const RANGE_LABEL: Record<RangeMode, string> = { month: 'Mês', week: 'Semana', day: 'Dia', team: 'Equipe' };

export const tabPanelId = 'calendar-panel';

interface CalendarHeaderProps {
  embedded: boolean;
  title: string;
  tab: CalendarTab;
  onTab: (tab: CalendarTab) => void;
  ranges: RangeMode[];
  range: RangeMode;
  onRange: (range: RangeMode) => void;
  rangeTitle: string;
  onShift: (direction: -1 | 1) => void;
  onToday: () => void;
  showLegend: boolean;
  children?: React.ReactNode;
}

/** Cabeçalho da agenda: título, abas em pílula, legenda de serviços, alcance (mês/semana/dia) e navegador de data. */
export const CalendarHeader: React.FC<CalendarHeaderProps> = ({ embedded, title, tab, onTab, ranges, range, onRange, rangeTitle, onShift, onToday, showLegend, children }) => {
  const Heading = embedded ? 'h2' : 'h1';
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="min-w-0 max-w-full">
        <Heading className={cn('font-display font-black uppercase tracking-tight text-fg-1', embedded ? 'text-xl' : 'text-3xl')}>{title}</Heading>
        <div role="tablist" aria-label="Visões da agenda" className="no-scrollbar mt-3 flex max-w-full overflow-x-auto rounded-xl border border-line bg-surface-2 p-1 sm:w-fit">
          {TAB_ORDER.map(item => {
            const active = tab === item;
            return (
              <button
                key={item} type="button" role="tab" id={`calendar-tab-${item}`} aria-selected={active} aria-controls={tabPanelId} tabIndex={active ? 0 : -1}
                onClick={() => onTab(item)}
                onKeyDown={event => {
                  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
                  const next = TAB_ORDER[(TAB_ORDER.indexOf(item) + (event.key === 'ArrowRight' ? 1 : TAB_ORDER.length - 1)) % TAB_ORDER.length];
                  onTab(next);
                  requestAnimationFrame(() => document.getElementById(`calendar-tab-${next}`)?.focus());
                }}
                className={cn('h-10 shrink-0 whitespace-nowrap rounded-md px-3 text-2xs font-black uppercase tracking-widest transition-colors sm:px-4', active ? 'bg-surface text-fg-1 shadow ring-1 ring-primary-500/30' : 'text-fg-3 hover:text-fg-1')}
              >
                {TAB_LABEL[item]}
              </button>
            );
          })}
        </div>
        {children}
      </div>

      {tab !== 'availability' && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
          {showLegend && (
            <ul aria-label="Legenda dos serviços" className="flex flex-wrap gap-3 lg:shrink-0">
              {LEGEND_ITEMS.map(({ label, icon: Icon, box, iconClass, textClass }) => (
                <li key={label} className={cn('flex items-center gap-2 rounded-lg border px-3 py-1.5', box)}>
                  <Icon size={12} aria-hidden className={iconClass} />
                  <span className={cn('text-2xs font-black uppercase', textClass)}>{label}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="ml-auto flex w-full min-w-0 flex-col items-stretch gap-3 sm:w-auto sm:flex-row">
            {ranges.length > 1 && (
              <div role="radiogroup" aria-label="Alcance da agenda" className="no-scrollbar flex gap-1 overflow-x-auto rounded-2xl border border-line bg-surface-2 p-1.5">
                {ranges.map(mode => (
                  <button
                    key={mode} type="button" role="radio" aria-checked={range === mode} onClick={() => onRange(mode)}
                    className={cn('h-10 flex-1 shrink-0 rounded-xl px-4 text-2xs font-black uppercase tracking-widest transition-all sm:flex-none sm:px-5', range === mode ? 'bg-surface text-fg-1 shadow-md' : 'text-fg-3 hover:text-fg-1')}
                  >
                    {RANGE_LABEL[mode]}
                  </button>
                ))}
              </div>
            )}
            <div className="flex min-w-0 flex-1 items-center justify-between gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-sm sm:min-w-80 sm:flex-none">
              <IconButton aria-label="Período anterior" icon={<ChevronLeft size={20} aria-hidden />} onClick={() => onShift(-1)} />
              <span className="min-w-0 flex-1 px-1 text-center text-xs font-black uppercase leading-tight tracking-tight text-fg-1 sm:text-sm" aria-live="polite">{rangeTitle}</span>
              <IconButton aria-label="Próximo período" icon={<ChevronRight size={20} aria-hidden />} onClick={() => onShift(1)} />
              <Button variant="outline" size="sm" onClick={onToday} className="hidden sm:inline-flex">Hoje</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
