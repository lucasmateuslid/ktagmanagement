import React from 'react';
import { AlertTriangle, Gauge } from 'lucide-react';
import { conflictReasonsText, scheduleTime, zonedNow, type ScheduleBlock } from '@ktag/shared';
import type { Schedule } from '../../types';
import { cn } from '../../lib/utils';
import { buildDayModel, type CalendarData } from './dayModel';
import { RegionStrip } from './RegionStrip';
import { TechnicianGrid, type BlockRequest } from './TechnicianGrid';
import { WindowCards } from './WindowCards';
import { ZOOM_OPTIONS, type ZoomMinutes } from './layout';
import { PERIOD_LABEL } from './serviceStyle';
import type { DayColumn } from './dayModel';
import type { UnavailabilityPeriod } from '@ktag/shared';

interface OperationalDayViewProps {
  data: CalendarData;
  date: string;
  zoom: ZoomMinutes;
  onZoom: (zoom: ZoomMinutes) => void;
  restrictToOwnColumns: boolean;
  canManageBlocks: boolean;
  onSelect: (schedule: Schedule) => void;
  onBlock: (request: BlockRequest) => void;
  onDeleteBlock: (column: DayColumn, block: UnavailabilityPeriod) => void;
  blocks: ScheduleBlock[];
}

const Kpi: React.FC<{ label: string; value: React.ReactNode; tone?: string }> = ({ label, value, tone }) => (
  <div className="rounded-2xl bg-surface-2 p-3">
    <span className="text-2xs font-black uppercase tracking-widest text-fg-3">{label}</span>
    <b className={cn('mt-1 block font-display text-2xl font-black', tone || 'text-fg-1')}>{value}</b>
  </div>
);

/** Visão DIA da agenda operacional: inviáveis, KPIs, janelas, regiões e a grade técnico × horário. */
export const OperationalDayView: React.FC<OperationalDayViewProps> = ({ data, date, zoom, onZoom, restrictToOwnColumns, canManageBlocks, onSelect, onBlock, onDeleteBlock, blocks }) => {
  const { config } = data.context;
  const model = React.useMemo(() => buildDayModel(data, date, { onlyColumnsWithEvents: restrictToOwnColumns }), [data, date, restrictToOwnColumns]);
  const { availability, events, unfeasible, bookableWindows } = model;
  const today = zonedNow(data.nowMs, config.timezone);
  const nowMinute = date === today.date ? today.minute : null;
  const managed = data.spec.kind === 'managed';

  return (
    <div className="bg-surface">
      {unfeasible.length > 0 && (
        <section role="alert" className="m-4 rounded-2xl border border-red-300 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/30">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-red-500 p-2 text-white"><AlertTriangle size={18} aria-hidden /></div>
            <div className="min-w-0 flex-1">
              <h3 className="text-xs font-black uppercase tracking-widest text-red-700 dark:text-red-300">{unfeasible.length} {unfeasible.length === 1 ? 'agendamento inviável' : 'agendamentos inviáveis'} neste dia</h3>
              <p className="mt-1 text-2xs font-medium text-red-600/80 dark:text-red-300/80">Revise os conflitos antes de confirmar ou alterar a operação.</p>
              <div className="mt-3 space-y-2">
                {unfeasible.map(({ event, conflict }) => (
                  <button type="button" key={event.id} onClick={() => onSelect(event)} className="block min-h-10 w-full rounded-xl border border-red-200 bg-surface px-3 py-2 text-left dark:border-red-900">
                    <strong className="text-2xs font-black text-fg-1">{scheduleTime(event)} · {event.vehiclePlate} · {event.clientName || event.requesterName}</strong>
                    <span className="mt-1 block text-2xs font-bold text-red-600">Motivo: {conflictReasonsText(conflict.reasons)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="grid grid-cols-2 gap-2 border-b border-line p-4 sm:grid-cols-4 lg:grid-cols-8">
        <Kpi label="Capacidade hoje" value={availability.capacity.total} />
        <Kpi label="No calendário" value={events.length} tone="text-blue-600" />
        <Kpi label="Vagas ocupadas" value={availability.capacity.occupied} tone="text-blue-600" />
        <Kpi label="Disponíveis" value={availability.capacity.available} tone="text-emerald-600" />
        <Kpi label="Em risco" value={availability.capacity.atRisk} tone="text-warning" />
        {(['MORNING', 'AFTERNOON', 'NIGHT'] as const).map(period => (
          <div key={period} className="rounded-2xl border border-line p-3">
            <span className="text-2xs font-black uppercase tracking-widest text-fg-3">{PERIOD_LABEL[period]}</span>
            <b className="mt-1 block text-sm font-black text-fg-1">{availability.periods[period].occupied}/{availability.periods[period].total} ocupadas</b>
          </div>
        ))}
      </div>

      <WindowCards date={date} availability={availability} windows={bookableWindows} />

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <span className="flex items-center gap-2 text-2xs font-black uppercase tracking-widest text-fg-2"><Gauge size={14} aria-hidden /> Precisão por minuto</span>
        <div role="radiogroup" aria-label="Precisão da linha do tempo" className="flex rounded-xl bg-surface-2 p-1">
          {ZOOM_OPTIONS.map(value => (
            <button key={value} type="button" role="radio" aria-checked={zoom === value} onClick={() => onZoom(value)} className={cn('h-10 rounded-lg px-3 text-2xs font-black uppercase', zoom === value ? 'bg-surface text-fg-1 shadow' : 'text-fg-3 hover:text-fg-1')}>{value} min</button>
          ))}
        </div>
      </div>

      <RegionStrip availability={availability} windows={bookableWindows} />

      <TechnicianGrid
        model={model} config={config} technicians={data.technicians} managed={managed} zoom={zoom} nowMinute={nowMinute}
        canManageBlocks={canManageBlocks} storedBlocks={blocks} onSelect={onSelect} onBlock={onBlock} onDeleteBlock={onDeleteBlock}
      />
    </div>
  );
};
