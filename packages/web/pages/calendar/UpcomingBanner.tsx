import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { Technician } from '../../types';
import type { UpcomingSchedule } from './upcoming';

/** Aviso de serviços que começam em menos de 1 h (fuso da empresa). */
export const UpcomingBanner: React.FC<{ items: UpcomingSchedule[]; technicians: Technician[]; onOpen: (schedule: UpcomingSchedule['schedule']) => void }> = ({ items, technicians, onOpen }) => {
  if (!items.length) return null;
  return (
    <section role="status" className="rounded-3xl border-2 border-red-500/20 bg-red-500/10 p-4 shadow-sm md:p-5">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-500 text-white"><AlertTriangle size={20} aria-hidden /></div>
        <div className="min-w-0">
          <h3 className="font-display text-lg font-black uppercase tracking-tight text-red-500">Serviços próximos (menos de 1h)</h3>
          <p className="text-2xs font-bold uppercase tracking-widest text-red-500/80">Atenção: acompanhe os deslocamentos dos técnicos</p>
        </div>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-1 custom-scrollbar">
        {items.map(({ schedule, minutesToStart }) => (
          <button key={schedule.id} type="button" onClick={() => onOpen(schedule)} className="min-w-72 max-w-80 flex-1 rounded-xl border border-red-200 bg-surface p-4 text-left shadow-sm transition-colors hover:border-red-500/50 dark:border-red-900/50">
            <span className="mb-3 flex items-start justify-between">
              <span className="rounded bg-red-500/10 px-2 py-1 text-2xs font-black uppercase tracking-widest text-red-500">Em {Math.ceil(minutesToStart)} min</span>
              <span className="rounded bg-surface-2 px-2 py-1 font-mono text-xs font-bold text-fg-2">{schedule.confirmedTime}</span>
            </span>
            <span className="mb-2 block truncate text-sm font-black uppercase tracking-tight text-fg-1">{schedule.serviceType} - {schedule.vehiclePlate}</span>
            <span className="block truncate text-2xs font-bold uppercase tracking-wider text-fg-2"><span className="text-fg-3">Técnico:</span> {technicians.find(item => item.id === schedule.technicianId)?.name || 'N/A'}</span>
            <span className="mt-1 block truncate text-2xs font-bold uppercase tracking-wider text-fg-2"><span className="text-fg-3">Solicitante:</span> {schedule.requesterName}</span>
          </button>
        ))}
      </div>
    </section>
  );
};
