import React, { useMemo, useState } from 'react';
import { GripVertical } from 'lucide-react';
import { Schedule, Technician } from '../../../types';
import { cn } from '../../../lib/utils';
import { getDelayState } from '../utils/scheduleDomain';
import { getDisplayDate, getDisplayTime } from '../utils/scheduleTimeUtils';
import {
  KANBAN_LANES, canMoveKanban, emptyKanbanFilters, filterKanban, kanbanConsultants, laneForSchedule,
  type KanbanFilters, type KanbanLaneId, type KanbanPeriod,
} from '../utils/scheduleKanban';
import { toLocalISODate } from '../../../utils/scheduleDates';
import { ScheduleStatusBadge } from './ScheduleStatusBadge';
import { nativeFieldClass } from './fieldStyles';

interface ScheduleKanbanProps {
  schedules: Schedule[];
  technicians: Technician[];
  onOpen: (schedule: Schedule) => void;
  onMove: (schedule: Schedule, target: KanbanLaneId) => void;
  movingId?: string;
  now: number;
}

const Field: React.FC<{ label: string; className?: string; children: React.ReactNode }> = ({ label, className, children }) => (
  <label className={cn('flex flex-col gap-1 text-2xs font-black uppercase tracking-widest text-fg-2', className)}>{label}{children}</label>
);

