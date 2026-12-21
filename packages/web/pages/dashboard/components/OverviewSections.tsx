import React from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import type { TheftSummary } from '@ktag/shared';
import { Badge, EmptyState, KpiCard, SectionHeader } from '../../../components/ui';
import { cn } from '../../../lib/utils';
import { getChartTheme, getTooltipItemStyle, getTooltipStyle } from '../../../lib/chartTheme';
import type { GuardianRow, GuardianStats } from '../../../utils/guardian';
import { percentLabel, silenceLabel } from '../../../utils/guardian';
import {
  monthLabel, percentChange, type AttentionItem, type MonthIndicators, type TodayAgenda, type UpcomingService,
} from '../utils/overviewCalculations';

const TONE_CLASS: Record<AttentionItem['tone'], string> = {
  danger: 'bg-danger-soft text-danger',
  warning: 'bg-warning-soft text-warning',
  info: 'bg-info-soft text-info',
};

/** Aviso que só existe quando há serviço começando na próxima hora. */
export function UpcomingBanner({ items }: { items: UpcomingService[] }) {
  if (!items.length) return null;
  return (
    <section aria-label="Serviços próximos" className="rounded-2xl border border-danger bg-danger-soft p-4 sm:p-5">
      <p className="flex items-center gap-2 text-sm font-black uppercase text-danger"><AlertTriangle size={16} aria-hidden /> Serviços próximos · menos de 1 h</p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {items.map(({ schedule, minutesToStart }) => (
          <li key={schedule.id}>
            <Link to={`/schedules?schedule=${encodeURIComponent(schedule.id)}`} className="flex min-h-14 items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 hover:border-line-strong">
              <span className="shrink-0 rounded-md bg-danger-soft px-2 py-1 text-label-xs font-black uppercase text-danger">Em {Math.ceil(minutesToStart)} min</span>
              <span className="min-w-0 flex-1 truncate text-sm text-fg-1"><span className="font-mono font-bold uppercase">{schedule.vehiclePlate}</span> · {schedule.serviceType}</span>
              <span className="shrink-0 font-mono text-caption text-fg-2">{schedule.confirmedTime || schedule.preferredTime}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Precisa de atenção agora": o que exige ação, do mais grave ao menos grave. */
export function AttentionPanel({ items, loading }: { items: AttentionItem[]; loading: boolean }) {
  return (
    <section aria-label="Precisa de atenção agora" className="space-y-3">
      <SectionHeader variant="danger">Precisa de atenção agora</SectionHeader>
      {items.length === 0 ? (
        <div className="m-card flex items-center gap-3">
          <CheckCircle2 size={20} aria-hidden className="shrink-0 text-success" />
          <p className="text-sm font-bold text-fg-1">{loading ? 'Verificando a operação…' : 'Nada pendente agora. A operação está em dia.'}</p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map(item => (
            <li key={item.key}>
              <Link to={item.to} className="m-card group flex min-h-20 items-center gap-4 transition-colors duration-quick hover:border-line-strong">
                <span className={cn('flex h-12 min-w-12 items-center justify-center rounded-xl px-2 font-display text-xl font-black tabular-nums', TONE_CLASS[item.tone])}>
                  {item.count.toLocaleString('pt-BR')}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-black uppercase text-fg-1">{item.label}</span>
                  <span className="mt-0.5 block text-caption text-fg-2">{item.hint}</span>
                </span>
                <ArrowRight size={16} aria-hidden className="shrink-0 text-fg-3 transition-transform duration-quick group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Serviços de hoje com a concentração por hora (08h–20h) e os próximos da fila. */
export function TodayPanel({ agenda }: { agenda: TodayAgenda }) {
  const max = Math.max(1, ...agenda.hours.map(item => item.count));
  return (
    <section aria-label="Serviços de hoje" className="m-card min-w-0 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="m-eyebrow">Serviços de hoje</p>
          <p className="mt-2 font-display text-3xl font-black tabular-nums text-fg-1">{agenda.total.toLocaleString('pt-BR')}</p>
          <p className="mt-1 text-label-sm uppercase text-fg-3">{agenda.completed} concluídos · {agenda.pending} em aberto</p>
        </div>
        <Link to="/calendar" className="inline-flex min-h-10 items-center gap-1 text-label-xs font-black uppercase text-fg-2 hover:text-fg-1">Agenda <ArrowRight size={14} aria-hidden /></Link>
      </div>
      {agenda.total === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-fg-2">Nenhum serviço marcado para hoje.</p>
      ) : (
        <>
          <div>
            <div className="flex h-24 items-end gap-1" role="img" aria-label={agenda.peak ? `Pico às ${agenda.peak.hour}h com ${agenda.peak.count} serviços` : 'Serviços por hora'}>
              {agenda.hours.map(item => (
                <div key={item.hour} className="flex h-full flex-1 flex-col justify-end" title={`${item.hour}h: ${item.count}`}>
                  <div className={cn('w-full rounded-t-sm', agenda.peak?.hour === item.hour ? 'bg-accent' : item.count ? 'bg-fg-3' : 'bg-surface-2')} style={{ height: `${Math.max(item.count ? 12 : 4, (item.count / max) * 100)}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-2xs font-black uppercase text-fg-3"><span>08h</span><span>14h</span><span>20h</span></div>
            {agenda.peak && <p className="mt-2 text-caption text-fg-2">Pico às <strong className="text-fg-1">{agenda.peak.hour}h</strong> com {agenda.peak.count} {agenda.peak.count === 1 ? 'serviço' : 'serviços'}.</p>}
          </div>
          {agenda.upcoming.length > 0 && (
            <ul className="divide-y divide-line">
              {agenda.upcoming.map(item => (
                <li key={item.id} className="flex items-center gap-3 py-2.5">
                  <span className="flex w-14 shrink-0 items-center gap-1 font-mono text-sm font-bold text-fg-1"><Clock size={12} aria-hidden className="text-fg-3" />{item.confirmedTime || item.preferredTime || '—'}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-fg-1"><span className="font-mono font-bold uppercase">{item.vehiclePlate}</span> · {item.serviceType}</span>
                  <Badge tone="neutral" size="xs">{item.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/** Sinal das tags: quantas comunicam, a régua por tempo sem comunicar e as piores do dia. */
export function TagSignalCard({ stats, rows }: { stats: GuardianStats; rows: GuardianRow[] }) {
  const worst = rows.filter(row => row.offline).slice(0, 5);
  const connected = stats.total ? 100 - stats.offlinePercent : 0;
  return (
    <section aria-label="Monitoramento das tags" className="m-card h-full min-w-0 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="m-eyebrow">Monitorados por K-Tag</p>
          <p className="mt-2 font-display text-3xl font-black tabular-nums text-fg-1">{percentLabel(connected)}</p>
          <p className="mt-1 text-label-sm uppercase text-fg-3">{stats.online.toLocaleString('pt-BR')} de {stats.total.toLocaleString('pt-BR')} comunicando (menos de 36 h)</p>
        </div>
        <Link to="/guardian" className="inline-flex min-h-10 items-center gap-1 text-label-xs font-black uppercase text-fg-2 hover:text-fg-1">Guardião <ArrowRight size={14} aria-hidden /></Link>
      </div>
      <div className="flex h-2.5 overflow-hidden rounded-pill bg-surface-2" role="img" aria-label={`${percentLabel(connected)} das tags comunicando`}>
        <div className="h-full bg-success" style={{ width: `${connected}%` }} />
        <div className="h-full bg-danger" style={{ width: `${stats.offlinePercent}%` }} />
      </div>
      {worst.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-5 text-center text-sm text-fg-2">Nenhuma tag offline há mais de 36 h.</p>
      ) : (
        <div>
          <p className="m-eyebrow mb-1">Mais tempo sem comunicar</p>
          <ul className="divide-y divide-line">
            {worst.map(row => (
              <li key={row.vehicle.id}>
                <Link to={`/guardian/${encodeURIComponent(row.vehicle.id)}`} className="flex min-h-11 items-center gap-3 py-2 hover:text-accent">
                  <span className="w-16 shrink-0 text-right font-display text-sm font-black tabular-nums text-danger">{silenceLabel(row)}</span>
                  <span className="font-mono text-sm font-bold uppercase text-fg-1">{row.vehicle.plate}</span>
                  <span className="min-w-0 flex-1 truncate text-caption text-fg-3">{row.client?.name || row.vehicle.model}</span>
                  {row.state === 'untreated' && <Badge tone="red" size="xs">Sem tratativa</Badge>}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Roubos e furtos nos últimos seis meses, empilhados por tipo. */
export function TheftCard({ summary }: { summary: TheftSummary }) {
  const theme = getChartTheme();
  const data = summary.months.map(item => ({ name: monthLabel(item.month), Furto: item.theft, Roubo: item.robbery }));
  return (
    <section aria-label="Roubos e furtos" className="m-card min-w-0 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="m-eyebrow">Roubos e furtos · 6 meses</p>
          <p className="mt-2 font-display text-3xl font-black tabular-nums text-fg-1">{summary.total.toLocaleString('pt-BR')}</p>
          <p className="mt-1 text-label-sm uppercase text-fg-3">{summary.open.toLocaleString('pt-BR')} {summary.open === 1 ? 'aberta' : 'abertas'} agora</p>
        </div>
        <Link to="/security" className="inline-flex min-h-10 items-center gap-1 text-label-xs font-black uppercase text-fg-2 hover:text-fg-1"><ShieldAlert size={14} aria-hidden /> Segurança</Link>
      </div>
      {summary.total === 0 ? (
        <EmptyState icon={<ShieldAlert size={20} aria-hidden />} title="Sem ocorrências" description="Nenhum roubo ou furto registrado nos últimos seis meses." />
      ) : (
        <div className="h-44" role="img" aria-label="Roubos e furtos por mês">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={theme.border} vertical={false} />
              <XAxis dataKey="name" tick={{ fill: theme.contentMuted, fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fill: theme.contentMuted, fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: theme.surfaceMuted }} contentStyle={getTooltipStyle()} itemStyle={getTooltipItemStyle()} />
              <Bar dataKey="Furto" stackId="a" fill={theme.brand} radius={[0, 0, 0, 0]} />
              <Bar dataKey="Roubo" stackId="a" fill={theme.danger} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

const MONTH_ROWS: Array<{ key: keyof MonthIndicators; label: string; goodWhenUp: boolean }> = [
  { key: 'requested', label: 'Pedidos', goodWhenUp: true },
  { key: 'scheduled', label: 'Agendados', goodWhenUp: true },
  { key: 'completed', label: 'Concluídos', goodWhenUp: true },
  { key: 'frustrated', label: 'Frustrados', goodWhenUp: false },
  { key: 'cancelled', label: 'Cancelados', goodWhenUp: false },
];

/** Indicadores da agenda do mês contra o mês anterior. */
export function MonthIndicatorsCard({ current, previous }: { current: MonthIndicators; previous: MonthIndicators }) {
  return (
    <section aria-label="Agenda do mês" className="space-y-3">
      <SectionHeader variant="neutral">Agenda do mês · contra o mês anterior</SectionHeader>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {MONTH_ROWS.map(row => {
          const change = percentChange(current[row.key], previous[row.key]);
          const good = change === null || change === 0 ? null : (change > 0) === row.goodWhenUp;
          return (
            <KpiCard
              key={row.key}
              label={row.label}
              value={current[row.key].toLocaleString('pt-BR')}
              hint={(
                <span className="inline-flex items-center gap-1">
                  {change === null ? 'sem base anterior' : (
                    <>
                      {change > 0 ? <ArrowUpRight size={12} aria-hidden /> : change < 0 ? <ArrowDownRight size={12} aria-hidden /> : null}
                      <span className={cn(good === true && 'text-success', good === false && 'text-danger')}>{change > 0 ? '+' : ''}{change}%</span>
                      <span>({previous[row.key].toLocaleString('pt-BR')})</span>
                    </>
                  )}
                </span>
              )}
              className={row.key === 'cancelled' ? 'col-span-2 lg:col-span-1' : undefined}
            />
          );
        })}
      </div>
    </section>
  );
}

