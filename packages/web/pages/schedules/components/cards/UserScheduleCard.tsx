import React from 'react';
import { Calendar, Check, Clock, Copy, Maximize2, MapPin, SearchCheck, User, Wrench, XCircle } from 'lucide-react';
import { Schedule, Technician } from '../../../../types';
import { cn } from '../../../../lib/utils';
import { formatDuration } from '../../../../utils/scheduleDates';
import { getDisplayDate, getDisplayTime } from '../../utils/scheduleTimeUtils';
import { getDelayState, safeText } from '../../utils/scheduleDomain';
import { responsibleOf } from '../../utils/scheduleQueue';
import { effectiveStatus, isTerminalSchedule } from '../../utils/scheduleStatusUtils';
import { ScheduleStatusBadge } from '../ScheduleStatusBadge';
import { ScheduleCompletionNotice } from '../ScheduleCompletionNotice';

const STEPS = [
  { id: 'aberto', label: 'Aberto' },
  { id: 'agendado', label: 'Agendado' },
  { id: 'no_local', label: 'No local' },
  { id: 'execucao', label: 'Execução' },
  { id: 'vinculo', label: 'Vínculo' },
  { id: 'concluido', label: 'Concluído' },
];

const stepIndex = (schedule: Schedule): number => {
  switch (effectiveStatus(schedule)) {
    case 'AGENDADO': case 'EM_DESLOCAMENTO': return 1;
    case 'NO_LOCAL': return 2;
    case 'EM_ATENDIMENTO': return 3;
    case 'AGUARDANDO_VINCULO': return 4;
    case 'CONCLUIDO': return 5;
    case 'CANCELADO': case 'NAO_REALIZADO': return -1;
    default: return 0;
  }
};

/** Linha do tempo do solicitante (lista ordenada; etapa atual com aria-current). */
export const UserStepper: React.FC<{ schedule: Schedule }> = ({ schedule }) => {
  const active = stepIndex(schedule);
  if (active < 0) {
    return (
      <div className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/20 bg-red-500/10 p-3">
        <XCircle size={16} aria-hidden className="text-red-500" />
        <span className="text-2xs font-black uppercase tracking-widest text-red-600 dark:text-red-400">{schedule.status}{schedule.cancellationReason ? `: ${schedule.cancellationReason}` : ''}</span>
      </div>
    );
  }
  return (
    <ol aria-label="Progresso da solicitação" className="relative mb-4 mt-8 w-full px-4">
      <div aria-hidden className="absolute left-0 top-4 h-[3px] w-full -translate-y-1/2 rounded-full bg-line" />
      <div className="relative z-10 flex w-full justify-between">
        {STEPS.map((step, index) => {
          const done = index <= active;
          return (
            <li key={step.id} aria-current={index === active ? 'step' : undefined} className="flex flex-col items-center gap-3">
              <span className={cn('flex h-8 w-8 items-center justify-center rounded-full border-4 transition-all duration-quick', done ? 'border-emerald-500/20 bg-emerald-500 text-white shadow-lg' : 'border-line bg-surface text-fg-3')}>
                {done && <Check size={14} strokeWidth={4} aria-hidden />}
              </span>
              <span className={cn('text-2xs font-black uppercase tracking-widest', done ? 'text-emerald-600 dark:text-emerald-400' : 'text-fg-3')}>{step.label}</span>
            </li>
          );
        })}
      </div>
    </ol>
  );
};

interface UserScheduleCardProps {
  item: Schedule;
  listPosition: number;
  technicians: Technician[];
  onClick: (item: Schedule) => void;
  onCopy: (e: React.MouseEvent, item: Schedule) => void;
  now: number;
}

const tile = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-fg-3 shadow-sm';
const LABEL = 'text-2xs font-black uppercase tracking-widest text-fg-3';
const roundButton = 'relative z-10 grid h-11 w-11 place-items-center rounded-xl border transition-colors duration-quick active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500';

