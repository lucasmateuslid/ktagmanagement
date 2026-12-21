import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Clock, RefreshCw, ShieldCheck, Timer, TrendingDown } from 'lucide-react';
import { formatDuration, summarizeIncidents, recoveryDurationMs, type DurationUnit, type SecurityIncident } from '@ktag/shared';
import { Badge, Button, EmptyState, KpiCard, Pagination, SearchBar, SectionHeader, SegmentedControl, Skeleton } from '../../components/ui';
import {
  daysSince, formatDateTime, formatMoney, incidentStatusMeta, incidentTypeLabel, matchesSearch, periodStart, urgencyOf, type PeriodKey,
} from './incidentUtils';

type HistoryFilter = 'all' | 'recovered' | 'lost' | 'cancelled';
const PAGE_SIZE = 20;

interface Props {
  incidents: SecurityIncident[];
  companies: Array<{ id: string; name: string }>;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  onReload: () => void;
}

export const IncidentsTab: React.FC<Props> = ({ incidents, companies, loading, refreshing, error, onReload }) => {
  const navigate = useNavigate();
  const [unit, setUnit] = useState<DurationUnit>('auto');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [period, setPeriod] = useState<PeriodKey>('all');
  const [page, setPage] = useState(1);

  const summary = useMemo(() => summarizeIncidents(incidents, { companies }), [incidents, companies]);
  const open = useMemo(
    () => incidents.filter(item => item.status === 'open' && matchesSearch(item, search)).sort((a, b) => a.timestamp - b.timestamp),
    [incidents, search],
  );

  const history = useMemo(() => {
    const from = periodStart(period);
    return incidents
      .filter(item => item.status !== 'open')
      .filter(item => filter === 'all' || item.status === filter)
      .filter(item => from === undefined || (item.recoveredAt ?? item.lostAt ?? item.cancelledAt ?? item.timestamp) >= from)
      .filter(item => matchesSearch(item, search))
      .sort((a, b) => (b.recoveredAt ?? b.lostAt ?? b.cancelledAt ?? b.updatedAt) - (a.recoveredAt ?? a.lostAt ?? a.cancelledAt ?? a.updatedAt));
  }, [incidents, filter, period, search]);

  const pageCount = Math.max(1, Math.ceil(history.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const rows = history.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const { kpis, recovery } = summary;
  const open_ = (id: string) => navigate(`/security/incidents/${id}`);

  if (error) {
    return (
      <EmptyState
        icon={<ShieldCheck size={22} aria-hidden />}
        title="Não foi possível carregar as ocorrências"
        description={error}
        action={<Button onClick={onReload}>Tentar novamente</Button>}
      />
    );
  }

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard className="p-6">
          <div className="flex items-start justify-between"><span className="text-caption text-fg-2">Em aberto</span><Clock size={18} className="text-primary-500" aria-hidden /></div>
          {loading ? <Skeleton className="mt-4 h-10 w-24" /> : <p className="mt-4 font-display text-4xl font-semibold text-fg-1">{kpis.open.count}</p>}
          <p className="mt-1 text-caption text-fg-2">{formatMoney(kpis.open.value)} ainda em risco</p>
        </KpiCard>
        <KpiCard className="p-6">
          <div className="flex items-start justify-between"><span className="text-caption text-fg-2">Recuperados</span><CheckCircle2 size={18} className="text-success" aria-hidden /></div>
          {loading ? <Skeleton className="mt-4 h-10 w-24" /> : <p className="mt-4 font-display text-4xl font-semibold text-fg-1">{kpis.recovered.count}</p>}
          <p className="mt-1 text-caption text-fg-2">{formatMoney(kpis.recovered.value)} salvos · taxa {kpis.recoveryRateByCount === null ? '—' : `${kpis.recoveryRateByCount.toFixed(1).replace('.', ',')}%`}</p>
        </KpiCard>
        <KpiCard className="p-6">
          <div className="flex items-start justify-between"><span className="text-caption text-fg-2">Perda total</span><TrendingDown size={18} className="text-danger" aria-hidden /></div>
          {loading ? <Skeleton className="mt-4 h-10 w-24" /> : <p className="mt-4 font-display text-4xl font-semibold text-fg-1">{kpis.lost.count}</p>}
          <p className="mt-1 text-caption text-fg-2">{formatMoney(kpis.lost.value)} de prejuízo</p>
        </KpiCard>
        <KpiCard className="p-6">
          <div className="flex items-start justify-between"><span className="text-caption text-fg-2">Tempo médio de recuperação</span><Timer size={18} className="text-info" aria-hidden /></div>
          {loading ? <Skeleton className="mt-4 h-10 w-32" /> : <p className="mt-4 font-display text-4xl font-semibold text-fg-1">{formatDuration(recovery.meanMs, unit)}</p>}
          <p className="mt-1 text-caption text-fg-2">Mediana {formatDuration(recovery.medianMs, unit)} · {recovery.sample} {recovery.sample === 1 ? 'caso' : 'casos'}</p>
          <SegmentedControl<DurationUnit>
            aria-label="Unidade do tempo médio"
            className="mt-4" value={unit} onChange={setUnit}
            options={[{ value: 'auto', label: 'Auto' }, { value: 'hours', label: 'Horas' }, { value: 'days', label: 'Dias' }]}
          />
        </KpiCard>
      </div>

      <SearchBar
        sticky={false}
        value={search}
        onChange={value => { setSearch(value); setPage(1); }}
        placeholder="Placa, modelo, cliente ou B.O."
        actions={<Button variant="ghost" size="icon" aria-label="Atualizar ocorrências" onClick={onReload} disabled={refreshing}><RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} aria-hidden /></Button>}
      />

      <section aria-labelledby="active-incidents">
        <SectionHeader variant="danger" id="active-incidents">Ocorrências ativas ({open.length})</SectionHeader>
        <div className="mt-4">
          {loading ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map(i => <Skeleton key={i} className="h-40 rounded-2xl" />)}</div>
          ) : open.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck size={22} className="text-success" aria-hidden />}
              title="Frota em segurança"
              description={search ? 'Nenhuma ocorrência ativa corresponde à busca.' : 'Nenhum veículo em alerta no momento.'}
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {open.map(item => {
                const urgency = urgencyOf(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => open_(item.id)}
                    className="rounded-2xl border border-line bg-surface p-5 text-left shadow-sm transition-colors hover:border-danger/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="font-mono text-xl font-semibold tracking-wide text-fg-1">{item.vehiclePlate}</span>
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Badge tone="red">{incidentTypeLabel(item.type)}</Badge>
                        {urgency && <Badge tone={urgency.tone}>{urgency.label}</Badge>}
                      </div>
                    </div>
                    <p className="mt-1 truncate text-caption text-fg-2">{item.vehicleModel || 'Modelo não informado'}</p>
                    {item.clientName && <p className="truncate text-caption text-fg-3">{item.clientName}</p>}
                    <dl className="mt-4 grid grid-cols-2 gap-3">
                      <div><dt className="text-caption text-fg-2">Aberto há</dt><dd className="mt-1 text-sm font-bold text-fg-1">{daysSince(item.timestamp)} d</dd></div>
                      <div><dt className="text-caption text-fg-2">Sinistrado</dt><dd className="mt-1 text-sm font-bold text-fg-1">{formatMoney(item.stolenValue)}</dd></div>
                    </dl>
                    <p className="mt-3 truncate text-caption text-fg-3">{item.occurrenceLocation?.address || item.location?.address || 'Local não informado'}</p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="incident-history" className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <SectionHeader variant="neutral" id="incident-history">Histórico ({history.length})</SectionHeader>
          <div className="flex flex-wrap gap-2">
            <SegmentedControl<HistoryFilter>
              aria-label="Filtrar histórico por situação" className="w-fit [&_button]:whitespace-nowrap [&_button]:px-3" value={filter} onChange={value => { setFilter(value); setPage(1); }}
              options={[{ value: 'all', label: 'Todos' }, { value: 'recovered', label: 'Recuperados' }, { value: 'lost', label: 'Perdas' }, { value: 'cancelled', label: 'Cancelados' }]}
            />
            <SegmentedControl<PeriodKey>
              aria-label="Filtrar histórico por período" className="w-fit [&_button]:whitespace-nowrap [&_button]:px-3" value={period} onChange={value => { setPeriod(value); setPage(1); }}
              options={[{ value: '30d', label: '30 d' }, { value: '90d', label: '90 d' }, { value: '12m', label: '12 m' }, { value: 'all', label: 'Tudo' }]}
            />
          </div>
        </div>

        {loading ? <Skeleton className="h-64 rounded-2xl" /> : rows.length === 0 ? (
          <EmptyState icon={<ShieldCheck size={22} aria-hidden />} title="Nenhum registro no histórico" description="Ajuste os filtros ou o período para ver ocorrências encerradas." />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
            <table className="w-full min-w-[56rem] text-left">
              <caption className="sr-only">Histórico de ocorrências encerradas</caption>
              <thead className="bg-surface-2">
                <tr>{['Veículo', 'Tipo / B.O.', 'Sinistrado', 'Tempo até recuperar', 'Encerrado em', 'Situação'].map(head => (
                  <th key={head} scope="col" className="px-4 py-3 text-caption font-medium text-fg-2">{head}</th>
                ))}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(item => {
                  const meta = incidentStatusMeta(item.status);
                  const closedAt = item.recoveredAt ?? item.lostAt ?? item.cancelledAt;
                  return (
                    <tr key={item.id} className="hover:bg-surface-2">
                      <td className="px-4 py-3">
                        <button type="button" onClick={() => open_(item.id)} className="rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500">
                          <span className="block font-mono text-sm font-semibold tracking-wide text-fg-1">{item.vehiclePlate}</span>
                          <span className="block max-w-56 truncate text-caption text-fg-2">{item.vehicleModel}</span>
                        </button>
                      </td>
                      <td className="px-4 py-3 text-caption text-fg-2"><span className="block font-semibold text-fg-1">{incidentTypeLabel(item.type)}</span>B.O. {item.policeReport || '—'}</td>
                      <td className="px-4 py-3 text-sm font-bold text-fg-1">
                        {formatMoney(item.stolenValue)}
                        {item.status === 'recovered' && <span className="block text-caption font-semibold text-success">{formatMoney(item.recoveredValue)} recuperado</span>}
                      </td>
                      <td className="px-4 py-3 text-sm font-bold text-fg-1">{formatDuration(recoveryDurationMs(item), unit)}</td>
                      <td className="px-4 py-3 font-mono text-caption text-fg-2">{formatDateTime(closedAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Badge tone={meta.tone}>{meta.label}</Badge>
                          <Button variant="link" onClick={() => open_(item.id)} aria-label={`Abrir ocorrência ${item.vehiclePlate}`}>Abrir</Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {history.length > PAGE_SIZE && (
          <Pagination
            summary={`${(currentPage - 1) * PAGE_SIZE + 1}–${Math.min(currentPage * PAGE_SIZE, history.length)} de ${history.length}`}
            page={currentPage} pageCount={pageCount}
            onPrevious={() => setPage(Math.max(1, currentPage - 1))} onNext={() => setPage(Math.min(pageCount, currentPage + 1))} onFirst={() => setPage(1)}
          />
        )}
      </section>
    </div>
  );
};
