import React, { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3 } from 'lucide-react';
import {
  formatDuration, formatPercent, summarizeIncidents, type DurationUnit, type IncidentFilters, type SecurityIncident, type Share,
} from '@ktag/shared';
import { EmptyState, KpiCard, SectionHeader, SegmentedControl, Skeleton } from '../../components/ui';
import { getChartTheme, getTooltipItemStyle, getTooltipStyle } from '../../lib/chartTheme';
import { formatMoney, periodStart, type PeriodKey } from './incidentUtils';

interface Props {
  incidents: SecurityIncident[];
  companies: Array<{ id: string; name: string }>;
  loading: boolean;
}

const Bars: React.FC<{ items: Share[]; empty: string; format?: (item: Share) => string }> = ({ items, empty, format }) => {
  if (!items.length) return <p className="py-6 text-center text-caption text-fg-3">{empty}</p>;
  const max = Math.max(...items.map(item => item.count), 1);
  return (
    <ul className="space-y-3">
      {items.map(item => (
        <li key={item.key}>
          <div className="flex items-baseline justify-between gap-3 text-caption">
            <span className="min-w-0 truncate font-semibold text-fg-1">{item.label}</span>
            <span className="shrink-0 font-mono text-fg-2">{format ? format(item) : `${item.count} · ${formatPercent(item.pct)}`}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-pill bg-surface-2" role="presentation">
            <div className="h-full rounded-pill bg-accent" style={{ width: `${Math.max(3, (item.count / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
};

const Panel: React.FC<{ title: string; description?: string; children: React.ReactNode }> = ({ title, description, children }) => (
  <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6">
    <SectionHeader>{title}</SectionHeader>
    {description && <p className="mt-2 text-caption text-fg-3">{description}</p>}
    <div className="mt-5">{children}</div>
  </section>
);

export const StatsTab: React.FC<Props> = ({ incidents, companies, loading }) => {
  const [period, setPeriod] = useState<PeriodKey>('12m');
  const [type, setType] = useState<'all' | 'theft' | 'robbery'>('all');
  const [status, setStatus] = useState<'all' | 'open' | 'recovered' | 'lost'>('all');
  const [unit, setUnit] = useState<DurationUnit>('auto');

  const filters = useMemo<IncidentFilters>(() => ({
    from: periodStart(period),
    type: type === 'all' ? undefined : type,
    status: status === 'all' ? undefined : status,
  }), [period, type, status]);
  const summary = useMemo(() => summarizeIncidents(incidents, { companies }, filters), [incidents, companies, filters]);
  const theme = getChartTheme();
  const { kpis, recovery } = summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl<PeriodKey> aria-label="Período" className="w-fit [&_button]:whitespace-nowrap [&_button]:px-3" value={period} onChange={setPeriod}
          options={[{ value: '30d', label: '30 d' }, { value: '90d', label: '90 d' }, { value: '12m', label: '12 m' }, { value: 'all', label: 'Tudo' }]} />
        <SegmentedControl<typeof type> aria-label="Tipo de ocorrência" className="w-fit [&_button]:whitespace-nowrap [&_button]:px-3" value={type} onChange={setType}
          options={[{ value: 'all', label: 'Todos' }, { value: 'theft', label: 'Furto' }, { value: 'robbery', label: 'Roubo' }]} />
        <SegmentedControl<typeof status> aria-label="Situação" className="w-fit [&_button]:whitespace-nowrap [&_button]:px-3" value={status} onChange={setStatus}
          options={[{ value: 'all', label: 'Todas' }, { value: 'open', label: 'Abertas' }, { value: 'recovered', label: 'Recup.' }, { value: 'lost', label: 'Perdas' }]} />
        <SegmentedControl<DurationUnit> aria-label="Unidade de tempo" className="w-fit [&_button]:whitespace-nowrap [&_button]:px-3" value={unit} onChange={setUnit}
          options={[{ value: 'auto', label: 'Auto' }, { value: 'hours', label: 'Horas' }, { value: 'days', label: 'Dias' }]} />
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-32" />)}</div>
      ) : summary.total === 0 ? (
        <EmptyState icon={<BarChart3 size={22} aria-hidden />} title="Sem ocorrências no período" description="Altere os filtros para ver os indicadores." />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard className="p-6"><span className="text-caption text-fg-2">Ocorrências</span><p className="mt-4 font-display text-4xl font-semibold text-fg-1">{summary.total}</p>
              <p className="mt-1 text-caption text-fg-2">{summary.byType[0].count} furtos · {summary.byType[1].count} roubos · {kpis.open.count} em aberto{summary.cancelled ? ` · ${summary.cancelled} cancelada(s) fora da conta` : ''}</p></KpiCard>
            <KpiCard className="p-6"><span className="text-caption text-fg-2">Taxa de recuperação</span><p className="mt-4 font-display text-4xl font-semibold text-fg-1">{formatPercent(kpis.recoveryRateByCount)}</p>
              <p className="mt-1 text-caption text-fg-2">Por valor: {formatPercent(kpis.recoveryRateByValue)}</p></KpiCard>
            <KpiCard className="p-6"><span className="text-caption text-fg-2">Tempo médio de recuperação</span><p className="mt-4 font-display text-4xl font-semibold text-fg-1">{formatDuration(recovery.meanMs, unit)}</p>
              <p className="mt-1 text-caption text-fg-2">Mediana {formatDuration(recovery.medianMs, unit)} · amostra {recovery.sample}{recovery.excluded ? ` (${recovery.excluded} sem data coerente)` : ''}</p></KpiCard>
            <KpiCard className="p-6"><span className="text-caption text-fg-2">Prejuízo consumado</span><p className="mt-4 font-display text-4xl font-semibold text-fg-1">{formatMoney(kpis.lost.value)}</p>
              <p className="mt-1 text-caption text-fg-2">{kpis.lost.count} perda(s) total · {formatMoney(kpis.recovered.value)} recuperados</p></KpiCard>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Panel title="Tendência mensal" description="Ocorrências registradas e quantas foram recuperadas.">
              <div className="h-64" role="img" aria-label="Gráfico de ocorrências por mês">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.trend} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={theme.border} vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: theme.contentMuted, fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fill: theme.contentMuted, fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={getTooltipStyle()} itemStyle={getTooltipItemStyle()} cursor={{ fill: theme.surfaceMuted }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="count" name="Ocorrências" fill={theme.brand} radius={[6, 6, 0, 0]} />
                    <Bar dataKey="recovered" name="Recuperadas" fill={theme.success} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Tempo até a recuperação" description="Distribuição dos casos recuperados com datas coerentes.">
              <Bars items={recovery.buckets} empty="Nenhum caso recuperado com data coerente." />
              <p className="mt-4 text-caption text-fg-3">
                Furto: {formatDuration(recovery.byType.theft.meanMs, unit)} ({recovery.byType.theft.sample}) · Roubo: {formatDuration(recovery.byType.robbery.meanMs, unit)} ({recovery.byType.robbery.sample})
              </p>
            </Panel>

            <Panel title="Furto × Roubo" description="Como as ocorrências se dividem por tipo.">
              <Bars items={summary.byType} empty="Sem ocorrências neste filtro." />
            </Panel>

            <Panel title="Situação dos casos" description={`Em aberto: ${formatMoney(kpis.open.value)} · Recuperado: ${formatMoney(kpis.recovered.value)} · Perda total: ${formatMoney(kpis.lost.value)}`}>
              <Bars items={summary.byStatus} empty="Sem ocorrências neste filtro." />
            </Panel>

            <Panel title="Por filial / regional" description="Quantidade, taxa de recuperação e tempo médio.">
              <ul className="space-y-4">
                {summary.byCompany.map(company => (
                  <li key={company.key} className="rounded-xl border border-line bg-surface-2 p-4">
                    <div className="flex items-baseline justify-between gap-3"><span className="truncate font-bold text-fg-1">{company.label}</span><span className="font-mono text-caption text-fg-2">{company.count}</span></div>
                    <p className="mt-1 text-caption text-fg-2">{company.open} abertas · {company.recovered} recuperadas · {company.lost} perdas · taxa {formatPercent(company.recoveryRate)} · tempo {formatDuration(company.meanRecoveryMs, unit)}</p>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title="Bairros com mais ocorrências" description={`Endereço identificado em ${formatPercent(summary.neighborhoodCoverage)} dos casos.`}>
              <Bars items={summary.neighborhoods} empty="Nenhum bairro identificado nos endereços." format={item => String(item.count)} />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
};
