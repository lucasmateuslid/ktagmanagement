import { providerLabel, normalizeChipStatus } from './chipForm';
import type { ChipRow } from './chipList';

/** Sem comunicar há mais que isto, a linha é considerada parada. */
export const USAGE_WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;
/** Cobrado acima da mediana da operadora por pelo menos esta margem (e R$ 1), entra em "renegociar". */
export const OVERPRICE_MARGIN = 0.15;
export const MIN_LINES_FOR_BENCHMARK = 3;

export type ChipUsage = 'used' | 'idle' | 'unknown';
export type IdleReason = 'stock' | 'stale' | 'returned';

export interface ChipUsageInfo { usage: ChipUsage; reason?: IdleReason; daysSilent?: number }

const cents = (value: number) => Math.round((Number(value) || 0) * 100);
const reais = (value: number) => value / 100;

/** Linha que ainda é cobrada pela operadora: baixa/cancelada não entra na conta. */
export const isBilledChip = (row: ChipRow) => normalizeChipStatus(row.sim.status) !== 'retired' && !row.sim.cancelledAt;

/**
 * Uso da linha. "Com uso" = comunicou nos últimos 30 dias. Instalada sem nenhuma leitura de comunicação
 * fica como "sem dado" (não é tratada como desperdício, para não acusar sem prova); em estoque ou devolvida
 * sem comunicar é desperdício certo.
 */
export function chipUsageOf(row: ChipRow, now = Date.now()): ChipUsageInfo | null {
  if (!isBilledChip(row)) return null;
  const last = row.sim.lastCommunicationAt;
  if (last) {
    const days = Math.floor((now - last) / DAY_MS);
    return now - last <= USAGE_WINDOW_DAYS * DAY_MS ? { usage: 'used', daysSilent: days } : { usage: 'idle', reason: 'stale', daysSilent: days };
  }
  const status = normalizeChipStatus(row.sim.status);
  if (status === 'in_stock' || status === 'reserved') return { usage: 'idle', reason: 'stock' };
  if (status === 'returned') return { usage: 'idle', reason: 'returned' };
  return { usage: 'unknown' };
}

export interface ProviderCost {
  provider: string;
  label: string;
  lines: number;
  totalCents: number;
  usedLines: number;
  usedCents: number;
  idleLines: number;
  idleCents: number;
  unknownLines: number;
  averageCents: number;
}

export interface IdleChip { row: ChipRow; info: ChipUsageInfo; costCents: number }
export interface OverpricedChip { row: ChipRow; costCents: number; medianCents: number; savingCents: number }

