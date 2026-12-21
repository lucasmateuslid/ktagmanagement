import React from 'react';
import { ArrowRightLeft, CheckCircle2, MapPin, SearchCheck, User, UserCircle2, UserPlus, Wrench } from 'lucide-react';
import { deadlineLabel, type AgendaDeadline } from '@ktag/shared';
import { Schedule, Technician } from '../../../../types';
import { cn } from '../../../../lib/utils';
import { formatBrl, formatDuration } from '../../../../utils/scheduleDates';
import { calculateServiceValue } from '../../utils/scheduleFinancialUtils';
import { getDisplayDate, getDisplayTime } from '../../utils/scheduleTimeUtils';
import { getDelayState, safeText } from '../../utils/scheduleDomain';
import { canClaimSchedule, responsibleOf } from '../../utils/scheduleQueue';
import { effectiveStatus, getStatusStyle, isTerminalSchedule } from '../../utils/scheduleStatusUtils';
import { ScheduleStatusBadge } from '../ScheduleStatusBadge';
import { ScheduleTimer } from '../ScheduleTimer';
import { ScheduleCompletionNotice } from '../ScheduleCompletionNotice';

interface AdminScheduleCardProps {
  item: Schedule;
  /** Posição na fila ordenada. */
  queuePosition?: number;
  technicians: Technician[];
  onClick: (item: Schedule) => void;
  /** Valida o serviço que aguarda vínculo. */
  onValidate?: (item: Schedule) => void;
  onClaim?: (item: Schedule) => void;
  onTransfer?: (item: Schedule) => void;
  /** Prazo em andamento (assumir, agendar ou concluir), calculado pela página com a configuração da agenda. */
  deadline?: AgendaDeadline | null;
  /** Ação de assumir/transferir em andamento neste cartão. */
  busy?: boolean;
  now: number;
}

const DEADLINE_TONE = {
  overdue: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400',
  warning: 'border-yellow-500/30 bg-yellow-500/10 text-yellow-700 dark:text-yellow-400',
  ok: 'border-line bg-surface-2 text-fg-2',
} as const;

const LABEL = 'text-2xs font-black uppercase tracking-widest text-fg-3';
const actionButton = 'relative z-10 inline-flex h-10 items-center gap-1.5 rounded-md border px-3 text-2xs font-black uppercase tracking-widest transition-colors duration-quick active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500';

