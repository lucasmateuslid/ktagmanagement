import { useCallback, useMemo, useState } from 'react';
import {
  bandCounts, distinctOptions, emptyFilters, filterRows, loadColumnPrefs, paginateRows, parseColumnPrefs, saveColumnPrefs, sortRows,
  type ColumnKey, type SortKey, type SortState, type TrackerFilters, type TrackerRow,
} from '../utils/trackerList';
import type { ListSelection } from '../components/TrackersTable';

/** Estado da lista: filtros, ordenação, página, seleção, expansão e colunas (persistidas). */
export function useTrackerList(rows: TrackerRow[]) {
  const [filters, setFilters] = useState<TrackerFilters>(emptyFilters);
  const [sort, setSort] = useState<SortState>({ key: 'lastConnection', direction: 'desc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [rawSelected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [columns, setColumns] = useState<ColumnKey[]>(() => loadColumnPrefs());

  const filtered = useMemo(() => sortRows(filterRows(rows, filters), sort), [rows, filters, sort]);
  const counts = useMemo(() => bandCounts(rows, filters), [rows, filters]);
  const paged = useMemo(() => paginateRows(filtered, page, pageSize), [filtered, page, pageSize]);
  const stocks = useMemo(() => distinctOptions(rows, row => row.tracker.stockId), [rows]);
  const batches = useMemo(() => distinctOptions(rows, row => row.tracker.batch), [rows]);

  // A seleção só vale para equipamentos que ainda existem (ex.: depois de excluir).
  const selected = useMemo(() => {
    const ids = new Set(rows.map(row => row.tracker.id));
    return new Set([...rawSelected].filter(id => ids.has(id)));
  }, [rows, rawSelected]);

  const updateFilters = useCallback((patch: Partial<TrackerFilters> | TrackerFilters) => { setFilters(previous => ({ ...previous, ...patch })); setPage(1); }, []);
  const changePageSize = useCallback((size: number) => { setPageSize(size); setPage(1); }, []);
  const toggleSort = useCallback((key: SortKey) => setSort(previous => (previous.key === key ? { key, direction: previous.direction === 'asc' ? 'desc' : 'asc' } : { key, direction: key === 'lastConnection' || key === 'lastPosition' ? 'desc' : 'asc' })), []);
  const toggleColumn = useCallback((key: ColumnKey) => setColumns(previous => {
    const wanted = previous.includes(key) ? previous.filter(item => item !== key) : [...previous, key];
    const next = parseColumnPrefs(JSON.stringify(wanted));
    saveColumnPrefs(next);
    return next;
  }), []);

  const toggle = (set: Set<string>, id: string) => { const next = new Set(set); if (next.has(id)) next.delete(id); else next.add(id); return next; };
  const selection: ListSelection = {
    selected, expanded,
    toggleSelected: id => setSelected(previous => toggle(previous, id)),
    toggleExpanded: id => setExpanded(previous => toggle(previous, id)),
    togglePage: (ids, checked) => setSelected(previous => { const next = new Set(previous); ids.forEach(id => (checked ? next.add(id) : next.delete(id))); return next; }),
  };
  return { filters, updateFilters, sort, toggleSort, page: paged.page, setPage, pageSize, setPageSize: changePageSize, paged, filtered, counts, stocks, batches, selection, clearSelection: () => setSelected(new Set()), columns, toggleColumn };
}

