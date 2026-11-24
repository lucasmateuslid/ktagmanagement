import React from 'react';
import { HelpCircle, Wifi, SignalMedium, WifiOff } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { TONE_TEXT, type StatusTone } from './trackerStatus';
import type { BandGroup } from '../utils/trackerList';

type Counts = Record<BandGroup, number> & { unknown: number };

const CARDS: Array<{ key: BandGroup; label: string; hint: string; Icon: typeof Wifi; tone: StatusTone }> = [
  { key: 'online', label: 'Online', hint: 'Comunicou nos últimos 5 minutos', Icon: Wifi, tone: 'success' },
  { key: 'up_to_24h', label: 'Até 24 h', hint: 'Última comunicação há até 24 horas', Icon: SignalMedium, tone: 'info' },
  { key: 'up_to_36h', label: 'Até 36 h', hint: 'Última comunicação há até 36 horas', Icon: SignalMedium, tone: 'warning' },
  { key: 'over_36h', label: 'Mais de 36 h ou nunca', hint: 'Sem comunicar há mais de 36 horas', Icon: WifiOff, tone: 'danger' },
];

/** Faixas de comunicação: cartões neutros que funcionam como filtro (clicar de novo limpa). Zero não é alerta. */
export function TrackerStatusSummary({ counts, selected, onSelect, loading }: { counts: Counts; selected: BandGroup | null; onSelect: (band: BandGroup | null) => void; loading?: boolean }) {
  return (
    <section aria-label="Faixas de comunicação" className="space-y-2">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {CARDS.map(({ key, label, hint, Icon, tone }) => {
          const active = selected === key;
          const count = counts[key];
          const shownTone: StatusTone = count === 0 ? 'neutral' : tone;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(active ? null : key)}
              className={cn(
                'flex min-h-28 flex-col justify-between rounded-card border bg-surface p-4 text-left shadow-sm transition-[border-color,background-color] duration-quick hover:border-line-strong',
                active ? 'border-accent bg-accent-soft' : 'border-line',
              )}
            >
              <span className="flex items-center gap-2 text-sm font-medium text-fg-1">
                <Icon size={16} aria-hidden className={TONE_TEXT[shownTone]} />
                {label}
              </span>
              <span>
                <span className="block font-display text-3xl font-semibold tabular-nums tracking-tight text-fg-1">{loading && count === 0 ? '–' : count}</span>
                <span className="mt-0.5 block text-caption text-fg-2">{hint}</span>
              </span>
            </button>
          );
        })}
      </div>
      {counts.unknown > 0 && (
        <p className="flex items-center gap-1.5 text-caption text-fg-2"><HelpCircle size={14} aria-hidden /> {counts.unknown} {counts.unknown === 1 ? 'equipamento sem informação de comunicação' : 'equipamentos sem informação de comunicação'}.</p>
      )}
    </section>
  );
}