/** Quadro por etapa (5 raias). Mover: arrastar o cartão ou escolher "Mover para" (teclado e toque). */
export const ScheduleKanban: React.FC<ScheduleKanbanProps> = ({ schedules, technicians, onOpen, onMove, movingId, now }) => {
  const [filters, setFilters] = useState<KanbanFilters>(() => emptyKanbanFilters(toLocalISODate(new Date())));
  const [draggedId, setDraggedId] = useState('');
  const [dropLane, setDropLane] = useState<KanbanLaneId | null>(null);
  const set = <K extends keyof KanbanFilters>(key: K, value: KanbanFilters[K]) => setFilters(previous => ({ ...previous, [key]: value }));

  const consultants = useMemo(() => kanbanConsultants(schedules), [schedules]);
  const services = useMemo(() => [...new Set(schedules.map(item => item.serviceType).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [schedules]);
  const installations = useMemo(() => [...new Set(schedules.map(item => item.deviceType).filter(Boolean))].sort() as string[], [schedules]);
  const filtered = useMemo(() => filterKanban(schedules, filters), [schedules, filters]);
  const dragged = schedules.find(item => item.id === draggedId);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-black uppercase tracking-tight text-fg-1">Quadro de serviços</h3>
            <p className="text-xs text-fg-2">{filtered.length} solicitações · arraste ou use “Mover para” em cada card.</p>
          </div>
          <button type="button" onClick={() => setFilters(emptyKanbanFilters(filters.referenceDate))} className="min-h-10 rounded-md px-2 text-2xs font-black uppercase tracking-widest text-primary-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-primary-400">Limpar filtros</button>
        </div>
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-4 2xl:grid-cols-7">
          <Field label="Período">
            <select value={filters.period} onChange={event => set('period', event.target.value as KanbanPeriod)} className={nativeFieldClass}>
              <option value="all">Todo o período</option><option value="day">Dia</option><option value="week">Semana</option><option value="month">Mês</option>
            </select>
          </Field>
          <Field label="Data">
            <input type="date" value={filters.referenceDate} onChange={event => { if (event.target.value) set('referenceDate', event.target.value); }} disabled={filters.period === 'all'} className={nativeFieldClass} />
          </Field>
          <Field label="Técnico">
            <select value={filters.technicianId} onChange={event => set('technicianId', event.target.value)} className={nativeFieldClass}>
              <option value="">Todos</option>{technicians.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </Field>
          <Field label="Consultor">
            <select value={filters.consultantKey} onChange={event => set('consultantKey', event.target.value)} className={nativeFieldClass}>
              <option value="">Todos</option>{consultants.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </Field>
          <Field label="Tipo de serviço">
            <select value={filters.serviceType} onChange={event => set('serviceType', event.target.value)} className={nativeFieldClass}>
              <option value="">Todos</option>{services.map(type => <option key={type}>{type}</option>)}
            </select>
          </Field>
          <Field label="Tipo de instalação">
            <select value={filters.installationType} onChange={event => set('installationType', event.target.value)} className={nativeFieldClass}>
              <option value="">Todos</option>{installations.map(type => <option key={type}>{type}</option>)}
            </select>
          </Field>
          <Field label="Buscar" className="col-span-2 xl:col-span-1">
            <input value={filters.search} onChange={event => set('search', event.target.value)} placeholder="Placa, cliente, OS..." className={nativeFieldClass} />
          </Field>
        </div>
      </div>

      <div
        role="region"
        aria-label="Quadro de solicitações"
        className="no-scrollbar -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 lg:mx-0 lg:grid lg:snap-none lg:grid-cols-3 lg:gap-4 lg:overflow-visible lg:px-0 lg:pb-0 2xl:grid-cols-5"
      >
        {KANBAN_LANES.map(lane => {
          const items = filtered.filter(item => laneForSchedule(item) === lane.id);
          const canDrop = !!dragged && canMoveKanban(dragged, lane.id);
          return (
            <section
              key={lane.id}
              aria-label={`${lane.title}: ${items.length}`}
              onDragOver={event => { if (canDrop) { event.preventDefault(); setDropLane(lane.id); } }}
              onDragLeave={() => setDropLane(null)}
              onDrop={event => { event.preventDefault(); if (dragged && canDrop) onMove(dragged, lane.id); setDraggedId(''); setDropLane(null); }}
              className={cn(
                'w-[85vw] max-w-[360px] min-w-0 shrink-0 snap-start rounded-2xl border border-t-4 border-line bg-surface-2 p-3 transition-colors duration-quick lg:w-auto lg:max-w-none lg:shrink',
                lane.tone,
                dragged && canDrop && 'ring-1 ring-emerald-400',
                dropLane === lane.id && 'bg-primary-500/10 ring-2 ring-primary-500',
              )}
            >
              <header className="mb-3 flex items-center justify-between gap-2 px-1">
                <h3 className="font-display text-sm font-black uppercase tracking-tight text-fg-1">{lane.title}</h3>
                <span className="rounded-full bg-surface px-2.5 py-1 text-xs font-bold tabular-nums text-fg-2">{items.length}</span>
              </header>
              <div className="max-h-[70vh] space-y-2 overflow-y-auto pr-0.5">
                {items.map((item, index) => {
                  const overdue = getDelayState(item, now).isOverdue;
                  const technician = technicians.find(tech => tech.id === item.technicianId);
                  const moves = KANBAN_LANES.filter(target => canMoveKanban(item, target.id));
                  const time = getDisplayTime(item);
                  return (
                    <article
                      key={item.id}
                      draggable={!movingId}
                      onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', item.id); setDraggedId(item.id); }}
                      onDragEnd={() => { setDraggedId(''); setDropLane(null); }}
                      className={cn('rounded-xl border bg-surface p-3 shadow-sm transition-colors duration-quick', overdue ? 'border-red-500/50' : 'border-line', movingId === item.id ? 'opacity-50' : 'hover:border-primary-400 hover:shadow-md')}
                    >
                      <button type="button" onClick={() => onOpen(item)} className="min-h-10 w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500">
                        <span className="flex items-start justify-between gap-2">
                          <strong className="font-display text-base font-black uppercase tracking-tight text-fg-1">{item.vehiclePlate}</strong>
                          <span className="flex items-center gap-1 text-xs font-bold text-fg-3"><GripVertical size={14} aria-hidden />#{index + 1}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-fg-2" title={item.vehicleModel}>{item.vehicleModel}</span>
                        <span className="mt-3 block text-sm font-semibold text-fg-1">{item.serviceType}</span>
                        <span className="mt-1 block truncate text-xs text-fg-2">{item.clientName || item.requesterName}</span>
                        <span className="mt-3 flex flex-wrap gap-1.5">
                          <ScheduleStatusBadge status={item.status} className="px-2 py-1" />
                          {overdue && <span className="rounded-full bg-red-500/10 px-2 py-1 text-2xs font-black uppercase tracking-widest text-red-700 dark:text-red-400">Atrasado</span>}
                        </span>
                        <span className="mt-3 block border-t border-line pt-2 text-xs text-fg-2">
                          <span>{getDisplayDate(item)}{time ? ` · ${time}` : ''}</span>
                          <span className="mt-1 block truncate">{technician?.name || 'Técnico a definir'}</span>
                        </span>
                      </button>
                      {moves.length > 0 && (
                        <label className="mt-3 block border-t border-line pt-2 text-2xs font-black uppercase tracking-widest text-fg-2">
                          Mover para
                          <select
                            disabled={!!movingId}
                            aria-label={`Mover ${item.vehiclePlate} para`}
                            value=""
                            onChange={event => { if (event.target.value) onMove(item, event.target.value as KanbanLaneId); }}
                            className={cn(nativeFieldClass, 'mt-1 text-xs')}
                          >
                            <option value="">Selecione uma etapa</option>
                            {moves.map(target => <option key={target.id} value={target.id}>{target.title}</option>)}
                          </select>
                        </label>
                      )}
                      {lane.id === 'solicitadas' && moves.length === 0 && (
                        <p className="mt-3 border-t border-line pt-2 text-xs text-fg-2">Defina técnico, data e horário na ficha para agendar.</p>
                      )}
                    </article>
                  );
                })}
                {items.length === 0 && <p className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-fg-3">Nenhuma solicitação</p>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
