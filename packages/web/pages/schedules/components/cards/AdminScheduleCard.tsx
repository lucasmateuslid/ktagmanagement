import React from 'react';
import { MapPin, UserRound, Wrench } from 'lucide-react';
import { Schedule, Technician } from '../../../../types';
import { formatBrl } from '../../../../utils/scheduleDates';
import { calculateScheduleTotal } from '../../utils/scheduleFinancialUtils';
import { getDisplayDate, getDisplayTime } from '../../utils/scheduleTimeUtils';
import { safeText } from '../../utils/scheduleDomain';
import { ScheduleStatusBadge } from '../ScheduleStatusBadge';
import { ScheduleTimer } from '../ScheduleTimer';
import { ScheduleCompletionNotice } from '../ScheduleCompletionNotice';

interface AdminScheduleCardProps {
  item: Schedule;
  technicians: Technician[];
  onClick: (item: Schedule) => void;
  /** Posição na fila ordenada. */
  position?: number;
}

export const AdminScheduleCard: React.FC<AdminScheduleCardProps> = ({ item, technicians, onClick, position }) => {
  const tech = technicians.find(t => t.id === item.technicianId);
  const time = getDisplayTime(item);
  const analyst = ['Em análise', 'Em orçamento'].includes(item.status)
    ? [...(item.history || [])].reverse().find(h => h.action === 'Assumiu' || h.action === 'Verificando' || h.statusSnapshot === 'Em análise' || h.statusSnapshot === 'Em orçamento')?.actionBy
    : undefined;
  const total = tech?.serviceRates ? calculateScheduleTotal(item, tech) : 0;

  return (
    <article className="relative flex h-full flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-sm transition-colors duration-quick hover:border-line-strong focus-within:border-accent">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ScheduleStatusBadge status={item.status} />
          {position !== undefined && <span className="text-caption text-fg-3 tabular-nums">#{position}</span>}
        </div>
        <span className="text-caption text-fg-2 tabular-nums">{getDisplayDate(item)}{time ? ` · ${time}` : ''}</span>
      </div>

      <div className="min-w-0">
        <h2 className="truncate font-mono text-xl font-semibold tracking-tight text-fg-1">
          <button
            type="button"
            onClick={() => onClick(item)}
            aria-label={`Abrir solicitação ${item.vehiclePlate}`}
            className="inline-flex min-h-10 max-w-full items-center rounded-md text-left after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:outline-none"
          >
            {item.vehiclePlate}
          </button>
        </h2>
        <p className="mt-0.5 truncate text-sm text-fg-2" title={item.vehicleModel}>{item.vehicleModel}</p>
      </div>

      <dl className="flex-1 space-y-2.5 text-sm">
        <div className="flex items-start gap-2.5"><UserRound size={16} aria-hidden className="mt-0.5 shrink-0 text-fg-3" /><div className="min-w-0"><dt className="sr-only">Cliente</dt><dd className="truncate text-fg-1">{safeText(item.clientName) || 'Cliente não informado'}</dd><dd className="truncate text-caption text-fg-2">Solicitado por {safeText(item.requesterName) || 'não informado'}</dd></div></div>
        <div className="flex items-start gap-2.5"><Wrench size={16} aria-hidden className="mt-0.5 shrink-0 text-fg-3" /><div className="min-w-0"><dt className="sr-only">Serviço</dt><dd className="text-fg-1">{item.serviceType}<span className="text-fg-2"> · {item.deviceType}</span></dd></div></div>
        <div className="flex items-start gap-2.5"><MapPin size={16} aria-hidden className="mt-0.5 shrink-0 text-fg-3" /><div className="min-w-0"><dt className="sr-only">Local</dt><dd className="line-clamp-2 text-fg-2">{item.locationAddress || 'Endereço não informado'}</dd></div></div>
        {analyst && <p className="text-caption text-fg-2">Em análise por <span className="text-fg-1">{analyst}</span></p>}
      </dl>

      <ScheduleCompletionNotice schedule={item} />

      <div className="flex items-end justify-between gap-3 border-t border-line pt-3">
        <div className="min-w-0">
          <p className="text-caption text-fg-2">Técnico</p>
          <p className={`flex items-center gap-2 truncate text-sm ${tech ? 'text-fg-1' : 'text-fg-3'}`}>
            {tech && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: tech.color || 'var(--fg-3)' }} />}
            {tech ? tech.name : 'A definir'}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <ScheduleTimer schedule={item} />
          {total > 0 && <span className="text-sm font-medium tabular-nums text-fg-1">{formatBrl(total)}</span>}
        </div>
      </div>
    </article>
  );
};