export const AdminScheduleCard: React.FC<AdminScheduleCardProps> = ({ item, queuePosition, technicians, onClick, onValidate, onClaim, onTransfer, deadline, busy, now }) => {
  const assignedTech = technicians.find(t => t.id === item.technicianId);
  const style = getStatusStyle(item.status);
  const responsible = responsibleOf(item);
  const responsibleName = responsible?.name;
  const requestedAt = Number(item.submittedAt || item.createdAt || 0);
  const time = getDisplayTime(item);
  const displayDate = getDisplayDate(item) + (time ? ` às ${time}` : '');
  const delay = getDelayState(item, now);
  const terminal = isTerminalSchedule(item);
  const unclaimed = canClaimSchedule(item);
  const serviceValue = assignedTech?.serviceRates ? calculateServiceValue(item, assignedTech) : 0;
  const totalValue = serviceValue + (item.displacementValue || 0);
  const canValidate = !!onValidate && effectiveStatus(item) === 'AGUARDANDO_VINCULO';

  return (
    <article
      className={cn(
        'group relative flex h-full flex-col rounded-card-lg border border-l-[5px] bg-surface p-5 text-left shadow-sm transition-all duration-quick hover:shadow-lg',
        delay.isOverdue ? 'border-red-500/50 ring-1 ring-red-500/20' : 'border-line',
      )}
      style={{ borderLeftColor: delay.isOverdue ? '#ef4444' : style.color }}
    >
      {/* Status + data/hora */}
      <div className="mb-2 flex min-h-[46px] items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <ScheduleStatusBadge status={item.status} />
          {delay.isOverdue && (
            <span className="flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-2xs font-black uppercase tracking-widest text-red-700 dark:text-red-400">
              Atrasado há {formatDuration(delay.overdueMinutes)}
            </span>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1 text-right">
          <span className="text-2xs font-bold text-fg-3">{displayDate}</span>
          <ScheduleTimer schedule={item} omitOverdue showWaiting />
        </div>
      </div>

      {/* OS e posição na fila */}
      <div className="mb-2 flex min-h-[26px] items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
          {item.osNumber && <span className="text-2xs font-black uppercase tracking-wide text-fg-1" title="Número da OS">{item.osNumber}</span>}
          <span className="text-2xs font-medium text-fg-3">
            Fila #{queuePosition ?? '—'} · pedido em {requestedAt ? new Date(requestedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
          </span>
        </div>
        {canValidate && (
          <button
            type="button"
            onClick={() => onValidate!(item)}
            className={cn(actionButton, 'shrink-0 border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-400')}
            aria-label={`Validar serviço ${item.vehiclePlate}`}
          >
            <CheckCircle2 size={14} aria-hidden /> Validar
          </button>
        )}
      </div>

      {(unclaimed || deadline) && (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {unclaimed && <span className="rounded-full border border-line bg-surface-2 px-3 py-1 text-2xs font-black uppercase tracking-widest text-fg-2">Sem responsável</span>}
          {deadline && <span className={cn('rounded-full border px-3 py-1 text-2xs font-black uppercase tracking-widest', DEADLINE_TONE[deadline.state])}>{deadlineLabel(deadline)}</span>}
        </div>
      )}

      <div className="mb-2 empty:hidden"><ScheduleCompletionNotice schedule={item} /></div>

      {/* Placa e modelo: o botão cobre o cartão inteiro (alvo grande e acessível) */}
      <h2 className="mb-1 truncate font-display text-3xl font-black uppercase tracking-tighter text-fg-1" title={item.vehiclePlate}>
        <button
          type="button"
          onClick={() => onClick(item)}
          aria-label={`Abrir solicitação ${item.vehiclePlate}`}
          className="max-w-full truncate rounded-md text-left uppercase after:absolute after:inset-0 after:rounded-card-lg after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-primary-500"
        >
          {item.vehiclePlate}
        </button>
      </h2>
      <p className="mb-4 truncate text-2xs font-bold uppercase tracking-wide text-fg-2" title={item.vehicleModel}>{item.vehicleModel}</p>

      <dl className="mb-4 grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex min-w-0 items-start gap-2">
          <User size={14} aria-hidden className="mt-0.5 shrink-0 text-fg-3" />
          <div className="flex min-w-0 flex-1 flex-col"><dt className={LABEL}>Solicitante:</dt><dd className="truncate text-xs font-bold uppercase text-fg-1" title={safeText(item.requesterName)}>{safeText(item.requesterName) || '—'}</dd></div>
        </div>
        <div className="flex min-w-0 items-start gap-2">
          <UserCircle2 size={14} aria-hidden className="mt-0.5 shrink-0 text-fg-3" />
          <div className="flex min-w-0 flex-1 flex-col">
            <dt className={LABEL}>Cliente:</dt>
            <dd className="truncate text-xs font-bold uppercase text-fg-1" title={safeText(item.clientName) || 'N/A'}>{safeText(item.clientName) || 'N/A'}</dd>
            {item.clientPhone && <dd className="truncate font-mono text-2xs text-fg-3">{item.clientPhone}</dd>}
          </div>
        </div>
        <div className="flex min-w-0 items-start gap-2">
          <Wrench size={14} aria-hidden className="mt-0.5 shrink-0 text-fg-3" />
          <div className="flex min-w-0 flex-1 flex-col"><dt className={LABEL}>Serviço:</dt><dd className="truncate text-xs font-black uppercase text-blue-600 dark:text-blue-400" title={item.serviceType}>{item.serviceType}</dd></div>
        </div>
        <div className="flex min-w-0 items-start gap-2">
          <MapPin size={14} aria-hidden className="mt-0.5 shrink-0 text-fg-3" />
          <div className="flex min-w-0 flex-col"><dt className={LABEL}>Local:</dt><dd className="line-clamp-2 text-2xs font-medium leading-tight text-fg-2">{safeText(item.locationAddress) || 'Endereço não informado'}</dd></div>
        </div>
        {responsibleName && (
          <div className="col-span-full flex min-w-0 items-start gap-3 rounded-xl border border-primary-500/20 bg-primary-500/10 p-3">
            <SearchCheck size={14} aria-hidden className="mt-0.5 shrink-0 text-primary-500" />
            <div className="flex min-w-0 flex-1 flex-col">
              <dt className="text-2xs font-black uppercase tracking-widest text-primary-700 dark:text-primary-400">Responsável pela análise:</dt>
              <dd className="truncate text-xs font-bold uppercase text-fg-1">{responsibleName}</dd>
            </div>
            {onTransfer && !terminal && (
              <button type="button" onClick={() => onTransfer(item)} disabled={busy} className={cn(actionButton, '-my-1 shrink-0 border-primary-500/30 text-fg-1 hover:bg-primary-500/10')} aria-label={`Transferir responsável da solicitação ${item.vehiclePlate}`}>
                <ArrowRightLeft size={14} aria-hidden /> Transferir
              </button>
            )}
          </div>
        )}
      </dl>

      {unclaimed && onClaim && (
        <div className="mb-4">
          <button type="button" onClick={() => onClaim(item)} disabled={busy} className={cn(actionButton, 'border-primary-500/40 bg-primary-500/10 text-fg-1 hover:bg-primary-500/20')} aria-label={`Assumir solicitação ${item.vehiclePlate}`}>
            <UserPlus size={14} aria-hidden /> {busy ? 'Assumindo…' : 'Assumir'}
          </button>
        </div>
      )}

      {/* Rodapé: técnico e valores */}
      <div className="flex items-end justify-between gap-3 border-t border-line pt-4">
        <div className="flex min-w-0 flex-col">
          <span className="mb-1 text-2xs font-black uppercase tracking-widest text-fg-3">Técnico</span>
          <div className="flex min-w-0 items-center gap-2">
            {assignedTech && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: assignedTech.color || '#3b82f6' }} />}
            <span className={cn('truncate text-xs font-bold uppercase', assignedTech ? 'text-fg-1' : 'italic text-fg-3')}>{assignedTech ? assignedTech.name : 'A definir'}</span>
          </div>
        </div>
        {assignedTech?.serviceRates && (
          <div className="shrink-0 text-right">
            <div className="text-2xs font-bold text-primary-600 dark:text-primary-400">
              {formatBrl(serviceValue)}{item.displacementValue ? <span className="text-fg-3"> + {formatBrl(item.displacementValue)}</span> : null}
            </div>
            <div className="text-xs font-black text-fg-1">Total: {formatBrl(totalValue)}</div>
          </div>
        )}
      </div>
    </article>
  );
};
