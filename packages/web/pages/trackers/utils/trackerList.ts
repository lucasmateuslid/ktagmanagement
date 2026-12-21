import type { CommunicationBand, ManagedTracker, TrackerStatusEntry } from '@ktag/shared';

export type TrackerRow = {
  tracker: ManagedTracker;
  status?: TrackerStatusEntry;
  band: CommunicationBand;
  active: boolean;
  code: string;
  vehicle?: { id: string; plate: string; model: string; tagId?: string };
  sim?: { id: string; iccid: string; phoneNumber?: string; provider?: string };
  supplierName?: string;
};

export type BandGroup = 'online' | 'up_to_24h' | 'up_to_36h' | 'over_36h';
export type TrackerFilters = {
  search: string;
  activity: 'all' | 'active' | 'inactive';
  vehicle: 'all' | 'linked' | 'unlinked';
  modelId: string;
  supplierId: string;
  stockId: string;
  batch: string;
  band: BandGroup | null;
};
export const emptyFilters: TrackerFilters = { search: '', activity: 'active', vehicle: 'all', modelId: '', supplierId: '', stockId: '', batch: '', band: null };

/** O cartão "Mais de 36 h ou nunca" reúne over_36h e never; `unknown` não entra em nenhum cartão. */
export const bandGroupOf = (band: CommunicationBand): BandGroup | null => {
  if (band === 'online' || band === 'up_to_24h' || band === 'up_to_36h') return band;
  if (band === 'over_36h' || band === 'never') return 'over_36h';
  return null;
};

export const buildRows = (
  trackers: ManagedTracker[],
  statuses: Map<string, TrackerStatusEntry>,
  vehicles: Array<{ id: string; plate: string; model: string; tagId?: string }>,
  sims: Array<{ id: string; iccid: string; phoneNumber?: string; provider?: string }>,
  suppliers: Array<{ id: string; name: string }>,
): TrackerRow[] => {
  const vehicleById = new Map(vehicles.map(item => [item.id, item]));
  const simById = new Map(sims.map(item => [item.id, item]));
  const supplierById = new Map(suppliers.map(item => [item.id, item.name]));
  return trackers.map(tracker => {
    const status = statuses.get(tracker.id);
    return {
      tracker, status, band: status?.band ?? 'unknown', active: tracker.active !== false, code: `#${tracker.imei.slice(-6)}`,
      vehicle: tracker.vehicleId ? vehicleById.get(tracker.vehicleId) : undefined,
      sim: tracker.simCardId ? simById.get(tracker.simCardId) : undefined,
      supplierName: tracker.supplierId ? supplierById.get(tracker.supplierId) : undefined,
    };
  });
};

