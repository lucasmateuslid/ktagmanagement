import React from 'react';
import { Cpu, Wrench } from 'lucide-react';
import { KpiCard } from '../../../../components/ui';
import { formatBrl } from '../../../../utils/scheduleDates';

interface MonthData {
  installation: number; maintenance: number; removal: number; inspection: number;
  deviceTagOnly: number; deviceTrackerOnly: number; deviceCombo: number;
  totalRevenue: number; totalDisplacement: number; completed: number; scheduled: number;
  byTech: [string, number][]; byService: [string, number][];
}

const Ranked: React.FC<{ title: string; rows: [string, number][]; money?: boolean }> = ({ title, rows, money }) => (
  <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
    <h3 className="text-sm font-semibold text-fg-1">{title}</h3>
    {rows.length === 0 ? <p className="mt-3 text-sm text-fg-2">Sem dados no período.</p> : (
      <ul className="mt-3 divide-y divide-line">
        {rows.map(([name, value]) => (
          <li key={name} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="truncate text-fg-1">{name}</span><span className="tabular-nums text-fg-2">{money ? formatBrl(value) : value}</span></li>
        ))}
      </ul>
    )}
  </section>
);

/** Indicadores do período: serviços, dispositivos e valores por técnico e serviço. */
export const StatBlocks: React.FC<{ data: MonthData }> = ({ data }) => (
  <div className="space-y-6">
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <KpiCard label="Instalações" value={data.installation} icon={<Wrench size={18} aria-hidden />} />
      <KpiCard label="Manutenções" value={data.maintenance} icon={<Wrench size={18} aria-hidden />} />
      <KpiCard label="Retiradas" value={data.removal} icon={<Wrench size={18} aria-hidden />} />
      <KpiCard label="Vistorias" value={data.inspection} icon={<Wrench size={18} aria-hidden />} />
    </div>
    <div className="grid grid-cols-3 gap-4">
      <KpiCard label="Só rastreador" value={data.deviceTrackerOnly} icon={<Cpu size={18} aria-hidden />} />
      <KpiCard label="Rastreador e tag" value={data.deviceCombo} icon={<Cpu size={18} aria-hidden />} />
      <KpiCard label="Só tag" value={data.deviceTagOnly} icon={<Cpu size={18} aria-hidden />} />
    </div>
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
      <KpiCard label="Valor total no período" value={formatBrl(data.totalRevenue)} hint={`${data.completed + data.scheduled} serviços contabilizados`} />
      <KpiCard label="Deslocamento" value={formatBrl(data.totalDisplacement)} hint="Incluído no total" />
      <Ranked title="Por técnico" rows={data.byTech} money />
      <Ranked title="Por serviço" rows={data.byService} money />
    </div>
  </div>
);
