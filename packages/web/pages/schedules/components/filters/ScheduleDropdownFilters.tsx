import React, { useState } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { Technician } from '../../../../types';
import { cn } from '../../../../lib/utils';
import { ALL_STATUSES } from '../../utils/scheduleDomain';
import { activeFilterCount, type QueueFilters, type ShiftFilter } from '../../utils/scheduleQueue';
import { filterSelectClass } from '../fieldStyles';

interface ScheduleDropdownFiltersProps {
  technicians: Technician[];
  filters: QueueFilters;
  setFilter: <K extends keyof QueueFilters>(key: K, value: QueueFilters[K]) => void;
}

const toggleClass = (active: boolean, tone: string) => cn(
  'min-h-11 w-full min-w-0 truncate rounded-xl border px-3 text-2xs font-black uppercase tracking-widest shadow-sm outline-none transition-colors duration-quick focus-visible:ring-2 focus-visible:ring-primary-500 md:rounded-2xl md:px-5',
  active ? tone : 'border-line bg-surface text-fg-2',
);

export const ScheduleDropdownFilters: React.FC<ScheduleDropdownFiltersProps> = ({ technicians, filters, setFilter }) => {
  // No celular os filtros ficam atrás de um botão com a contagem dos que estão ativos.
  const [open, setOpen] = useState(false);
  const activeCount = activeFilterCount(filters);
  const services = ['Instalação', 'Manutenção', 'Retirada', 'Vistoria'];
  const devices = ['Tag', 'Rastreador', 'Rastreador + Tag', 'Não precisa'];

  return (
    <div className="flex w-full flex-col gap-3">
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        aria-controls="schedule-filters-panel"
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 text-2xs font-black uppercase tracking-widest text-fg-2 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 md:hidden"
      >
        <span className="flex items-center gap-2"><SlidersHorizontal size={15} aria-hidden /> Filtros{activeCount > 0 && <span className="rounded-full bg-accent px-2 py-0.5 text-2xs tabular-nums text-fg-on-accent">{activeCount}</span>}</span>
        <ChevronDown size={16} aria-hidden className={cn('transition-transform', open && 'rotate-180')} />
      </button>
      <div id="schedule-filters-panel" className={cn(open ? 'grid' : 'hidden', 'w-full grid-cols-2 items-center gap-2 md:grid md:gap-3 lg:grid-cols-4')}>
        <select aria-label="Filtrar por técnico" value={filters.tech} onChange={event => setFilter('tech', event.target.value)} className={filterSelectClass}>
          <option value="all">Todos Técnicos</option>
          <option value="none">Sem Técnico</option>
          {technicians
            .filter(t => filters.device === 'all' || !t.services || t.services.length === 0 || t.services.includes(filters.device as never))
            .map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select aria-label="Filtrar por serviço" value={filters.service} onChange={event => setFilter('service', event.target.value)} className={filterSelectClass}>
          <option value="all">Todos Serviços</option>
          {services.map(type => <option key={type}>{type}</option>)}
        </select>
        <select aria-label="Filtrar por dispositivo" value={filters.device} onChange={event => setFilter('device', event.target.value)} className={filterSelectClass}>
          <option value="all">Todos Dispositivos</option>
          {devices.map(type => <option key={type}>{type}</option>)}
        </select>
        <select aria-label="Filtrar por status" value={filters.status} onChange={event => setFilter('status', event.target.value)} className={filterSelectClass}>
          <option value="all">Todos Status</option>
          {ALL_STATUSES.map(status => <option key={status}>{status}</option>)}
        </select>
        <select aria-label="Filtrar por turno" value={filters.shift} onChange={event => setFilter('shift', event.target.value as ShiftFilter)} className={filterSelectClass}>
          <option value="all">Todos Turnos</option>
          <option>Manhã</option>
          <option>Tarde</option>
          <option>Noite</option>
        </select>
        <button type="button" aria-pressed={filters.unclaimed} onClick={() => setFilter('unclaimed', !filters.unclaimed)} className={toggleClass(filters.unclaimed, 'border-red-500 bg-red-500/10 text-red-600 dark:text-red-400')}>Sem responsável</button>
        <button type="button" aria-pressed={filters.activeClient} onClick={() => setFilter('activeClient', !filters.activeClient)} className={toggleClass(filters.activeClient, 'border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400')}>Somente cliente ativo</button>
        <button type="button" aria-pressed={filters.onlyMine} onClick={() => setFilter('onlyMine', !filters.onlyMine)} className={toggleClass(filters.onlyMine, 'border-primary-500 bg-primary-500/10 text-primary-700 dark:text-primary-400')}>Somente minhas OS&apos;s</button>
      </div>
    </div>
  );
};
