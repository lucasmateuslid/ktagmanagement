import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { PiggyBank } from 'lucide-react';
import { Bar, CartesianGrid, Cell, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Alert, Badge, EmptyState, KpiCard, SectionHeader } from '../../../components/ui';
import { cn } from '../../../lib/utils';
import { getChartTheme, getTooltipItemStyle, getTooltipStyle } from '../../../lib/chartTheme';
import { buildChipCosts, buildChipTimeline, IDLE_REASON_LABEL, money, USAGE_WINDOW_DAYS } from '../utils/chipCosts';
import type { ChipRow } from '../utils/chipList';
import { providerLabel } from '../utils/chipForm';

const IDLE_PREVIEW = 12;

/** Quanto os chips custam por mês, quem paga por linha parada e onde dá para economizar. */
export function ChipCostPanel({ rows, loading, now }: { rows: ChipRow[]; loading: boolean; now: number }) {
  const report = useMemo(() => buildChipCosts(rows, now), [rows, now]);
  const timeline = useMemo(() => buildChipTimeline(rows, now), [rows, now]);
  const theme = getChartTheme();
  const reais = (cents: number) => Math.round(cents) / 100;
  const chartData = timeline.points.map(point => ({
    label: point.label, kind: point.kind,
    custo: reais(point.baselineCents), comCortes: reais(point.withCutsCents),
    gasto: point.kind === 'past' ? null : reais(point.cumulativeBaselineCents), economizado: point.kind === 'past' ? null : reais(point.cumulativeSavedCents),
  }));
  const kindColor = (kind: string) => (kind === 'past' ? theme.contentMuted : kind === 'current' ? theme.brand : theme.info);
  const brl = (value: unknown) => money(Math.round(Number(value) * 100));

  if (!loading && !report.billedLines) {
    return <EmptyState icon={<PiggyBank size={22} aria-hidden />} title="Nenhum chip cobrado" description="Cadastre chips com o valor mensal para ver o custo por operadora e onde economizar." />;
  }
  const share = (part: number) => (report.totalCents ? Math.round((part / report.totalCents) * 100) : 0);
  const value = (cents: number) => (loading ? '—' : money(cents));

  return (
    <div className="space-y-8">
      <section aria-label="Resumo de custos" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard label="Custo mensal" value={value(report.totalCents)} hint={`${report.billedLines} linhas cobradas`} />
        <KpiCard label="Linhas com uso" value={value(report.usedCents)} hint={`${report.usedLines} linhas · ${share(report.usedCents)}%`} />
        <KpiCard label="Linhas sem uso" value={value(report.idleCents)} hint={`${report.idleLines} linhas · ${share(report.idleCents)}%`} />
        <KpiCard label="Economia possível" value={value(report.savingCents)} hint="por mês, parado + acima do preço" />
      </section>

      {report.unknownLines > 0 && (
        <Alert tone="info" title={`${report.unknownLines} ${report.unknownLines === 1 ? 'linha instalada sem' : 'linhas instaladas sem'} leitura de uso`}>
          {money(report.unknownCents)} por mês em chips instalados que ainda não têm data de comunicação. Eles não entram como desperdício até haver uma leitura.
        </Alert>
      )}
      {report.missingCostLines > 0 && (
        <Alert tone="warning" title="Chips sem valor mensal">
          {report.missingCostLines} {report.missingCostLines === 1 ? 'linha está' : 'linhas estão'} com valor zerado; o custo total pode estar subestimado.
        </Alert>
      )}

      <section aria-label="Gasto e projeção" className="space-y-4">
        <SectionHeader>Gasto e projeção de 12 meses</SectionHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <KpiCard label="Próximos 12 meses" value={value(timeline.next12.baselineCents)} hint="se nada mudar" />
          <KpiCard label="Cortando o que está parado" value={value(timeline.next12.withCutsCents)} hint="a partir do mês seguinte" />
          <KpiCard label="Economia no ano" value={value(timeline.next12.savedCents)} hint={`${share(report.idleCents)}% do custo está em linhas paradas`} />
        </div>
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
            <p className="text-sm font-bold text-fg-1">Custo mensal</p>
            <p className="mb-3 text-caption text-fg-3">Barras: mantendo tudo como está. Linha: cortando as linhas paradas e acima do preço.</p>
            <div className="h-64" role="img" aria-label="Custo mensal dos chips: seis meses passados, mês atual e doze meses de projeção">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={theme.border} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: theme.contentMuted, fontSize: 10 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                  <YAxis tick={{ fill: theme.contentMuted, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={value => `R$ ${value}`} width={64} />
                  <Tooltip contentStyle={getTooltipStyle()} itemStyle={getTooltipItemStyle()} formatter={brl} cursor={{ fill: theme.surfaceMuted }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="custo" name="Mantendo como está" fill={theme.info} radius={[6, 6, 0, 0]}>
                    {chartData.map(item => <Cell key={item.label} fill={kindColor(item.kind)} />)}
                  </Bar>
                  <Line type="monotone" dataKey="comCortes" name="Cortando o que está parado" stroke={theme.success} strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-caption text-fg-3">Cinza: passado, estimado pelas datas de cadastro dos chips (o sistema não recebe a fatura da operadora). Âmbar: mês atual. Azul: projeção.</p>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
            <p className="text-sm font-bold text-fg-1">Gasto x economizado, acumulado</p>
            <p className="mb-3 text-caption text-fg-3">Do mês atual em diante. A distância entre as linhas é o que se ganha ao cortar.</p>
            <div className="h-64" role="img" aria-label="Gasto acumulado e economia acumulada dos chips nos próximos meses">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={theme.border} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: theme.contentMuted, fontSize: 10 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                  <YAxis tick={{ fill: theme.contentMuted, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={value => `R$ ${value}`} width={64} />
                  <Tooltip contentStyle={getTooltipStyle()} itemStyle={getTooltipItemStyle()} formatter={brl} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="gasto" name="Gasto acumulado" stroke={theme.brand} strokeWidth={2} dot={false} connectNulls={false} />
                  <Line type="monotone" dataKey="economizado" name="Economizado acumulado" stroke={theme.success} strokeWidth={2} dot={false} connectNulls={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      <section aria-label="Custo por operadora" className="space-y-3">
        <SectionHeader>Custo por operadora</SectionHeader>
        <ul className="space-y-2 md:hidden">
          {report.byProvider.map(item => (
            <li key={item.provider} className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-black uppercase text-fg-1">{item.label}</p>
                <p className="font-display text-lg font-black tabular-nums text-fg-1">{money(item.totalCents)}</p>
              </div>
              <p className="mt-1 text-caption text-fg-2">{item.lines} linhas · média {money(item.averageCents)} por linha</p>
              <p className="mt-2 text-caption text-fg-2">
                <span className="text-success">{item.usedLines} com uso ({money(item.usedCents)})</span>
                {' · '}<span className={item.idleLines ? 'text-danger' : ''}>{item.idleLines} sem uso ({money(item.idleCents)})</span>
              </p>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm md:block">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-left text-label-xs font-black uppercase text-fg-3">
              <tr>
                <th scope="col" className="px-5 py-3">Operadora</th>
                <th scope="col" className="px-5 py-3 text-right">Linhas</th>
                <th scope="col" className="px-5 py-3 text-right">Por linha</th>
                <th scope="col" className="px-5 py-3 text-right">Com uso</th>
                <th scope="col" className="px-5 py-3 text-right">Sem uso</th>
                <th scope="col" className="px-5 py-3 text-right">Total mensal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line tabular-nums">
              {report.byProvider.map(item => (
                <tr key={item.provider} className="hover:bg-surface-2">
                  <th scope="row" className="px-5 py-3 text-left font-bold text-fg-1">{item.label}</th>
                  <td className="px-5 py-3 text-right text-fg-1">{item.lines}</td>
                  <td className="px-5 py-3 text-right text-fg-2">{money(item.averageCents)}</td>
                  <td className="px-5 py-3 text-right text-success">{item.usedLines} · {money(item.usedCents)}</td>
                  <td className={cn('px-5 py-3 text-right', item.idleLines ? 'font-bold text-danger' : 'text-fg-3')}>{item.idleLines} · {money(item.idleCents)}</td>
                  <td className="px-5 py-3 text-right font-bold text-fg-1">{money(item.totalCents)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-line-strong bg-surface-2 font-black tabular-nums text-fg-1">
              <tr>
                <th scope="row" className="px-5 py-3 text-left uppercase">Geral</th>
                <td className="px-5 py-3 text-right">{report.billedLines}</td>
                <td className="px-5 py-3 text-right">{money(report.billedLines ? Math.round(report.totalCents / report.billedLines) : 0)}</td>
                <td className="px-5 py-3 text-right">{report.usedLines} · {money(report.usedCents)}</td>
                <td className="px-5 py-3 text-right">{report.idleLines} · {money(report.idleCents)}</td>
                <td className="px-5 py-3 text-right">{money(report.totalCents)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section aria-label="Onde economizar" className="space-y-3">
        <SectionHeader>Onde economizar</SectionHeader>
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="space-y-2">
            <p className="text-sm font-bold text-fg-1">Linhas pagas sem uso · {report.idleLines}</p>
            <p className="text-caption text-fg-2">Cancele na operadora ou reaproveite em um equipamento. Sem uso = estoque, devolvido ou sem comunicar há mais de {USAGE_WINDOW_DAYS} dias.</p>
            {report.idle.length ? (
              <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
                {report.idle.slice(0, IDLE_PREVIEW).map(({ row, info, costCents }) => (
                  <li key={row.sim.id}>
                    <Link to={`/assets/chips/${encodeURIComponent(row.sim.id)}/edit`} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono text-sm font-bold text-fg-1">{row.sim.phoneNumber || row.sim.iccid}</p>
                        <p className="truncate text-caption text-fg-3">{providerLabel(row.sim.provider)} · {info.reason ? IDLE_REASON_LABEL[info.reason] : ''}{info.daysSilent ? ` (${info.daysSilent} dias)` : ''}</p>
                      </div>
                      <Badge tone="red" size="xs">{money(costCents)}/mês</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-fg-2">Nenhuma linha parada. Nada a cortar por aqui.</p>}
            {report.idle.length > IDLE_PREVIEW && <p className="text-caption text-fg-3">E mais {report.idle.length - IDLE_PREVIEW} linhas. Filtre a lista por status para ver todas.</p>}
          </div>

          <div className="space-y-2">
            <p className="text-sm font-bold text-fg-1">Acima do preço da operadora · {report.overpriced.length}</p>
            <p className="text-caption text-fg-2">Linhas cobradas mais de 15% acima da mediana da própria operadora. Renegocie ou migre para o plano mais barato.</p>
            {report.overpriced.length ? (
              <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
                {report.overpriced.slice(0, IDLE_PREVIEW).map(({ row, costCents, medianCents, savingCents }) => (
                  <li key={row.sim.id}>
                    <Link to={`/assets/chips/${encodeURIComponent(row.sim.id)}/edit`} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-surface-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono text-sm font-bold text-fg-1">{row.sim.phoneNumber || row.sim.iccid}</p>
                        <p className="truncate text-caption text-fg-3">{providerLabel(row.sim.provider)} · paga {money(costCents)}, mediana {money(medianCents)}</p>
                      </div>
                      <Badge tone="accent" size="xs">−{money(savingCents)}/mês</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-fg-2">Nenhuma linha fora do padrão de preço da operadora.</p>}
          </div>
        </div>
      </section>
    </div>
  );
}
