import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  Activity, AlertTriangle, Building2, Calendar, CarFront, HandCoins, Hourglass, ShoppingCart, Tag as TagIcon, TrendingUp, Users, Wrench,
  type LucideIcon,
} from 'lucide-react';
import { SectionHeader, Skeleton } from '../../../components/ui';
import { cn } from '../../../lib/utils';
import type { AppSettings, Company, Schedule, Tag, Technician, Vehicle, VehicleCategory } from '../../../types';
import { useChartColors } from '../hooks/useChartColors';
import {
  calculateCategoryStats, calculateCompanyDistribution, calculateGrowthTrend, calculateOwnershipStats, calculateRecentActivations,
  calculateServiceHistory, calculateServiceTypes, calculateStockPrediction, calculateStockStatus, calculateTagHistory,
  calculateTopRequesters, calculateTopTechnicians, oldestUncommunicativeVehicles,
} from '../utils/dashboardCalculations';
import { blockReadiness, kpiValueText, type OverviewBlock, type Readiness, type SourceStatuses } from '../utils/overviewReadiness';

export interface AnalyticsData {
  tags: Tag[];
  vehicles: Vehicle[];
  companies: Company[];
  categories: VehicleCategory[];
  schedules: Schedule[];
  technicians: Technician[];
  settings: AppSettings | null;
  now: number;
  /** Com permissão do Guardião, a lista de "sem comunicar" abre a ficha dele; sem, abre o mapa. */
  canGuardian: boolean;
  statuses: SourceStatuses;
}

/** Cartão de gráfico: carregando vira Skeleton e falha diz que não carregou (nunca um gráfico vazio). */
function ChartCard({ title, icon: Icon, readiness, className, children }: {
  title: string; icon: LucideIcon; readiness: Readiness; className?: string; children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className={cn('m-card flex h-72 min-w-0 flex-col', className)}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="m-eyebrow">{title}</p>
        <Icon size={16} aria-hidden className="shrink-0 text-fg-3" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        {readiness === 'loading' ? <Skeleton className="h-full w-full" rounded="2xl" />
          : readiness === 'failed' ? (
            <p role="status" className="flex flex-1 items-center justify-center gap-2 px-4 text-center text-sm text-fg-2">
              <AlertTriangle size={16} aria-hidden className="shrink-0 text-warning" />Não foi possível carregar estes dados.
            </p>
          ) : children}
      </div>
    </section>
  );
}

/** Cartão com um número grande: "—" se a fonte falhou, Skeleton enquanto carrega. */
function BigNumber({ value, readiness, className }: { value: number; readiness: Readiness; className?: string }) {
  const text = kpiValueText(readiness, value);
  return text === null
    ? <Skeleton h="h-12" w="w-24" rounded="md" />
    : <p className={cn('font-display text-5xl font-black tracking-tight tabular-nums text-fg-1', className)}>{text}</p>;
}

function RankedList({ items, unit, empty }: { items: Array<{ name: string; total: number }>; unit: string; empty: string }) {
  if (items.length === 0) return <p className="py-4 text-center text-sm text-fg-2">{empty}</p>;
  return (
    <ol className="space-y-2">
      {items.slice(0, 4).map((item, index) => (
        <li key={`${item.name}-${index}`} className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-3 py-2">
          <span className="flex min-w-0 items-center gap-3">
            <span aria-hidden className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-2xs font-black', index === 0 ? 'bg-accent text-fg-on-accent' : 'bg-line text-fg-2')}>{index + 1}</span>
            <span className="truncate text-xs font-bold uppercase text-fg-1">{item.name}</span>
          </span>
          <span className="shrink-0 text-xs font-black tabular-nums text-fg-1">{item.total.toLocaleString('pt-BR')} <span className="font-bold text-fg-3">{unit}</span></span>
        </li>
      ))}
    </ol>
  );
}

/** Legenda em texto (com a contagem), para o gráfico não depender só da cor. */
function TextLegend({ items }: { items: Array<{ label: string; value: number; color: string }> }) {
  return (
    <ul className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-1 text-caption text-fg-2" aria-label="Legenda">
      {items.map(item => (
        <li key={item.label} className="flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
          {item.label}: <strong className="tabular-nums text-fg-1">{item.value.toLocaleString('pt-BR')}</strong>
        </li>
      ))}
    </ul>
  );
}

