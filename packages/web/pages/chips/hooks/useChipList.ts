import { useCallback, useMemo, useState } from 'react';
import { paginateRows } from '../../trackers/utils/trackerList';
import {
  chipCounts, emptyChipFilters, filterChipRows, loadChipColumns, parseChipColumnPrefs, saveChipColumns, sortChipRows,
  type ChipColumnKey, type ChipFilters, type ChipRow, type ChipSort, type ChipSortKey,
} from '../utils/chipList';

/** Estado da lista de chips: filtros, ordenação, página, seleção e colunas (persistidas). */
export function useChipList(rows: ChipRow[]) {
  const [filters, setFilters] = useState<ChipFilters>(emptyChipFilters);
  const [sort, setSort] = useState<ChipSort>({ key: 'number', direction: 'asc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [rawSelected, setSelected] = useState<Set<string>>(new Set());
  const [columns, setColumns] = useState<ChipColumnKey[]>(() => loadChipColumns());

  const filtered = useMemo(() => sortChipRows(filterChipRows(rows, filters), sort), [rows, filters, sort]);
  const counts = useMemo(() => chipCounts(rows, filters), [rows, filters]);
  const paged = useMemo(() => paginateRows(filtered, page, pageSize), [filtered, page, pageSize]);
  const selected = useMemo(() => { const ids = new Set(rows.map(row => row.sim.id)); return new Set([...rawSelected].filter(id => ids.has(id))); }, [rows, rawSelected]);

  const updateFilters = useCallback((patch: Partial<ChipFilters>) => { setFilters(previous => ({ ...previous, ...patch })); setPage(1); }, []);
  const changePageSize = useCallback((size: number) => { setPageSize(size); setPage(1); }, []);
  const toggleSort = useCallback((key: ChipSortKey) => setSort(previous => (previous.key === key ? { key, direction: previous.direction === 'asc' ? 'desc' : 'asc' } : { key, direction: 'asc' })), []);
  const toggleColumn = useCallback((key: ChipColumnKey) => setColumns(previous => {
    const next = parseChipColumnPrefs(JSON.stringify(previous.includes(key) ? previous.filter(item => item !== key) : [...previous, key]));
    saveChipColumns(next); return next;
  }), []);
  const toggle = (set: Set<string>, id: string) => { const next = new Set(set); if (next.has(id)) next.delete(id); else next.add(id); return next; };
  const selection = {
    selected,
    toggleSelected: (id: string) => setSelected(previous => toggle(previous, id)),
    togglePage: (ids: string[], checked: boolean) => setSelected(previous => { const next = new Set(previous); ids.forEach(id => (checked ? next.add(id) : next.delete(id))); return next; }),
  };
  return { filters, updateFilters, sort, toggleSort, page: paged.page, setPage, pageSize, setPageSize: changePageSize, paged, filtered, counts, selection, clearSelection: () => setSelected(new Set()), columns, toggleColumn };
}
export type ChipSelection = ReturnType<typeof useChipList>['selection'];
