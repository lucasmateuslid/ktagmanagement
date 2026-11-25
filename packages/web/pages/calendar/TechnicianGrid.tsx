import React from 'react';
import { CalendarOff, Car, Clock, Edit2, Trash2 } from 'lucide-react';
import { blocksForResource, scheduleDuration, scheduleTime, timeToMinutes, type DayConflict, type OperationalConfig, type ScheduleBlock, type UnavailabilityPeriod } from '@ktag/shared';
import type { Schedule, Technician } from '../../types';
import { cn } from '../../lib/utils';
import { IconButton } from '../../components/ui';
import { EventCard } from './EventCard';
import { eventColumnId, type DayColumn, type DayModel } from './dayModel';
import { laneBox, layoutDayEvents, PIXELS_PER_MINUTE, type ZoomMinutes } from './layout';
import { windowVisual } from './serviceStyle';

const TIME_COLUMN = 84;
const COLUMN_MIN = 240;
const hhmm = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

export interface BlockRequest { column: DayColumn; startTime: string; endTime: string; block?: UnavailabilityPeriod }

interface TechnicianGridProps {
  model: DayModel;
  config: OperationalConfig;
  technicians: Technician[];
  managed: boolean;
  zoom: ZoomMinutes;
  /** Minuto atual no fuso da empresa quando o dia é hoje; senão null. */
  nowMinute: number | null;
  canManageBlocks: boolean;
  storedBlocks: ScheduleBlock[];
  onSelect: (schedule: Schedule) => void;
  onBlock: (request: BlockRequest) => void;
  onDeleteBlock: (column: DayColumn, block: UnavailabilityPeriod) => void;
}

const blockCoversWindow = (block: UnavailabilityPeriod, period: string) => block.period === 'FULL_DAY' || block.period === period;

