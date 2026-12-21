import React from 'react';
import { AlertCircle, Calendar, History } from 'lucide-react';
import { cn } from '../../../../lib/utils';
import type { QueueStage } from '../../utils/scheduleQueue';

interface ScheduleTabsProps {
  /** Visão do operador (abas Pendentes/Agendados/Histórico). Falso mostra "Em andamento/Histórico". */
  isPrivileged: boolean;
  adminTab: QueueStage;
  setAdminTab: (tab: QueueStage) => void;
  statusFilter: string;
  setStatusFilter: (filter: string) => void;
  /** Quantidade de itens de cada aba, já com a busca e os filtros aplicados. */
  counts?: Record<QueueStage, number> | null;
  /** Atrasados ligado: as abas ficam sem seleção. */
  overdueActive?: boolean;
}

const TABS: Array<{ id: QueueStage; label: string; icon: typeof Calendar; tone: string }> = [
  { id: 'pendentes', label: 'Pendentes', icon: AlertCircle, tone: 'text-yellow-500' },
  { id: 'agendados', label: 'Agendados', icon: Calendar, tone: 'text-blue-500' },
  { id: 'historico', label: 'Histórico', icon: History, tone: 'text-fg-3' },
];

const tabClass = 'flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-2xl px-4 py-3 text-2xs font-black uppercase tracking-widest transition-all duration-quick focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:flex-none sm:px-6';

export const ScheduleTabs: React.FC<ScheduleTabsProps> = ({ isPrivileged, adminTab, setAdminTab, statusFilter, setStatusFilter, counts, overdueActive }) => (
  <div role="tablist" aria-label="Fila de serviços" className={cn('no-scrollbar flex w-full overflow-x-auto rounded-2xl p-1 xl:w-auto', isPrivileged ? 'gap-2 sm:gap-3' : 'bg-surface-2')}>
    {isPrivileged ? TABS.map(tab => {
      const selected = !overdueActive && adminTab === tab.id;
      const Icon = tab.icon;
      return (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={selected}
          onClick={() => setAdminTab(tab.id)}
          className={cn(tabClass, selected ? 'border border-line bg-surface text-fg-1 shadow-sm' : 'text-fg-3 hover:text-fg-2')}
        >
          <Icon size={14} aria-hidden className={selected ? tab.tone : ''} /> {tab.label}
          {counts && <span className={cn('rounded-full px-2 py-0.5 text-2xs tabular-nums', selected ? 'bg-surface-2 text-fg-1' : 'bg-surface-2/70 text-fg-3')}>{counts[tab.id]}</span>}
        </button>
      );
    }) : [['active', 'Em andamento'], ['completed', 'Histórico']].map(([id, label]) => (
      <button
        key={id}
        type="button"
        role="tab"
        aria-selected={statusFilter === id}
        onClick={() => setStatusFilter(id)}
        className={cn(tabClass, 'rounded-xl px-6 py-2.5', statusFilter === id ? 'bg-surface text-fg-1 shadow-sm' : 'text-fg-2 hover:text-fg-1')}
      >{label}</button>
    ))}
  </div>
);
