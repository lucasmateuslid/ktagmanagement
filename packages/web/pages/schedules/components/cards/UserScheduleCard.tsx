import React from 'react';
import { Calendar, Check, Copy, MapPin, UserRound, Wrench } from 'lucide-react';
import { Schedule, Technician } from '../../../../types';
import { IconButton, Tooltip } from '../../../../components/ui';
import { getDisplayDate, getDisplayTime } from '../../utils/scheduleTimeUtils';
import { safeText } from '../../utils/scheduleDomain';
import { ScheduleStatusBadge } from '../ScheduleStatusBadge';
import { ScheduleTimer } from '../ScheduleTimer';
import { ScheduleCompletionNotice } from '../ScheduleCompletionNotice';

const STEPS = ['Solicitado', 'Análise', 'Agendado', 'Vínculo', 'Concluído'];

const stepIndex = (status: string): number => {
  if (status === 'Solicitada') return 0;
  if (['Em análise', 'Em orçamento'].includes(status)) return 1;
  if (['Autorizada', 'Confirmada', 'Reagendada', 'Técnico no local', 'Cliente no local', 'Em andamento'].includes(status)) return 2;
  if (status === 'Aguardando Vínculo') return 3;
  if (status === 'Concluída') return 4;
  return -1;
};

/** Progresso da solicitação (lista ordenada; etapa atual marcada com aria-current). */
export const ScheduleProgress: React.FC<{ status: string }> = ({ status }) => {
  const active = stepIndex(status);
  if (active < 0) return null;
  return (
    <ol className="flex items-start justify-between gap-1" aria-label="Progresso da solicitação">
      {STEPS.map((label, index) => {
        const done = index <= active;
        return (
          <li key={label} aria-current={index === active ? 'step' : undefined} className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center">
            <span className={`flex h-6 w-6 items-center justify-center rounded-full border text-caption ${done ? 'border-accent bg-accent text-fg-on-accent' : 'border-line bg-surface-2 text-fg-3'}`}>
              {done ? <Check size={14} aria-hidden /> : index + 1}
            </span>
            <span className={`truncate text-caption ${done ? 'text-fg-1' : 'text-fg-3'}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
};

interface UserScheduleCardProps {
  item: Schedule;
  technicians: Technician[];
  onClick: (item: Schedule) => void;
  onCopy: (e: React.MouseEvent, item: Schedule) => void;
}

export const UserScheduleCard: React.FC<UserScheduleCardProps> = ({ item, technicians, onClick, onCopy }) => {
  const tech = technicians.find(t => t.id === item.technicianId);
  const time = getDisplayTime(item);
  const responsible = [...(item.history || [])].reverse().find(h => ['Assumiu', 'Verificando', 'Confirmou', 'Reagendou'].includes(h.action))?.actionBy;
  const failed = ['Cancelada', 'Frustrada'].includes(item.status);

  return (
    <article className="relative flex flex-col gap-5 rounded-2xl border border-line bg-surface p-5 shadow-sm transition-colors duration-quick hover:border-line-strong focus-within:border-accent sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <ScheduleStatusBadge status={item.status} />
            <ScheduleTimer schedule={item} />
          </div>
          <h2 className="mt-3 truncate font-mono text-2xl font-semibold tracking-tight text-fg-1">
            <button type="button" onClick={() => onClick(item)} aria-label={`Abrir solicitação ${item.vehiclePlate}`} className="inline-flex min-h-10 max-w-full items-center rounded-md text-left after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:outline-none">{item.vehiclePlate}</button>
          </h2>
          <p className="truncate text-sm text-fg-2">{item.vehicleModel}</p>
        </div>
        <Tooltip content="Copiar mensagem de confirmação">
          <IconButton variant="outline" aria-label="Copiar mensagem de confirmação" icon={<Copy size={18} aria-hidden />} onClick={e => onCopy(e, item)} className="relative z-10" />
        </Tooltip>
      </div>

      <dl className="grid grid-cols-1 gap-3 rounded-xl bg-surface-2 p-4 text-sm sm:grid-cols-2">
        <div className="flex items-start gap-2.5"><UserRound size={16} aria-hidden className="mt-0.5 shrink-0 text-fg-3" /><div className="min-w-0"><dt className="text-caption text-fg-2">Técnico</dt><dd className="truncate text-fg-1">{tech?.name || 'A definir'}</dd></div></div>
        <div className="flex items-start gap-2.5"><Calendar size={16} aria-hidden className="mt-0.5 shrink-0 text-fg-3" /><div className="min-w-0"><dt className="text-caption text-fg-2">Data e hora</dt><dd className="text-fg-1 tabular-nums">{getDisplayDate(item)}{time ? ` às ${time}` : ''}</dd></div></div>
        <div className="flex items-start gap-2.5"><Wrench size={16} aria-hidden className="mt-0.5 shrink-0 text-fg-3" /><div className="min-w-0"><dt className="text-caption text-fg-2">Serviço</dt><dd className="truncate text-fg-1">{item.serviceType} · {item.deviceType}</dd></div></div>
        <div className="flex items-start gap-2.5"><MapPin size={16} aria-hidden className="mt-0.5 shrink-0 text-fg-3" /><div className="min-w-0"><dt className="text-caption text-fg-2">Local</dt><dd className="line-clamp-2 text-fg-1">{safeText(item.locationAddress) || 'Endereço não informado'}</dd></div></div>
        {responsible && <div className="sm:col-span-2 text-caption text-fg-2">Acompanhado por <span className="text-fg-1">{responsible}</span></div>}
      </dl>

      <ScheduleCompletionNotice schedule={item} />

      {failed ? <p className="text-sm text-danger">{item.status}{item.cancellationReason ? `: ${item.cancellationReason}` : ''}</p> : <ScheduleProgress status={item.status} />}
    </article>
  );
};