const fold = (value: unknown) => String(value ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const digits = (value: unknown) => String(value ?? '').replace(/\D/g, '');

export function matchesSearch(row: TrackerRow, term: string): boolean {
  const query = fold(term.trim());
  if (!query) return true;
  const { tracker, sim, vehicle } = row;
  const haystack = [tracker.imei, tracker.serialNumber, tracker.modelName, tracker.manufacturer, tracker.stockId, tracker.batch, sim?.iccid, sim?.phoneNumber, vehicle?.plate, row.code]
    .map(fold).join(' ');
  if (haystack.includes(query)) return true;
  const numeric = digits(term);
  return numeric.length >= 3 && [tracker.imei, sim?.iccid, sim?.phoneNumber].some(value => digits(value).includes(numeric));
}

export function matchesFilters(row: TrackerRow, filters: TrackerFilters, ignoreBand = false): boolean {
  const { tracker } = row;
  if (filters.activity === 'active' && !row.active) return false;
  if (filters.activity === 'inactive' && row.active) return false;
  if (filters.vehicle === 'linked' && !tracker.vehicleId) return false;
  if (filters.vehicle === 'unlinked' && tracker.vehicleId) return false;
  if (filters.modelId && tracker.modelId !== filters.modelId) return false;
  if (filters.supplierId && tracker.supplierId !== filters.supplierId) return false;
  if (filters.stockId && tracker.stockId !== filters.stockId) return false;
  if (filters.batch && tracker.batch !== filters.batch) return false;
  if (!ignoreBand && filters.band && bandGroupOf(row.band) !== filters.band) return false;
  return matchesSearch(row, filters.search);
}

export const filterRows = (rows: TrackerRow[], filters: TrackerFilters) => rows.filter(row => matchesFilters(row, filters));

/** Contagem dos cartões: aplica todos os filtros exceto o da própria faixa. */
export function bandCounts(rows: TrackerRow[], filters: TrackerFilters) {
  const counts: Record<BandGroup, number> = { online: 0, up_to_24h: 0, up_to_36h: 0, over_36h: 0 };
  let unknown = 0;
  rows.forEach(row => {
    if (!matchesFilters(row, filters, true)) return;
    const group = bandGroupOf(row.band);
    if (group) counts[group] += 1; else unknown += 1;
  });
  return { ...counts, unknown };
}

export const activeFilterCount = (filters: TrackerFilters) =>
  [filters.activity !== 'active', filters.vehicle !== 'all', !!filters.modelId, !!filters.supplierId, !!filters.stockId, !!filters.batch].filter(Boolean).length;

export type SortKey = 'code' | 'model' | 'imei' | 'chip' | 'vehicle' | 'stock' | 'lastConnection' | 'lastPosition';
export type SortState = { key: SortKey; direction: 'asc' | 'desc' };

const sortValue = (row: TrackerRow, key: SortKey): string | number => {
  switch (key) {
    case 'code': return row.tracker.imei;
    case 'model': return fold(`${row.tracker.manufacturer} ${row.tracker.modelName}`);
    case 'imei': return row.tracker.imei;
    case 'chip': return digits(row.sim?.phoneNumber || row.sim?.iccid) || '';
    case 'vehicle': return fold(row.vehicle?.plate);
    case 'stock': return fold(`${row.tracker.stockId} ${row.tracker.batch ?? ''}`);
    case 'lastConnection': return row.status?.lastConnectionAt ?? 0;
    case 'lastPosition': return row.status?.lastPositionAt ?? 0;
  }
};

/** Vazios vão sempre para o fim, em qualquer direção. */
export function sortRows(rows: TrackerRow[], sort: SortState): TrackerRow[] {
  const factor = sort.direction === 'asc' ? 1 : -1;
  const isEmpty = (value: string | number) => value === '' || value === 0;
  return [...rows].sort((a, b) => {
    const left = sortValue(a, sort.key); const right = sortValue(b, sort.key);
    if (isEmpty(left) !== isEmpty(right)) return isEmpty(left) ? 1 : -1;
    if (typeof left === 'number' && typeof right === 'number') return (left - right) * factor || a.tracker.imei.localeCompare(b.tracker.imei);
    return String(left).localeCompare(String(right), 'pt-BR', { numeric: true }) * factor || a.tracker.imei.localeCompare(b.tracker.imei);
  });
}

export const PAGE_SIZES = [10, 25, 50, 100] as const;
export function paginateRows<T>(rows: T[], page: number, pageSize: number) {
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(Math.max(1, page), pageCount);
  const start = (current - 1) * pageSize;
  return { items: rows.slice(start, start + pageSize), page: current, pageCount, total: rows.length, from: rows.length ? start + 1 : 0, to: Math.min(rows.length, start + pageSize) };
}

export function distinctOptions(rows: TrackerRow[], pick: (row: TrackerRow) => string | undefined): string[] {
  return [...new Set(rows.map(pick).filter((value): value is string => !!value))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
}

/* ---- Colunas configuráveis ---- */
export const COLUMN_DEFS = [
  { key: 'code', label: 'Código', locked: false, defaultVisible: false },
  { key: 'model', label: 'Modelo e marca', locked: true },
  { key: 'imei', label: 'IMEI', locked: true },
  { key: 'chip', label: 'Chip e operadora', locked: false },
  { key: 'vehicle', label: 'Veículo', locked: false },
  { key: 'stock', label: 'Estoque', locked: false },
  { key: 'lastConnection', label: 'Últ. conexão', locked: false },
  { key: 'lastPosition', label: 'Últ. posição', locked: false },
  { key: 'status', label: 'Status', locked: false },
] as const;
export type ColumnKey = typeof COLUMN_DEFS[number]['key'];
export const ALL_COLUMNS: ColumnKey[] = COLUMN_DEFS.map(column => column.key);
/** `Código` fica oculto por padrão: o IMEI já identifica o equipamento e a tabela cabe em 1440 px com a barra lateral. */
export const DEFAULT_COLUMNS: ColumnKey[] = COLUMN_DEFS.filter(column => !('defaultVisible' in column)).map(column => column.key);

/** Aceita só chaves conhecidas; colunas travadas voltam sempre; entrada inválida cai no padrão. */
export function parseColumnPrefs(raw: string | null | undefined): ColumnKey[] {
  if (!raw) return [...DEFAULT_COLUMNS];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_COLUMNS];
    const wanted = new Set(parsed.filter((item): item is ColumnKey => ALL_COLUMNS.includes(item)));
    COLUMN_DEFS.filter(column => column.locked).forEach(column => wanted.add(column.key));
    return ALL_COLUMNS.filter(key => wanted.has(key));
  } catch { return [...DEFAULT_COLUMNS]; }
}

export const COLUMN_STORAGE_KEY = 'ktag_trackers_columns_v1';
export function loadColumnPrefs(): ColumnKey[] {
  try { return parseColumnPrefs(window.localStorage.getItem(COLUMN_STORAGE_KEY)); } catch { return [...DEFAULT_COLUMNS]; }
}
export function saveColumnPrefs(columns: ColumnKey[]) {
  try { window.localStorage.setItem(COLUMN_STORAGE_KEY, JSON.stringify(columns)); } catch { /* armazenamento indisponível */ }
}

export function formatRelative(at: number | null | undefined, now = Date.now()): string {
  if (!at) return 'Sem registro';
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  if (minutes < 1) return 'Agora';
  if (minutes < 60) return `Há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `Há ${hours} h`;
  return `Há ${Math.round(hours / 24)} dias`;
}

const PROVIDER_LABEL: Record<string, string> = { smartsim: 'SmartSim', allcom: 'Allcom', algar: 'Algar', arqia: 'Arqia', arya: 'Arya', smartgps: 'SmartGPS', other: 'Outra operadora' };
export const providerLabel = (provider?: string) => (provider ? PROVIDER_LABEL[provider] ?? provider : '');
