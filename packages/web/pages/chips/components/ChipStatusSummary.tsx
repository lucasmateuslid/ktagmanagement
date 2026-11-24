import React from 'react';
import { Boxes, Link2, Link2Off } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type { ChipFilters } from '../utils/chipList';

type Counts = { linked: number; unlinked: number; total: number };
const CARDS: Array<{ key: 'linked' | 'unlinked' | 'total'; association: ChipFilters['association']; label: string; hint: string; Icon: typeof Link2 }> = [
  { key: 'linked', association: 'linked', label: 'Chips associados', hint: 'Em um equipamento', Icon: Link2 },
  { key: 'unlinked', association: 'unlinked', label: 'Chips não associados', hint: 'Livres para associar', Icon: Link2Off },
  { key: 'total', association: 'all', label: 'Total de chips', hint: 'Todos os chips da empresa', Icon: Boxes },
];

/** Cartões neutros que filtram por associação (clicar de novo no ativo volta para o total). */
export function ChipStatusSummary({ counts, association, loading, onSelect }: { counts: Counts; association: ChipFilters['association']; loading?: boolean; onSelect: (association: ChipFilters['association']) => void }) {
  return (
    <section aria-label="Resumo dos chips" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {CARDS.map(({ key, association: target, label, hint, Icon }) => {
        const active = target !== 'all' && association === target;
        const count = counts[key];
        return (
          <button key={key} type="button" aria-pressed={active} onClick={() => onSelect(active ? 'all' : target)}
            className={cn('flex min-h-28 flex-col justify-between rounded-card border bg-surface p-4 text-left shadow-sm transition-[border-color,background-color] duration-quick hover:border-line-strong', active ? 'border-accent bg-accent-soft' : 'border-line')}>
            <span className="flex items-center gap-2 text-sm font-medium text-fg-1"><Icon size={16} aria-hidden className="text-fg-3" />{label}</span>
            <span>
              <span className={cn('block font-display text-3xl font-semibold tabular-nums tracking-tight', count === 0 && !loading ? 'text-fg-3' : 'text-fg-1')}>{loading && count === 0 ? '–' : count}</span>
              <span className="mt-0.5 block text-caption text-fg-2">{hint}</span>
            </span>
          </button>
        );
      })}
    </section>
  );
}
