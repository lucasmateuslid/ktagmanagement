import React from 'react';
import { MapPin, User } from 'lucide-react';
import { scheduleTime, type DayConflict } from '@ktag/shared';
import type { Schedule, Technician } from '../../types';
import { cn } from '../../lib/utils';
import { getServiceStyle, isCompleted } from './serviceStyle';

export type EventMode = 'month' | 'week' | 'day';

interface EventCardProps {
  ev: Schedule;
  mode: EventMode;
  technicians: Technician[];
  onSelect: (schedule: Schedule) => void;
  /** Altura do cartão na linha do tempo (px): a quantidade de informação acompanha o espaço. */
  visualHeight?: number;
  conflict?: DayConflict;
  /** Faixa estreita (serviços lado a lado): o rótulo do serviço fica só no ícone. */
  narrow?: boolean;
}

/** Cartão de serviço. Mês/semana: compacto. Dia: preenche o bloco na linha do tempo. */
export const EventCard: React.FC<EventCardProps> = ({ ev, mode, technicians, onSelect, visualHeight = 120, conflict, narrow }) => {
  const tech = technicians.find(item => item.id === (ev.technicianId || ev.fixedPointId));
  const techColor = tech?.color || '#a1a1aa';
  const managedName = ev.managedTechnicianName?.trim();
  const style = getServiceStyle(ev.serviceType, ev.status);
  const completed = isCompleted(ev.status);
  const ServiceIcon = style.icon;
  const clientName = ev.clientName || ev.requesterName;
  const agenda = ev.responsibleAdmin && ev.responsibleName ? `Agenda: ${ev.responsibleName}` : '';
  const summary = `${ev.vehiclePlate}, ${completed ? 'concluído' : ev.serviceType}, ${scheduleTime(ev)}`;

  if (mode !== 'day') {
    const isWeek = mode === 'week';
    return (
      <button
        type="button"
        onClick={event => { event.stopPropagation(); onSelect(ev); }}
        aria-label={summary}
        style={{ borderLeftColor: techColor }}
        className={cn(
          'group relative flex w-full flex-col justify-center overflow-hidden rounded-lg border-l-4 text-left shadow-sm transition-all hover:shadow-md',
          style.bg,
          conflict?.risk === 'UNFEASIBLE' && 'ring-2 ring-red-500',
          conflict?.risk === 'ATTENTION' && 'ring-2 ring-yellow-400',
          isWeek ? 'mb-2 min-h-[4.5rem] p-2.5' : 'mb-1.5 px-2 py-1.5',
        )}
      >
        <span className="mb-0.5 flex w-full flex-wrap items-center justify-between gap-x-1">
          <span className={cn('truncate font-black', isWeek ? 'text-xs' : 'text-2xs', style.text)}>{ev.vehiclePlate}</span>
          <span className={cn('shrink-0 rounded border bg-white/50 px-1.5 font-mono text-2xs font-bold dark:bg-black/20', style.border, style.subtext)}>{scheduleTime(ev)}</span>
        </span>
        <span className="flex min-w-0 items-start gap-1.5">
          <span aria-hidden className={cn('mt-1 h-1.5 w-1.5 shrink-0 rounded-full', style.dot)} />
          <span className={cn('font-bold', isWeek ? 'text-2xs leading-tight' : 'truncate text-2xs', style.subtext)}>{ev.serviceType}</span>
        </span>
        {isWeek && <span className={cn('mt-1 truncate text-2xs font-medium opacity-70', style.text)}>{ev.vehicleModel}</span>}
        {completed && <span className={cn('mt-1 text-2xs font-semibold', style.subtext)}>Concluído</span>}
        {isWeek && !ev.technicianId && !ev.fixedPointId && <span className="mt-1 text-2xs font-semibold text-warning">Aguardando técnico</span>}
        {managedName && (
          <span className={cn('mt-1 flex min-w-0 items-center gap-1', style.text)}>
            <User size={isWeek ? 11 : 9} aria-hidden className="shrink-0 opacity-70" />
            <span className="truncate text-2xs font-black">Téc. {managedName}</span>
          </span>
        )}
        {agenda && <span className={cn('mt-1 truncate text-2xs font-semibold', style.subtext)}>{agenda}</span>}
      </button>
    );
  }

  const showClient = visualHeight >= 82;
  const showAddress = visualHeight >= 118;
  return (
    <button
      type="button"
      onClick={event => { event.stopPropagation(); onSelect(ev); }}
      aria-label={summary}
      className={cn('group relative block h-full w-full min-w-0 overflow-hidden rounded-xl border px-3 py-2 text-left shadow-sm transition-all hover:z-30 hover:shadow-lg', style.bg, style.border)}
    >
      <span aria-hidden className="absolute inset-y-2 left-0 w-1 rounded-r-full" style={{ backgroundColor: techColor }} />
      <span className="flex min-w-0 items-center justify-between gap-2 pl-1">
        <span className={cn('shrink-0 rounded-md bg-white/75 px-2 py-1 font-mono text-2xs font-black shadow-sm dark:bg-black/20', style.text)}>{scheduleTime(ev)}</span>
        <span className={cn('flex min-w-0 items-center gap-1 truncate text-2xs font-black uppercase tracking-wide', style.subtext)}>
          <ServiceIcon size={10} aria-hidden className="shrink-0" />{!narrow && (completed ? 'Concluído' : ev.serviceType)}
        </span>
      </span>
      <span className="mt-1 flex min-w-0 items-baseline gap-2 pl-1">
        <strong className={cn('shrink-0 font-display text-lg font-black uppercase leading-none tracking-tight', style.text)}>{ev.vehiclePlate}</strong>
        <span className={cn('truncate text-2xs font-bold uppercase opacity-70', style.text)}>{ev.vehicleModel}</span>
      </span>
      {managedName && visualHeight >= 62 && (
        <span className={cn('mt-1 flex min-w-0 items-center gap-1.5 pl-1', style.text)}><User size={10} aria-hidden className="shrink-0 opacity-70" /><span className="truncate text-2xs font-black">Téc. {managedName}</span></span>
      )}
      {agenda && visualHeight >= 76 && <span className={cn('mt-1 block truncate pl-1 text-2xs font-semibold', style.subtext)}>{agenda}</span>}
      {showClient && (
        <span className="mt-1 flex min-w-0 items-center gap-1.5 pl-1"><User size={10} aria-hidden className="shrink-0 text-fg-3" /><span className={cn('truncate text-2xs font-bold', style.text)}>{clientName}</span></span>
      )}
      {showAddress && (
        <span className={cn('mt-1 flex min-w-0 items-center gap-1.5 border-t pl-1 pt-1 text-2xs', style.border, style.subtext)}><MapPin size={9} aria-hidden className="shrink-0" /><span className="truncate">{ev.locationAddress}</span></span>
      )}
    </button>
  );
};