/** Grade técnico × horário: janelas, vagas livres/passadas, bloqueios, serviços lado a lado e a linha "agora". */
export const TechnicianGrid: React.FC<TechnicianGridProps> = ({ model, config, technicians, managed, zoom, nowMinute, canManageBlocks, storedBlocks, onSelect, onBlock, onDeleteBlock }) => {
  const { columns, timeline, windows, events, conflicts, date } = model;
  const ppm = PIXELS_PER_MINUTE[zoom];
  const height = timeline.totalMinutes * ppm;
  const template = `${TIME_COLUMN}px repeat(${Math.max(1, columns.length)}, minmax(${COLUMN_MIN}px, 1fr))`;
  const ticks = Array.from({ length: Math.floor(timeline.totalMinutes / zoom) + 1 }, (_, index) => timeline.startMinute + index * zoom);
  const showNow = nowMinute !== null && nowMinute >= timeline.startMinute && nowMinute <= timeline.endMinute;
  const storedIds = new Set(storedBlocks.map(block => block.id));

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- região rolável precisa de foco para uso só com teclado
    <div className="max-h-[75vh] min-w-0 overflow-auto custom-scrollbar" role="region" aria-label="Agenda por técnico; deslize horizontalmente para ver os demais técnicos" tabIndex={0}>
      <div className="w-full" style={{ minWidth: `${TIME_COLUMN + Math.max(1, columns.length) * COLUMN_MIN}px` }}>
        <div className="sticky top-0 z-40 grid border-b border-line bg-surface" style={{ gridTemplateColumns: template }}>
          <div className="sticky left-0 z-50 flex items-center justify-center border-r border-line bg-surface-2 text-2xs font-black uppercase text-fg-3">Horário</div>
          {columns.map(column => {
            const working = column.availability?.working;
            const unavailable = !column.unassigned && !working;
            return (
              <div key={column.id} className={cn('border-r border-line p-3 last:border-r-0', unavailable && 'bg-surface-2')}>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-black text-fg-1">{column.name}</span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {canManageBlocks && !column.unassigned && !unavailable && (
                      <IconButton aria-label={`Bloquear horário de ${column.name}`} icon={<CalendarOff size={15} aria-hidden />} className="-my-2" onClick={() => onBlock({ column, startTime: hhmm(timeline.startMinute), endTime: hhmm(Math.min(timeline.endMinute, timeline.startMinute + 60)) })} />
                    )}
                    <span role="img" aria-label={working ? 'Em escala' : 'Fora da escala'} className={cn('h-2.5 w-2.5 rounded-full', working ? 'bg-emerald-500' : 'bg-line-strong')} />
                  </span>
                </div>
                <p className={cn('mt-1 text-2xs font-bold', unavailable ? 'uppercase text-fg-2' : 'text-fg-3')}>
                  {unavailable ? 'Indisponível no dia' : `${column.availability?.serviceCount ?? events.filter(event => eventColumnId(event, managed) === column.id).length} serviços • ${column.availability?.remainingCapacity ?? 0} vagas`}
                </p>
              </div>
            );
          })}
        </div>

        <div className="relative grid" style={{ height, gridTemplateColumns: template }}>
          <div className="sticky left-0 z-30 border-r border-line bg-surface">
            {ticks.map(minute => (
              <div key={minute} className="absolute left-0 right-0 border-t border-line pr-2 text-right" style={{ top: (minute - timeline.startMinute) * ppm }}>
                <span className="relative -top-2 bg-surface px-1 font-mono text-2xs font-bold text-fg-3">{hhmm(minute)}</span>
              </div>
            ))}
            {windows.map(window => (
              <span key={window.code} className={cn('absolute left-1.5 rounded-md px-1.5 py-0.5 text-2xs font-black uppercase', windowVisual(window, windows).label)} style={{ top: (timeToMinutes(window.startTime) - timeline.startMinute) * ppm + 12 }}>{window.name}</span>
            ))}
          </div>

          {columns.map((column, columnIndex) => {
            const working = column.availability?.working;
            const unavailable = !column.unassigned && !working;
            const dateBlocks = column.resource ? blocksForResource(column.resource, date, storedBlocks) : [];
            const customBlocks = dateBlocks.filter(block => block.period === 'CUSTOM' && block.startTime && block.endTime);
            const laid = layoutDayEvents(
              events.filter(event => eventColumnId(event, managed) === column.id).map(event => ({ event, startMinute: timeToMinutes(scheduleTime(event)), durationMinutes: scheduleDuration(event, config) })),
              timeline.startMinute, ppm,
            );
            const interactive = canManageBlocks && !column.unassigned && !unavailable;
            return (
              // O clique em área livre é atalho de mouse; o teclado usa o botão "Bloquear horário" do cabeçalho da coluna.
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
              <div
                key={column.id}
                onClick={interactive ? clickEvent => {
                  const bounds = clickEvent.currentTarget.getBoundingClientRect();
                  const clicked = timeline.startMinute + (clickEvent.clientY - bounds.top) / ppm;
                  const start = Math.max(timeline.startMinute, Math.min(timeline.endMinute - 10, Math.round(clicked / 10) * 10));
                  onBlock({ column, startTime: hhmm(start), endTime: hhmm(Math.min(start + 60, timeline.endMinute)) });
                } : undefined}
                className={cn('relative border-r border-line last:border-r-0', unavailable && 'bg-surface-2', interactive && 'cursor-crosshair')}
              >
                {windows.map(window => {
                  const top = (timeToMinutes(window.startTime) - timeline.startMinute) * ppm;
                  const blocked = dateBlocks.find(block => blockCoversWindow(block, window.period));
                  return (
                    <div
                      key={window.code}
                      className={cn('absolute left-0 right-0 border-t border-line', unavailable || blocked ? 'bg-line' : window.isBreak ? 'bg-yellow-500/10' : window.isExtra ? 'bg-violet-500/5' : windowVisual(window, windows).background || (columnIndex % 2 ? 'bg-surface-2' : ''))}
                      style={{ top, height: Math.max(1, window.durationMinutes * ppm) }}
                    >
                      {blocked && !window.isBreak && !unavailable && <span className="absolute inset-x-2 top-2 rounded-md bg-line px-2 py-1 text-center text-2xs font-black uppercase text-fg-2">Indisponível{blocked.reason ? ` · ${blocked.reason}` : ''}</span>}
                    </div>
                  );
                })}
                {ticks.map(minute => <div key={minute} className="absolute left-0 right-0 border-t border-dashed border-line-2" style={{ top: (minute - timeline.startMinute) * ppm }} />)}

                {unavailable && !customBlocks.length && (
                  <div className="pointer-events-none absolute inset-x-5 top-8 z-10 rounded-2xl border border-line-strong bg-surface-2 p-4 text-center shadow-sm">
                    <Clock size={20} aria-hidden className="mx-auto text-fg-3" />
                    <strong className="mt-2 block text-2xs font-black uppercase tracking-widest text-fg-2">Indisponível neste dia</strong>
                    <span className="mt-1 block text-2xs font-medium text-fg-3">{column.availability?.conflicts?.join(' • ') || 'Fora da escala ou data bloqueada'}</span>
                  </div>
                )}

                {(column.availability?.slots || []).filter(slot => slot.status === 'FREE' || slot.status === 'HELD' || slot.status === 'PAST').map(slot => {
                  const top = (timeToMinutes(slot.start) - timeline.startMinute) * ppm;
                  const slotHeight = Math.max(1, (timeToMinutes(slot.end) - timeToMinutes(slot.start)) * ppm);
                  return (
                    <div
                      key={`slot-${slot.windowCode}`}
                      title={slot.status === 'FREE' ? 'Vaga livre' : slot.status === 'PAST' ? 'Horário já passou' : 'Vaga retida por pré-reserva'}
                      className={cn('pointer-events-none absolute left-2 right-2 z-10 rounded-lg border border-dashed',
                        slot.status === 'FREE' && 'border-emerald-400/70 bg-emerald-50/40 dark:bg-emerald-950/20',
                        slot.status === 'PAST' && 'border-line-strong bg-line',
                        slot.status === 'HELD' && 'border-yellow-400/70 bg-yellow-50/50 dark:bg-yellow-950/20')}
                      style={{ top, height: slotHeight }}
                    >
                      <span className={cn('absolute right-1.5 top-1 text-2xs font-black uppercase', slot.status === 'FREE' && 'text-emerald-600', slot.status === 'PAST' && 'text-fg-2', slot.status === 'HELD' && 'text-warning')}>
                        {slot.status === 'FREE' ? `Livre ${slot.start}–${slot.end}` : slot.status === 'PAST' ? `Indisponível ${slot.start}–${slot.end}` : 'Retida'}
                      </span>
                    </div>
                  );
                })}

                {customBlocks.map(block => {
                  const top = (timeToMinutes(block.startTime!) - timeline.startMinute) * ppm;
                  const blockHeight = Math.max(42, (timeToMinutes(block.endTime!) - timeToMinutes(block.startTime!)) * ppm);
                  const editable = canManageBlocks && storedIds.has(block.id);
                  return (
                    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- só impede que o clique abra o modal de novo bloqueio
                    <div key={block.id} onClick={clickEvent => clickEvent.stopPropagation()} className="absolute left-2 right-2 z-20 overflow-hidden rounded-xl border border-violet-300 bg-violet-100/95 p-3 shadow-sm dark:border-violet-800 dark:bg-violet-950/90" style={{ top, height: blockHeight }}>
                      <div className="flex items-start gap-2">
                        <CalendarOff size={14} aria-hidden className="mt-0.5 shrink-0 text-violet-600" />
                        <div className="min-w-0 flex-1">
                          <strong className="block text-2xs font-black uppercase text-violet-700 dark:text-violet-300">Indisponível · {block.startTime}–{block.endTime}</strong>
                          {block.reason && <span className="mt-1 block truncate text-2xs font-medium text-violet-600/80 dark:text-violet-300/80">{block.reason}</span>}
                        </div>
                        {editable && (
                          <div className="flex shrink-0 gap-1">
                            <IconButton aria-label={`Editar bloqueio de ${column.name}`} icon={<Edit2 size={14} aria-hidden />} className="bg-white/70 text-violet-600 hover:bg-white dark:bg-surface" onClick={() => onBlock({ column, startTime: block.startTime!, endTime: block.endTime!, block })} />
                            <IconButton aria-label={`Remover bloqueio de ${column.name}`} icon={<Trash2 size={14} aria-hidden />} className="bg-white/70 text-red-500 hover:bg-white dark:bg-surface" onClick={() => onDeleteBlock(column, block)} />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {laid.map(({ item, top, height: cardHeight, lane, laneCount }) => {
                  const { event } = item;
                  const conflict: DayConflict | undefined = conflicts.get(event.id);
                  const box = laneBox(lane, laneCount);
                  const travel = event.operationalValidation?.previousTravelMinutes;
                  return (
                    <div
                      key={event.id}
                      className={cn('absolute z-20 overflow-visible', conflict?.risk === 'UNFEASIBLE' && 'rounded-xl ring-2 ring-red-500', conflict?.risk === 'ATTENTION' && 'rounded-xl ring-2 ring-yellow-400')}
                      style={{ top, height: cardHeight, ...box }}
                      title={`${scheduleTime(event)} • ${item.durationMinutes} min${conflict ? ` • Motivo: ${conflict.reasons.join(' · ')}` : ''}`}
                    >
                      <EventCard ev={event} mode="day" technicians={technicians} onSelect={onSelect} visualHeight={cardHeight} conflict={conflict} narrow={laneCount > 1} />
                      {travel !== undefined && cardHeight >= 82 && (
                        <span className={cn('pointer-events-none absolute bottom-1 right-1 z-30 rounded-md px-1.5 py-0.5 text-2xs font-black', conflict?.risk === 'UNFEASIBLE' ? 'bg-red-600 text-white' : 'bg-zinc-800 text-white')}><Car size={8} aria-hidden className="mr-1 inline" />{travel} min</span>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}

          {showNow && (
            <div className="pointer-events-none absolute left-0 right-0 z-30 border-t-2 border-red-500" style={{ top: (nowMinute! - timeline.startMinute) * ppm }}>
              <span className="absolute -top-2 left-1 rounded bg-red-500 px-1 py-0.5 text-2xs font-black text-white">AGORA</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
