import * as React from 'react';
import { Activity, ClipboardCheck, Phone, RotateCcw, Wrench } from 'lucide-react';
import type { Schedule, Technician } from '../../types';
import { Field, Input, Modal } from '../../components/ui';
import { formatBrl, toLocalISODate } from '../../utils/scheduleDates';

const TYPES = [
  { key: 'Instalação', icon: Wrench, tone: 'bg-info-soft text-info' },
  { key: 'Manutenção', icon: Activity, tone: 'bg-warning-soft text-warning' },
  { key: 'Retirada', icon: RotateCcw, tone: 'bg-danger-soft text-danger' },
  { key: 'Vistoria', icon: ClipboardCheck, tone: 'bg-purple-500/10 text-purple-700 dark:text-purple-300' },
] as const;

/** Resumo de leitura do técnico no período: agendamentos, concluídos e valor estimado. */
export function TechnicianStatsModal({ technician, schedules, onClose }: { technician: Technician; schedules: Schedule[]; onClose: () => void }) {
  const [start, setStart] = React.useState(() => { const d = new Date(); d.setDate(1); return toLocalISODate(d); });
  const [end, setEnd] = React.useState(() => toLocalISODate(new Date()));

  const mine = React.useMemo(() => schedules.filter(item => {
    if (item.technicianId !== technician.id) return false;
    const date = item.confirmedDate || item.preferredDate;
    return Boolean(date) && date >= start && date <= end;
  }), [schedules, technician.id, start, end]);

  const completed = mine.filter(item => item.status === 'Concluída');
  const active = mine.filter(item => !['Concluída', 'Cancelada', 'Frustrada'].includes(item.status));
  const rates = technician.serviceRates;
  const estimated = completed.reduce((sum, item) => {
    if (item.serviceType === 'Instalação') return sum + (rates?.installation || 0);
    if (item.serviceType === 'Manutenção') return sum + (rates?.maintenance || 0);
    if (item.serviceType === 'Retirada') return sum + (rates?.removal || 0);
    if (item.serviceType === 'Vistoria') return sum + (rates?.inspection || 0);
    return sum;
  }, 0);

  return (
    <Modal open onOpenChange={open => { if (!open) onClose(); }} size="xl" title={technician.name} description={<span className="inline-flex items-center gap-1"><Phone size={12} aria-hidden />{technician.phone}</span>}>
      <div className="space-y-5 overflow-y-auto p-6 pt-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Data inicial" htmlFor="stats-start"><Input id="stats-start" type="date" value={start} max={end} onChange={event => setStart(event.target.value)} /></Field>
          <Field label="Data final" htmlFor="stats-end"><Input id="stats-end" type="date" value={end} min={start} onChange={event => setEnd(event.target.value)} /></Field>
        </div>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[['Total', mine.length], ['A fazer', active.length], ['Concluídos', completed.length], ['Valor estimado', formatBrl(estimated)]].map(([label, value]) => (
            <div key={String(label)} className="rounded-2xl border border-line bg-surface-2 p-4 text-center">
              <dt className="m-eyebrow">{label}</dt>
              <dd className="mt-1 font-display text-xl font-black text-fg-1">{value}</dd>
            </div>
          ))}
        </dl>
        <div>
          <p className="m-eyebrow mb-3">Serviços no período</p>
          <ul className="space-y-2">
            {TYPES.map(({ key, icon: Icon, tone }) => (
              <li key={key} className="flex items-center justify-between rounded-xl border border-line bg-surface px-4 py-3">
                <span className="flex items-center gap-3 text-sm font-black uppercase text-fg-1"><span className={`flex h-8 w-8 items-center justify-center rounded-lg ${tone}`}><Icon size={16} aria-hidden /></span>{key}</span>
                <span className="font-display text-lg font-black tabular-nums text-fg-1">{mine.filter(item => item.serviceType === key).length}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Modal>
  );
}