export const UserScheduleCard: React.FC<UserScheduleCardProps> = ({ item, listPosition, technicians, onClick, onCopy, now }) => {
  const assignedTech = technicians.find(t => t.id === item.technicianId);
  const responsibleName = responsibleOf(item)?.name;
  const time = getDisplayTime(item);
  const delay = getDelayState(item, now);
  const awaitingAnalysis = ['PRE_RESERVA', 'AGUARDANDO_DOCUMENTO', 'AGUARDANDO_CONFIRMACAO_OPERACIONAL', 'EM_ORCAMENTO'].includes(effectiveStatus(item));
  const elapsedMinutes = Math.max(0, (now - Number(item.createdAt || 0)) / 60000);

  return (
    <article className={cn(
      'group relative overflow-hidden rounded-card-lg border bg-surface p-5 shadow-sm transition-all duration-quick hover:shadow-xl sm:p-8',
      delay.isOverdue ? 'border-red-500/50 ring-1 ring-red-500/20' : 'border-line hover:border-line-strong',
    )}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-xl bg-primary-500/10 px-3 py-1.5 text-2xs font-black text-primary-700 dark:text-primary-400">#{listPosition} na lista</span>
          {item.osNumber && <span className="rounded-xl bg-surface-2 px-3 py-1.5 text-2xs font-black text-fg-2">{item.osNumber}</span>}
          <ScheduleStatusBadge status={item.status} className="rounded-xl shadow-sm" />
          {!isTerminalSchedule(item) && (
            <span className="flex items-center gap-1 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-2xs font-black uppercase tracking-widest text-fg-2">
              <Clock size={12} aria-hidden /> {formatDuration(elapsedMinutes)}
            </span>
          )}
          {delay.isOverdue && (
            <span className="flex animate-pulse items-center gap-1 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-2xs font-black uppercase tracking-widest text-red-700 dark:text-red-400">
              Atrasado há {formatDuration(delay.overdueMinutes)}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={e => onCopy(e, item)} className={cn(roundButton, 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-400')} title="Copiar confirmação" aria-label="Copiar mensagem de confirmação"><Copy size={16} aria-hidden /></button>
          <button type="button" onClick={() => onClick(item)} className={cn(roundButton, 'border-line bg-surface-2 text-fg-3 hover:text-fg-1')} aria-label={`Abrir ficha de ${item.vehiclePlate}`}><Maximize2 size={16} aria-hidden /></button>
        </div>
      </div>

      <div className="mb-8">
        <div className="mb-3 empty:hidden"><ScheduleCompletionNotice schedule={item} /></div>
        <h2 className="font-display text-4xl font-black uppercase tracking-tighter text-fg-1">
          <button
            type="button"
            onClick={() => onClick(item)}
            aria-label={`Abrir solicitação ${item.vehiclePlate}`}
            className="max-w-full truncate rounded-md text-left uppercase after:absolute after:inset-0 after:rounded-card-lg after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-primary-500"
          >
            {item.vehiclePlate}
          </button>
        </h2>
        <p className="mt-1 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-fg-3">
          {item.vehicleModel}
          <span aria-hidden className="h-1 w-1 rounded-full bg-line-strong" />
          <span className="text-primary-500">{item.deviceType}</span>
        </p>
      </div>

      <dl className="mb-6 grid grid-cols-1 gap-6 rounded-card border border-line bg-surface-2 p-6 md:grid-cols-2">
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <div className={tile}><User size={16} aria-hidden /></div>
            <div className="min-w-0">
              <dt className={LABEL}>Técnico responsável</dt>
              <dd className="mt-0.5 flex items-center gap-1.5">
                {assignedTech && <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: assignedTech.color }} />}
                <span className={cn('truncate text-xs font-bold uppercase', assignedTech ? 'text-fg-1' : 'italic text-fg-3')}>{assignedTech ? assignedTech.name : 'A definir'}</span>
              </dd>
            </div>
          </div>
          <div className={cn('flex items-center gap-3 rounded-xl p-2 transition-all', awaitingAnalysis && 'border border-primary-500/20 bg-primary-500/10')}>
            <div className={cn(tile, awaitingAnalysis && 'text-primary-500')}><SearchCheck size={16} aria-hidden /></div>
            <div className="min-w-0">
              <dt className={cn(LABEL, awaitingAnalysis && 'text-primary-700 dark:text-primary-400')}>Responsável pelo agendamento</dt>
              <dd className={cn('truncate text-xs font-bold uppercase', responsibleName ? 'text-fg-1' : 'italic text-fg-3')}>{responsibleName || '--'}</dd>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className={tile}><Wrench size={16} aria-hidden /></div>
            <div className="min-w-0">
              <dt className={LABEL}>Tipo de serviço</dt>
              <dd className={cn('truncate text-xs font-bold uppercase', item.serviceType === 'Instalação' ? 'text-blue-600 dark:text-blue-400' : 'text-fg-1')}>{item.serviceType}</dd>
            </div>
          </div>
        </div>
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <div className={tile}><Calendar size={16} aria-hidden /></div>
            <div className="min-w-0">
              <dt className={LABEL}>Data & hora</dt>
              <dd className="truncate text-xs font-bold uppercase text-fg-1">{getDisplayDate(item)} {time ? `às ${time}` : ''}</dd>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <div className={tile}><MapPin size={16} aria-hidden /></div>
            <div className="min-w-0">
              <dt className={LABEL}>Localização</dt>
              <dd className="mt-0.5 line-clamp-2 text-xs font-bold leading-tight text-fg-1" title={item.locationAddress}>{safeText(item.locationAddress) || 'Endereço não informado'}</dd>
            </div>
          </div>
        </div>
      </dl>
      <div className="pt-2"><UserStepper schedule={item} /></div>
    </article>
  );
};
