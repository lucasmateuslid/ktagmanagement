import type { SimCard } from '../../../types';
import { providerLabel } from './chipForm';

export type ChipRow = {
  sim: SimCard;
  code: string;
  tracker?: { id: string; imei: string };
  supplierName?: string;
};
export type ChipFilters = {
  search: string; number: string; iccid: string; provider: string; status: string; supplierId: string;
  association: 'all' | 'linked' | 'unlinked'; minDataMb: string; maxValue: string;
};
export const emptyChipFilters: ChipFilters = { search: '', number: '', iccid: '', provider: '', status: '', supplierId: '', association: 'all', minDataMb: '', maxValue: '' };

const fold = (value: unknown) => String(value ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const digits = (value: unknown) => String(value ?? '').replace(/\D/g, '');
const num = (value: string) => { const n = Number(value.trim().replace(',', '.')); return value.trim() && Number.isFinite(n) ? n : undefined; };

export function buildChipRows(sims: SimCard[], trackers: Array<{ id: string; imei: string; simCardId?: string }>, suppliers: Array<{ id: string; name: string }>): ChipRow[] {
  const byTracker = new Map(trackers.filter(item => item.simCardId).map(item => [item.simCardId as string, item]));
  const supplierName = new Map(suppliers.map(item => [item.id, item.name]));
  return sims.map(sim => {
    // Os dois lados valem: SimCard.trackerId ou ManagedTracker.simCardId.
    const linked = byTracker.get(sim.id) ?? (sim.trackerId ? trackers.find(item => item.id === sim.trackerId) : undefined);
    return { sim, code: `#${sim.iccid.slice(-6)}`, tracker: linked ? { id: linked.id, imei: linked.imei } : undefined, supplierName: sim.supplierId ? supplierName.get(sim.supplierId) : undefined };
  });
}

export const isLinked = (row: ChipRow) => !!row.tracker;

export function matchesSearch(row: ChipRow, term: string): boolean {
  const query = fold(term.trim());
  if (!query) return true;
  const { sim } = row;
  if ([sim.phoneNumber, sim.iccid, providerLabel(sim.provider), row.supplierName, row.tracker?.imei, row.code].map(fold).join(' ').includes(query)) return true;
  const numeric = digits(term);
  return numeric.length >= 3 && [sim.phoneNumber, sim.iccid, row.tracker?.imei].some(value => digits(value).includes(numeric));
}

export function matchesChipFilters(row: ChipRow, filters: ChipFilters, ignoreAssociation = false): boolean {
  const { sim } = row;
  if (!ignoreAssociation && filters.association === 'linked' && !isLinked(row)) return false;
  if (!ignoreAssociation && filters.association === 'unlinked' && isLinked(row)) return false;
  if (filters.number.trim() && !digits(sim.phoneNumber).includes(digits(filters.number))) return false;
  if (filters.iccid.trim() && !digits(sim.iccid).includes(digits(filters.iccid))) return false;
  if (filters.provider && sim.provider !== filters.provider) return false;
  if (filters.status && sim.status !== filters.status) return false;
  if (filters.supplierId && sim.supplierId !== filters.supplierId) return false;
  const minData = num(filters.minDataMb); if (minData !== undefined && (sim.dataMb ?? -1) < minData) return false;
  const maxValue = num(filters.maxValue); if (maxValue !== undefined && (sim.monthlyCost ?? 0) > maxValue) return false;
  return matchesSearch(row, filters.search);
}
export const filterChipRows = (rows: ChipRow[], filters: ChipFilters) => rows.filter(row => matchesChipFilters(row, filters));

/** Cartões: associados e não associados respeitam os demais filtros; "total" = tudo que o filtro mostra sem associação. */
export function chipCounts(rows: ChipRow[], filters: ChipFilters) {
  let linked = 0; let unlinked = 0;
  rows.forEach(row => { if (!matchesChipFilters(row, filters, true)) return; if (isLinked(row)) linked += 1; else unlinked += 1; });
  return { linked, unlinked, total: linked + unlinked };
}

export const activeChipFilterCount = (filters: ChipFilters) =>
  [filters.number, filters.iccid, filters.provider, filters.status, filters.supplierId, filters.minDataMb, filters.maxValue].filter(value => value.trim()).length;

export type ChipSortKey = 'code' | 'supplier' | 'provider' | 'number' | 'iccid' | 'status' | 'dataMb' | 'value';
export type ChipSort = { key: ChipSortKey; direction: 'asc' | 'desc' };
const sortValue = (row: ChipRow, key: ChipSortKey): string | number => {
  switch (key) {
    case 'code': return row.sim.iccid;
    case 'supplier': return fold(row.supplierName);
    case 'provider': return fold(providerLabel(row.sim.provider));
    case 'number': return digits(row.sim.phoneNumber);
    case 'iccid': return row.sim.iccid;
    case 'status': return fold(row.sim.status);
    case 'dataMb': return row.sim.dataMb ?? -1;
    case 'value': return row.sim.monthlyCost ?? 0;
  }
};
/** Vazios (texto vazio ou MB ausente) vão sempre para o fim. */
export function sortChipRows(rows: ChipRow[], sort: ChipSort): ChipRow[] {
  const factor = sort.direction === 'asc' ? 1 : -1;
  const isEmpty = (value: string | number) => value === '' || value === -1;
  return [...rows].sort((a, b) => {
    const left = sortValue(a, sort.key); const right = sortValue(b, sort.key);
    if (isEmpty(left) !== isEmpty(right)) return isEmpty(left) ? 1 : -1;
    if (typeof left === 'number' && typeof right === 'number') return (left - right) * factor || a.sim.iccid.localeCompare(b.sim.iccid);
    return String(left).localeCompare(String(right), 'pt-BR', { numeric: true }) * factor || a.sim.iccid.localeCompare(b.sim.iccid);
  });
}

export const CHIP_COLUMNS = [
  { key: 'code', label: 'Código', locked: false, defaultVisible: false },
  { key: 'supplier', label: 'Broker', locked: false },
  { key: 'provider', label: 'Operadora', locked: false },
  { key: 'number', label: 'Número', locked: true },
  { key: 'iccid', label: 'ICCID', locked: true },
  { key: 'status', label: 'Status', locked: false },
  { key: 'dataMb', label: 'MBytes', locked: false },
  { key: 'value', label: 'Valor', locked: false },
] as const;
export type ChipColumnKey = typeof CHIP_COLUMNS[number]['key'];
const ALL = CHIP_COLUMNS.map(column => column.key) as ChipColumnKey[];
export const DEFAULT_CHIP_COLUMNS: ChipColumnKey[] = CHIP_COLUMNS.filter(column => !('defaultVisible' in column)).map(column => column.key);
export function parseChipColumnPrefs(raw: string | null | undefined): ChipColumnKey[] {
  if (!raw) return [...DEFAULT_CHIP_COLUMNS];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_CHIP_COLUMNS];
    const wanted = new Set(parsed.filter((item): item is ChipColumnKey => ALL.includes(item)));
    CHIP_COLUMNS.filter(column => column.locked).forEach(column => wanted.add(column.key));
    return ALL.filter(key => wanted.has(key));
  } catch { return [...DEFAULT_CHIP_COLUMNS]; }
}
export const CHIP_COLUMN_STORAGE_KEY = 'ktag_chips_columns_v1';
export const loadChipColumns = (): ChipColumnKey[] => { try { return parseChipColumnPrefs(window.localStorage.getItem(CHIP_COLUMN_STORAGE_KEY)); } catch { return [...DEFAULT_CHIP_COLUMNS]; } };
export const saveChipColumns = (columns: ChipColumnKey[]) => { try { window.localStorage.setItem(CHIP_COLUMN_STORAGE_KEY, JSON.stringify(columns)); } catch { /* armazenamento indisponível */ } };

export const formatMoney = (value?: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value ?? 0);

export const mapChipsToExportData = (rows: ChipRow[], statusLabel: (status: string) => string): Array<Record<string, string>> => rows.map(({ sim, tracker, supplierName, code }) => ({
  'Código': code, 'Broker': supplierName || '', 'Operadora': providerLabel(sim.provider), 'Número': sim.phoneNumber || '', 'ICCID': sim.iccid,
  'Status': statusLabel(sim.status), 'MBytes': sim.dataMb != null ? String(sim.dataMb) : '', 'Valor': formatMoney(sim.monthlyCost), 'Equipamento': tracker?.imei || 'Não associado',
}));
