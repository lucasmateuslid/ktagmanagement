import React, { useId, useState } from 'react';
import { BarChart3, ChevronDown } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { AnalyticsCharts, type AnalyticsData } from './AnalyticsCharts';

/**
 * "Análises": todos os gráficos da visão geral, recolhidos de início. É um botão com `aria-expanded`;
 * os gráficos só são montados (e calculados) enquanto a seção está aberta.
 */
export function AnalyticsSection({ data }: { data: AnalyticsData }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <section aria-label="Análises" className="space-y-4">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(value => !value)}
        className="m-card flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-quick hover:border-line-strong"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-2 text-fg-3"><BarChart3 size={18} aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-black uppercase text-fg-1">Análises</span>
          <span className="block text-caption text-fg-2">Veículos e equipamentos, serviços e métricas</span>
        </span>
        <span className="shrink-0 text-label-xs font-black uppercase text-fg-2">{open ? 'Recolher' : 'Mostrar'}</span>
        <ChevronDown size={18} aria-hidden className={cn('shrink-0 text-fg-3 transition-transform duration-quick', open && 'rotate-180')} />
      </button>
      <div id={panelId} hidden={!open}>
        {open && <AnalyticsCharts {...data} />}
      </div>
    </section>
  );
}