export interface ChipCostReport {
  billedLines: number;
  totalCents: number;
  usedLines: number;
  usedCents: number;
  idleLines: number;
  idleCents: number;
  unknownLines: number;
  unknownCents: number;
  byProvider: ProviderCost[];
  idle: IdleChip[];
  overpriced: OverpricedChip[];
  /** Parado + acima da mediana (sem contar a mesma linha duas vezes). */
  savingCents: number;
  /** Linhas sem valor cadastrado: o total de custo pode estar subestimado. */
  missingCostLines: number;
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

export function buildChipCosts(rows: ChipRow[], now = Date.now()): ChipCostReport {
  const billed = rows.map(row => ({ row, info: chipUsageOf(row, now), costCents: cents(row.sim.monthlyCost) })).filter((item): item is { row: ChipRow; info: ChipUsageInfo; costCents: number } => item.info !== null);

  const providers = new Map<string, ProviderCost>();
  for (const { row, info, costCents } of billed) {
    const key = row.sim.provider || 'other';
    const entry = providers.get(key) ?? { provider: key, label: providerLabel(key) || 'Outra', lines: 0, totalCents: 0, usedLines: 0, usedCents: 0, idleLines: 0, idleCents: 0, unknownLines: 0, averageCents: 0 };
    entry.lines += 1; entry.totalCents += costCents;
    if (info.usage === 'used') { entry.usedLines += 1; entry.usedCents += costCents; }
    else if (info.usage === 'idle') { entry.idleLines += 1; entry.idleCents += costCents; }
    else entry.unknownLines += 1;
    providers.set(key, entry);
  }
  const byProvider = [...providers.values()].map(item => ({ ...item, averageCents: item.lines ? Math.round(item.totalCents / item.lines) : 0 })).sort((a, b) => b.totalCents - a.totalCents);

  const idle = billed.filter(item => item.info.usage === 'idle').sort((a, b) => b.costCents - a.costCents || (b.info.daysSilent ?? 9999) - (a.info.daysSilent ?? 9999));
  const idleIds = new Set(idle.map(item => item.row.sim.id));

  // Comparação só dentro da operadora, com linhas pagas de verdade (valor > 0) e amostra mínima.
  const overpriced: OverpricedChip[] = [];
  for (const provider of providers.keys()) {
    const paid = billed.filter(item => (item.row.sim.provider || 'other') === provider && item.costCents > 0);
    if (paid.length < MIN_LINES_FOR_BENCHMARK) continue;
    const med = median(paid.map(item => item.costCents));
    for (const item of paid) {
      if (idleIds.has(item.row.sim.id)) continue;
      const saving = item.costCents - med;
      if (saving >= 100 && item.costCents > med * (1 + OVERPRICE_MARGIN)) overpriced.push({ row: item.row, costCents: item.costCents, medianCents: med, savingCents: saving });
    }
  }
  overpriced.sort((a, b) => b.savingCents - a.savingCents);

  const sum = (list: Array<{ costCents: number }>) => list.reduce((total, item) => total + item.costCents, 0);
  const used = billed.filter(item => item.info.usage === 'used');
  const unknown = billed.filter(item => item.info.usage === 'unknown');
  return {
    billedLines: billed.length, totalCents: sum(billed),
    usedLines: used.length, usedCents: sum(used),
    idleLines: idle.length, idleCents: sum(idle),
    unknownLines: unknown.length, unknownCents: sum(unknown),
    byProvider, idle, overpriced,
    savingCents: sum(idle) + overpriced.reduce((total, item) => total + item.savingCents, 0),
    missingCostLines: billed.filter(item => item.costCents === 0).length,
  };
}

export const money = (valueCents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(reais(valueCents));
export const IDLE_REASON_LABEL: Record<IdleReason, string> = {
  stock: 'Em estoque, sem uso',
  stale: `Sem comunicar há mais de ${USAGE_WINDOW_DAYS} dias`,
  returned: 'Devolvido, sem uso',
};

// ── Linha do tempo: gasto passado, mês atual, mês seguinte e projeção de 12 meses ─────────────

export type TimelineKind = 'past' | 'current' | 'future';

export interface ChipTimelinePoint {
  /** "2026-12". */
  key: string;
  label: string;
  kind: TimelineKind;
  /** Quanto custa no mês mantendo tudo como está. */
  baselineCents: number;
  /** Custo no mês se as linhas paradas e as acima do preço forem cortadas a partir do mês seguinte. */
  withCutsCents: number;
  /** Economia no mês (zero até o mês atual: nada foi cortado ainda). */
  savedCents: number;
  /** Acumulados a partir do mês atual, para decidir. */
  cumulativeBaselineCents: number;
  cumulativeSavedCents: number;
}

export interface ChipTimeline {
  points: ChipTimelinePoint[];
  /** Soma dos próximos 12 meses (a partir do mês seguinte). */
  next12: { baselineCents: number; withCutsCents: number; savedCents: number };
  /** Os meses passados são estimados pelas datas do cadastro, não por fatura de operadora. */
  pastIsEstimate: true;
}

const monthStart = (year: number, month: number) => new Date(year, month, 1).getTime();
const MONTHS_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Primeiro instante em que a linha passou a ser cobrada (ativação, senão entrada no estoque, senão cadastro). */
const billedFrom = (row: ChipRow) => row.sim.activatedAt || row.sim.stockEnteredAt || row.sim.createdAt || 0;
/** Último instante cobrado: cancelamento; baixado sem data de cancelamento vale até a última atualização. */
const billedUntil = (row: ChipRow): number | null => {
  if (row.sim.cancelledAt) return row.sim.cancelledAt;
  return normalizeChipStatus(row.sim.status) === 'retired' ? (row.sim.updatedAt || null) : null;
};

export function buildChipTimeline(rows: ChipRow[], now = Date.now(), monthsBack = 6, monthsAhead = 12): ChipTimeline {
  const current = new Date(now);
  const report = buildChipCosts(rows, now);
  const currentBaseline = report.totalCents;
  const futureWithCuts = Math.max(0, currentBaseline - report.savingCents);
  const points: ChipTimelinePoint[] = [];
  let cumBase = 0; let cumSaved = 0;

  for (let offset = -monthsBack; offset <= monthsAhead; offset += 1) {
    const start = monthStart(current.getFullYear(), current.getMonth() + offset);
    const end = monthStart(current.getFullYear(), current.getMonth() + offset + 1) - 1;
    const date = new Date(start);
    const kind: TimelineKind = offset < 0 ? 'past' : offset === 0 ? 'current' : 'future';
    let baselineCents: number;
    if (kind === 'past') {
      baselineCents = rows.reduce((total, row) => {
        const until = billedUntil(row);
        return billedFrom(row) <= end && (until === null || until >= start) ? total + cents(row.sim.monthlyCost) : total;
      }, 0);
    } else baselineCents = currentBaseline;
    const withCutsCents = kind === 'future' ? futureWithCuts : baselineCents;
    const savedCents = kind === 'future' ? baselineCents - withCutsCents : 0;
    if (kind !== 'past') { cumBase += baselineCents; cumSaved += savedCents; }
    points.push({
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
      label: `${MONTHS_PT[date.getMonth()]}/${String(date.getFullYear()).slice(2)}`,
      kind, baselineCents, withCutsCents, savedCents,
      cumulativeBaselineCents: kind === 'past' ? 0 : cumBase, cumulativeSavedCents: kind === 'past' ? 0 : cumSaved,
    });
  }
  const future = points.filter(point => point.kind === 'future');
  const sum = (pick: (point: ChipTimelinePoint) => number) => future.reduce((total, point) => total + pick(point), 0);
  return { points, next12: { baselineCents: sum(p => p.baselineCents), withCutsCents: sum(p => p.withCutsCents), savedCents: sum(p => p.savedCents) }, pastIsEstimate: true };
}
