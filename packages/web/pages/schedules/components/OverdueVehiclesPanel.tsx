import React from 'react';
import { AlertTriangle, CarFront, CheckCircle2, ChevronRight, Clock3, UserRound } from 'lucide-react';
import { Schedule, Technician } from '../../../types';
import { cn } from '../../../lib/utils';
import { formatDuration } from '../../../utils/scheduleDates';
import type { DelayState } from '../utils/scheduleDomain';

interface OverdueVehiclesPanelProps {
  items: Array<{ schedule: Schedule; delay: DelayState }>;
  technicians: Technician[];
  active: boolean;
  onToggle: () => void;
  onOpen: (schedule: Schedule) => void;
}

const delayTone = (minutes: number) => {
  if (minutes >= 120) return 'border-red-500/40 bg-red-500/15';
  if (minutes >= 60) return 'border-orange-500/30 bg-orange-500/10';
  return 'border-yellow-500/30 bg-yellow-500/10';
};

/** Painel de veículos atrasados: resumo clicável (liga o filtro) e os quatro maiores atrasos. */
export const OverdueVehiclesPanel: React.FC<OverdueVehiclesPanelProps> = ({ items, technicians, active, onToggle, onOpen }) => {
  const technicianCount = new Set(items.map(item => item.schedule.technicianId).filter(Boolean)).size;
  const visibleItems = items.slice(0, 4);
  const remainingCount = Math.max(0, items.length - visibleItems.length);

  if (items.length === 0) {
    return (
      <div className="flex items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-700 dark:text-emerald-300" role="status">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15"><CheckCircle2 size={19} aria-hidden /></span>
          <div>
            <strong className="block text-2xs font-black uppercase tracking-widest">Operação no horário</strong>
            <span className="text-xs font-semibold opacity-80">Nenhum veículo em atraso neste momento.</span>
          </div>
        </div>
        <span className="hidden rounded-full bg-emerald-500/15 px-3 py-1 text-2xs font-black uppercase tracking-widest sm:inline">Tudo certo</span>
      </div>
    );
  }

  return (
    <section className={cn('overflow-hidden rounded-card-lg border transition-all duration-quick', active ? 'border-red-500 bg-red-600 text-white shadow-xl' : 'border-red-500/30 bg-red-500/5')}>
      <button
        type="button"
        aria-pressed={active}
        onClick={onToggle}
        className={cn('flex w-full items-center justify-between gap-4 p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 sm:p-5', active ? 'hover:bg-white/5' : 'hover:bg-red-500/10')}
      >
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <span className={cn('relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl', active ? 'bg-white/15 text-white' : 'bg-red-500/15 text-red-600 dark:text-red-300')}>
            <AlertTriangle size={21} aria-hidden />
            <span className={cn('absolute -right-1 -top-1 h-3 w-3 rounded-full border-2', active ? 'border-red-600 bg-white' : 'border-surface bg-red-600')} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <strong className={cn('text-xs font-black uppercase tracking-widest', active ? 'text-white' : 'text-red-700 dark:text-red-300')}>Veículos em atraso</strong>
              {active && <span className="rounded-full bg-white/15 px-2 py-1 text-2xs font-black uppercase tracking-widest">Filtro ativo</span>}
            </div>
            <p className={cn('mt-1 truncate text-xs font-semibold', active ? 'text-white/75' : 'text-fg-2')}>
              {items.length} OS aguardando início · {technicianCount} {technicianCount === 1 ? 'técnico afetado' : 'técnicos afetados'} · maior atraso {formatDuration(items[0].delay.overdueMinutes)}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <span className={cn('flex h-10 min-w-10 items-center justify-center rounded-2xl px-3 text-lg font-black', active ? 'bg-white text-red-600' : 'bg-red-600 text-white')}>{items.length}</span>
          <ChevronRight size={18} aria-hidden className={cn('transition-transform', active ? 'rotate-90 text-white' : 'text-red-400')} />
        </div>
      </button>

      <div className={cn('border-t p-3 sm:p-4', active ? 'border-white/15 bg-red-700/25' : 'border-red-500/20 bg-surface/60')}>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {visibleItems.map(({ schedule, delay }, index) => {
            const technician = technicians.find(item => item.id === schedule.technicianId);
            return (
              <button
                key={schedule.id}
                type="button"
                onClick={() => onOpen(schedule)}
                className={cn('group min-h-11 rounded-2xl border p-3 text-left transition-all duration-quick hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500', active ? 'border-white/20 bg-white/10 hover:bg-white/15' : delayTone(delay.overdueMinutes))}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-xl', active ? 'bg-white/15 text-white' : 'bg-surface text-red-600 shadow-sm')}><CarFront size={16} aria-hidden /></span>
                    <div className="min-w-0">
                      <span className={cn('block truncate font-display text-base font-black uppercase tracking-tight', active ? 'text-white' : 'text-fg-1')}>{schedule.vehiclePlate}</span>
                      <span className={cn('block truncate text-2xs font-bold uppercase tracking-wider', active ? 'text-white/60' : 'text-fg-2')}>{schedule.vehicleModel || schedule.serviceType}</span>
                    </div>
                  </div>
                  <span className={cn('shrink-0 rounded-lg px-2 py-1 text-2xs font-black uppercase', active ? 'bg-white text-red-600' : 'bg-red-600 text-white')}>#{index + 1}</span>
                </div>
                <div className={cn('mt-3 flex items-center justify-between gap-2 border-t pt-2', active ? 'border-white/15' : 'border-line')}>
                  <div className="min-w-0 space-y-1">
                    <span className={cn('flex items-center gap-1 text-2xs font-bold', active ? 'text-white/75' : 'text-fg-2')}><Clock3 size={11} aria-hidden /> Previsto {schedule.confirmedTime || schedule.preferredTime || '--:--'}</span>
                    <span className={cn('flex items-center gap-1 truncate text-2xs font-bold', active ? 'text-white/75' : 'text-fg-2')}><UserRound size={11} aria-hidden /> {technician?.name || 'Técnico não definido'}</span>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className={cn('block text-2xs font-black uppercase tracking-widest', active ? 'text-white/60' : 'text-red-500')}>Atrasado há</span>
                    <strong className={cn('text-sm font-black', active ? 'text-white' : 'text-red-600 dark:text-red-400')}>{formatDuration(delay.overdueMinutes)}</strong>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        <div className={cn('mt-3 flex flex-wrap items-center justify-between gap-2 text-2xs font-bold', active ? 'text-white/70' : 'text-fg-2')}>
          <span>{remainingCount > 0 ? `+ ${remainingCount} veículo${remainingCount > 1 ? 's' : ''} na lista filtrada` : 'Clique em um veículo para abrir os detalhes da OS.'}</span>
          <button type="button" onClick={onToggle} className={cn('min-h-10 rounded-lg px-3 py-1.5 font-black uppercase tracking-widest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500', active ? 'bg-white/15 text-white hover:bg-white/20' : 'bg-red-500/10 text-red-700 hover:bg-red-500/20 dark:text-red-300')}>
            {active ? 'Mostrar todos' : 'Ver somente atrasados'}
          </button>
        </div>
      </div>
    </section>
  );
};
