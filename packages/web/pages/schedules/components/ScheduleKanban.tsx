import React, { useState } from 'react';
import { Schedule, Technician } from '../../../types';
import { Select } from '../../../components/ui';
import { KANBAN_LANES, KanbanLaneId, canMoveKanban, laneForSchedule } from '../utils/scheduleKanban';
import { getDelayState } from '../utils/scheduleDomain';
import { getDisplayDate, getDisplayTime } from '../utils/scheduleTimeUtils';
import { ScheduleStatusBadge } from './ScheduleStatusBadge';
import { ScheduleTimer } from './ScheduleTimer';

interface ScheduleKanbanProps {
  schedules: Schedule[];
  technicians: Technician[];
  onOpen: (schedule: Schedule) => void;
  onMove: (schedule: Schedule, target: KanbanLaneId) => void;
  movingId?: string;
}

/** Quadro por etapa. Mover: arrastar o cartão ou escolher "Mover para" (teclado e toque). */
export const ScheduleKanban: React.FC<ScheduleKanbanProps> = ({ schedules, technicians, onOpen, onMove, movingId }) => {
  const [draggedId, setDraggedId] = useState('');
  const [dropLane, setDropLane] = useState<KanbanLaneId | null>(null);
  const dragged = schedules.find(s => s.id === draggedId);

  return (
    <div role="region" aria-label="Quadro de solicitações" className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
      {KANBAN_LANES.map(lane => {
        const items = schedules.filter(s => lane.statuses.includes(s.status));
        const canDrop = !!dragged && canMoveKanban(dragged, lane.id);
        return (
          <section
            key={lane.id}
            aria-label={`${lane.title}: ${items.length}`}
            onDragOver={e => { if (canDrop) { e.preventDefault(); setDropLane(lane.id); } }}
            onDragLeave={() => setDropLane(null)}
            onDrop={e => { e.preventDefault(); if (dragged && canDrop) onMove(dragged, lane.id); setDropLane(null); setDraggedId(''); }}
            className={`flex w-[17.5rem] shrink-0 snap-start flex-col rounded-2xl border bg-surface-2 p-3 transition-colors duration-quick lg:w-auto ${dropLane === lane.id ? 'border-accent' : 'border-line'}`}
          >
            <header className="mb-3 flex items-center justify-between gap-2 px-1">
              <h3 className="text-sm font-semibold text-fg-1">{lane.title}</h3>
              <span className="rounded-pill bg-surface px-2.5 py-0.5 text-caption tabular-nums text-fg-2">{items.length}</span>
            </header>
            <div className="max-h-[70vh] min-h-24 space-y-2 overflow-y-auto">
              {items.map(item => {
                const tech = technicians.find(t => t.id === item.technicianId);
                const targets = KANBAN_LANES.filter(t => canMoveKanban(item, t.id));
                const overdue = getDelayState(item).isOverdue;
                const time = getDisplayTime(item);
                return (
                  <article
                    key={item.id}
                    draggable={!movingId}
                    onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', item.id); setDraggedId(item.id); }}
                    onDragEnd={() => { setDraggedId(''); setDropLane(null); }}
                    className={`rounded-xl border bg-surface p-3 shadow-sm ${overdue ? 'border-danger' : 'border-line'} ${movingId === item.id ? 'opacity-60' : ''}`}
                  >
                    <button type="button" onClick={() => onOpen(item)} className="block w-full min-h-10 rounded-md text-left">
                      <span className="flex items-start justify-between gap-2">
                        <span className="font-mono text-base font-semibold text-fg-1">{item.vehiclePlate}</span>
                        <ScheduleStatusBadge status={item.status} />
                      </span>
                      <span className="mt-0.5 block truncate text-caption text-fg-2">{item.vehicleModel}</span>
                      <span className="mt-2 block text-caption text-fg-2 tabular-nums">{getDisplayDate(item)}{time ? ` · ${time}` : ''} · {item.serviceType}</span>
                      <span className="mt-0.5 block truncate text-caption text-fg-1">{tech?.name || 'Sem técnico'}</span>
                    </button>
                    <div className="mt-2"><ScheduleTimer schedule={item} /></div>
                    {targets.length > 0 && (
                      <div className="mt-2 border-t border-line pt-2">
                        <Select
                          value={undefined}
                          placeholder="Mover para…"
                          disabled={!!movingId}
                          onChange={(value: KanbanLaneId) => onMove(item, value)}
                          options={targets.map(t => ({ value: t.id, label: t.title }))}
                        />
                      </div>
                    )}
                    {laneForSchedule(item) === 'solicitadas' && targets.length === 0 && (
                      <p className="mt-2 border-t border-line pt-2 text-caption text-fg-2">Defina técnico, data e horário no cartão para agendar.</p>
                    )}
                  </article>
                );
              })}
              {items.length === 0 && <p className="rounded-xl border border-dashed border-line p-4 text-center text-caption text-fg-2">Nenhuma solicitação</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
};