/** Nome no eixo: inteiro quando cabe, com reticências quando não (o tooltip mostra o nome completo). */
const shortLabel = (value: string) => (value.length > 18 ? `${value.slice(0, 17)}…` : value);

/** Todos os gráficos de "Veículos e equipamentos" e "Serviços e métricas". Só é montado com a seção aberta. */
export function AnalyticsCharts({ tags, vehicles, companies, categories, schedules, technicians, settings, now, canGuardian, statuses }: AnalyticsData) {
  const { theme, palette, tooltip, tooltipItem } = useChartColors();
  const ready = (block: OverviewBlock) => blockReadiness(block, statuses);

  const unlinkedCount = useMemo(() => {
    const assigned = new Set(vehicles.map(v => v.tagId).filter(Boolean));
    return tags.filter(tag => !assigned.has(tag.id)).length;
  }, [tags, vehicles]);
  const tagHistory = useMemo(() => calculateTagHistory(tags), [tags]);
  const companyChart = useMemo(() => calculateCompanyDistribution(vehicles, companies), [vehicles, companies]);
  const growth = useMemo(() => calculateGrowthTrend(vehicles), [vehicles]);
  const ownership = useMemo(() => calculateOwnershipStats(vehicles), [vehicles]);
  const categoryStats = useMemo(() => calculateCategoryStats(vehicles, categories), [vehicles, categories]);
  const activations = useMemo(() => calculateRecentActivations(tags, new Date(now)), [tags, now]);
  const noCommunication = useMemo(() => oldestUncommunicativeVehicles(vehicles, now), [vehicles, now]);
  const stockInfo = useMemo(() => calculateStockStatus(unlinkedCount, settings), [unlinkedCount, settings]);
  const stockPrediction = useMemo(() => calculateStockPrediction(schedules, unlinkedCount), [schedules, unlinkedCount]);
  const topRequesters = useMemo(() => calculateTopRequesters(schedules), [schedules]);
  const topTechnicians = useMemo(() => calculateTopTechnicians(schedules, technicians), [schedules, technicians]);
  const serviceTypes = useMemo(() => calculateServiceTypes(schedules), [schedules]);
  const serviceHistory = useMemo(() => calculateServiceHistory(schedules), [schedules]);

  const activeTags = tags.filter(tag => tag.isActivated || tag.firstCommunicationAt).length;
  const inactiveTags = tags.length - activeTags;
  const leased = ownership.find(item => item.name === 'Comodato')?.value ?? 0;
  const purchased = ownership.find(item => item.name === 'Adquirido')?.value ?? 0;
  const ownershipColors = [theme.brand, palette[1]];
  const axisTick = { fill: theme.contentMuted, fontSize: 11 };
  const gridStroke = { stroke: theme.border, strokeOpacity: 0.5 };
  const stockTone = stockInfo.status === 'critical' ? 'text-danger' : stockInfo.status === 'low' ? 'text-warning' : 'text-fg-2';
  const stockBar = stockInfo.status === 'critical' ? 'bg-danger' : stockInfo.status === 'low' ? 'bg-warning' : 'bg-success';
  const stockLabel = stockInfo.status === 'critical' ? 'Estoque crítico' : stockInfo.status === 'low' ? 'Nível baixo' : 'Estoque confortável';
  const stockReadiness = ready('stock');

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <SectionHeader variant="neutral">Veículos e equipamentos</SectionHeader>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <section aria-label="Total de equipamentos" className="m-card relative flex h-72 min-w-0 flex-col justify-between overflow-hidden">
            <div className="relative z-10 flex items-start justify-between gap-3">
              <div>
                <p className="m-eyebrow">Total de equipamentos</p>
                <div className="mt-2"><BigNumber value={tags.length} readiness={ready('tagsTotal')} /></div>
              </div>
              <TagIcon size={20} aria-hidden className="shrink-0 text-fg-3" />
            </div>
            {ready('tagsTotal') === 'ready' && (
              <div className="pointer-events-none h-32 opacity-40" aria-hidden>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={tagHistory}>
                    <defs>
                      <linearGradient id="gradTags" x1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={theme.brand} stopOpacity={0.5} />
                        <stop offset="100%" stopColor={theme.brand} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <Area type="monotone" dataKey="total" stroke={theme.brand} strokeWidth={3} fill="url(#gradTags)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <ChartCard title="Ativas x inativas" icon={TagIcon} readiness={ready('activeTags')}>
            <div className="min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={[{ name: 'Ativas', value: activeTags }, { name: 'Inativas', value: inactiveTags }]} dataKey="value" innerRadius={55} outerRadius={72} stroke="none">
                    <Cell fill={theme.info} />
                    <Cell fill={theme.warning} />
                  </Pie>
                  <Tooltip contentStyle={tooltip} itemStyle={tooltipItem} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <TextLegend items={[{ label: 'Ativas', value: activeTags, color: theme.info }, { label: 'Inativas', value: inactiveTags, color: theme.warning }]} />
          </ChartCard>

          <section aria-label="Total de veículos" className="m-card flex h-72 min-w-0 flex-col">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="m-eyebrow">Total de veículos</p>
                <div className="mt-2"><BigNumber value={vehicles.length} readiness={ready('vehiclesTotal')} /></div>
              </div>
              <CarFront size={20} aria-hidden className="shrink-0 text-fg-3" />
            </div>
            <div className="mt-4 grid flex-1 grid-cols-2 content-start gap-3">
              {ready('categories') === 'ready' && categoryStats.map(category => {
                const Icon = category.icon;
                return (
                  <div key={category.name} className="flex min-w-0 items-center gap-3 rounded-xl border border-line bg-surface-2 p-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface text-fg-3"><Icon size={14} aria-hidden /></span>
                    <div className="min-w-0">
                      <p className="truncate text-2xs font-black uppercase text-fg-3">{category.name}</p>
                      <p className="text-lg font-black leading-none tabular-nums text-fg-1">{category.count.toLocaleString('pt-BR')}</p>
                    </div>
                  </div>
                );
              })}
              {ready('categories') === 'failed' && <p role="status" className="col-span-2 text-sm text-fg-2">Não foi possível carregar as categorias.</p>}
            </div>
          </section>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <ChartCard title="Ativações (últimos 7 dias)" icon={Activity} readiness={ready('activations')} className="lg:col-span-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activations}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" {...gridStroke} />
                <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: theme.surfaceMuted }} contentStyle={tooltip} itemStyle={tooltipItem} />
                <Bar dataKey="total" name="Ativações" fill={theme.info} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <section aria-label="Estoque" className="m-card flex h-72 min-w-0 flex-col justify-between">
            <div className="flex items-start justify-between gap-3">
              <p className="m-eyebrow">Estoque</p>
              <ShoppingCart size={20} aria-hidden className="shrink-0 text-fg-3" />
            </div>
            <div className="flex flex-col gap-1">
              <BigNumber value={unlinkedCount} readiness={stockReadiness} className="leading-none" />
              {stockReadiness === 'ready'
                ? <p className={cn('text-label-sm font-black uppercase', stockTone)}>{stockLabel}</p>
                : stockReadiness === 'failed' && <p className="text-label-sm uppercase text-fg-2">Não foi possível carregar</p>}
            </div>
            {stockReadiness === 'ready' && (
              <div className="space-y-3">
                <p className="flex items-center gap-2 text-label-sm font-black uppercase text-fg-3">
                  <Hourglass size={14} aria-hidden />Duração estimada: <span className="text-fg-1">{stockPrediction.label}</span>
                </p>
                <div className="h-1.5 w-full overflow-hidden rounded-pill bg-surface-2" role="progressbar" aria-label="Estoque disponível, em relação a 100 unidades" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, unlinkedCount)}>
                  <div className={cn('h-full transition-[width] duration-fast', stockBar)} style={{ width: `${Math.min(100, unlinkedCount)}%` }} />
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <ChartCard title="Modelo de contrato" icon={HandCoins} readiness={ready('ownership')}>
            <div className="relative min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={ownership} innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value" stroke="none">
                    {ownership.map((entry, index) => <Cell key={entry.name} fill={ownershipColors[index % ownershipColors.length]} />)}
                  </Pie>
                  <Tooltip contentStyle={tooltip} itemStyle={tooltipItem} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-3xl font-black tabular-nums text-fg-1">{(purchased + leased).toLocaleString('pt-BR')}</span>
                <span className="text-2xs font-black uppercase text-fg-3">Ativos</span>
              </div>
            </div>
            <TextLegend items={ownership.map((item, index) => ({ label: item.name, value: item.value, color: ownershipColors[index % ownershipColors.length] }))} />
          </ChartCard>

          <ChartCard title="Crescimento operacional (6 meses)" icon={TrendingUp} readiness={ready('growth')} className="lg:col-span-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={growth}>
                <defs>
                  <linearGradient id="gradTrend" x1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={theme.brand} stopOpacity={0.2} />
                    <stop offset="100%" stopColor={theme.brand} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} {...gridStroke} />
                <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} dy={10} />
                <Tooltip contentStyle={tooltip} itemStyle={tooltipItem} cursor={{ stroke: theme.border }} labelStyle={{ color: theme.content }} />
                <Area type="monotone" dataKey=" entradas" name="Entradas" stroke={theme.brand} strokeWidth={3} fill="url(#gradTrend)" />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ChartCard title="Veículos por regional (top 5)" icon={Building2} readiness={ready('regionals')}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={companyChart} layout="vertical" margin={{ left: 0, right: 30 }}>
                <XAxis type="number" hide />
                <YAxis dataKey="fullName" type="category" width={130} tickFormatter={shortLabel} tick={axisTick} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'transparent' }} contentStyle={tooltip} itemStyle={tooltipItem} labelStyle={{ color: theme.content }} />
                <Bar dataKey="contador" name="Veículos" radius={[0, 4, 4, 0]} barSize={20}>
                  {companyChart.map((entry, index) => <Cell key={entry.fullName} fill={index === 0 ? theme.brand : palette[1]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Sem comunicar há mais de 36 h (top 5)" icon={AlertTriangle} readiness={ready('noCommunication')}>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
              {noCommunication.length ? noCommunication.map(({ vehicle, timestamp }) => (
                <Link
                  key={vehicle.id}
                  to={canGuardian ? `/guardian/${encodeURIComponent(vehicle.id)}` : `/map?tagId=${encodeURIComponent(vehicle.trackerId ? `tracker:${vehicle.trackerId}` : vehicle.tagId || '')}`}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2 hover:bg-line"
                >
                  <span className="min-w-0">
                    <span className="block font-mono text-xs font-bold uppercase text-fg-1">{vehicle.plate}</span>
                    <span className="block truncate text-caption text-fg-3">{vehicle.model}</span>
                  </span>
                  <span className="shrink-0 rounded-md bg-danger-soft px-2 py-1 text-caption font-bold text-danger">
                    {timestamp ? `${Math.floor((now - timestamp) / 86_400_000)} dias` : 'Nunca comunicou'}
                  </span>
                </Link>
              )) : <p className="py-12 text-center text-sm text-fg-2">Nenhum veículo sem comunicação.</p>}
            </div>
          </ChartCard>
        </div>
      </div>

      <div className="space-y-4">
        <SectionHeader variant="neutral">Serviços e métricas</SectionHeader>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ChartCard title="Top solicitantes" icon={Users} readiness={ready('requesters')}>
            <RankedList items={topRequesters} unit="pedidos" empty="Sem dados" />
          </ChartCard>
          <ChartCard title="Top instaladores" icon={Wrench} readiness={ready('installers')}>
            <RankedList items={topTechnicians} unit="serviços" empty="Sem dados" />
          </ChartCard>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <ChartCard title="Tipos de serviço" icon={Activity} readiness={ready('serviceTypes')}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={serviceTypes} innerRadius={50} outerRadius={70} paddingAngle={5} dataKey="value" stroke="none">
                  {serviceTypes.map((entry, index) => <Cell key={entry.name} fill={palette[index % palette.length]} />)}
                </Pie>
                <Tooltip contentStyle={tooltip} itemStyle={tooltipItem} />
                <Legend verticalAlign="bottom" height={36} iconSize={8} formatter={value => <span style={{ color: theme.content }}>{value}</span>} wrapperStyle={{ fontSize: 11, fontWeight: 700, paddingTop: 10, color: theme.contentMuted }} />
              </PieChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Demanda (últimos 10 dias)" icon={Calendar} readiness={ready('demand')} className="lg:col-span-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={serviceHistory}>
                <defs>
                  <linearGradient id="gradService" x1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={theme.brand} stopOpacity={0.3} />
                    <stop offset="100%" stopColor={theme.brand} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} {...gridStroke} />
                <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} dy={10} />
                <Tooltip contentStyle={tooltip} itemStyle={tooltipItem} cursor={{ stroke: theme.border }} labelStyle={{ color: theme.content }} />
                <Area type="monotone" dataKey="total" name="Serviços" stroke={theme.brand} strokeWidth={3} fill="url(#gradService)" />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      </div>
    </div>
  );
}
