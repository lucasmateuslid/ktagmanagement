import React from 'react';
import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react';
import { Checkbox, IconButton } from '../../../components/ui';
import { cn } from '../../../lib/utils';
import { COLUMN_DEFS, formatRelative, providerLabel, type ColumnKey, type SortKey, type SortState, type TrackerRow } from '../utils/trackerList';
import { TrackerExpandedRow } from './TrackerExpandedRow';
import { TrackerRowActions, type RowActionHandlers } from './TrackerRowActions';
import { TrackerStatusIcons } from './trackerStatus';

export type ListSelection = {
  selected: Set<string>;
  expanded: Set<string>;
  toggleSelected: (id: string) => void;
  togglePage: (ids: string[], checked: boolean) => void;
  toggleExpanded: (id: string) => void;
};

type TableProps = { rows: TrackerRow[]; columns: ColumnKey[]; sort: SortState; onSort: (key: SortKey) => void; selection: ListSelection; handlers: RowActionHandlers; onOpenDetails: (row: TrackerRow) => void };

const SORTABLE: Partial<Record<ColumnKey, SortKey>> = { code: 'code', model: 'model', imei: 'imei', chip: 'chip', vehicle: 'vehicle', stock: 'stock', lastConnection: 'lastConnection', lastPosition: 'lastPosition' };
const dateTitle = (at?: number | null) => (at ? new Date(at).toLocaleString('pt-BR') : 'Sem registro');

/** Células compartilhadas entre a tabela e os cartões, para nenhum campo se perder no mobile. */
export const Cells = {
  Model: ({ row }: { row: TrackerRow }) => <><span className="block font-medium text-fg-1">{row.tracker.manufacturer}</span><span className="block text-caption text-fg-2">{row.tracker.modelName}</span></>,
  Chip: ({ row }: { row: TrackerRow }) => row.sim
    ? <><span className="block text-fg-1">{row.sim.phoneNumber || 'Sem número'}</span><span className="block text-caption text-fg-2">{providerLabel(row.sim.provider) || 'Operadora não informada'}</span></>
    : <span className="text-fg-3">Sem chip</span>,
  Vehicle: ({ row }: { row: TrackerRow }) => row.vehicle
    ? <><span className="block font-mono text-sm text-fg-1">{row.vehicle.plate}</span><span className="block truncate text-caption text-fg-2">{row.vehicle.model}</span></>
    : <span className="text-fg-3">Não associado</span>,
  Stock: ({ row }: { row: TrackerRow }) => <><span className="block text-fg-1">{row.tracker.stockId || 'Sem estoque'}</span><span className="block text-caption text-fg-2">{row.tracker.batch || 'Sem lote'}</span></>,
  Time: ({ at }: { at?: number | null }) => <span title={dateTitle(at)} className={cn('tabular-nums', at ? 'text-fg-1' : 'text-fg-3')}>{formatRelative(at)}</span>,
};

export const ImeiButton = ({ row, onOpen }: { row: TrackerRow; onOpen: (row: TrackerRow) => void }) => (
  <button type="button" onClick={() => onOpen(row)} className="inline-flex min-h-10 items-center rounded-md font-mono text-sm text-fg-1 underline decoration-line-strong underline-offset-4 hover:decoration-accent">
    {row.tracker.imei}
  </button>
);

export function TrackersTable({ rows, columns, sort, onSort, selection, handlers, onOpenDetails }: TableProps) {
  const visible = COLUMN_DEFS.filter(column => columns.includes(column.key));
  const ids = rows.map(row => row.tracker.id);
  const selectedOnPage = ids.filter(id => selection.selected.has(id)).length;
  const span = visible.length + 3;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-line bg-surface-2">
            <th scope="col" className="w-12 px-1">
              <Checkbox className="h-10 w-10 justify-center" aria-label="Selecionar todos desta página" checked={ids.length > 0 && selectedOnPage === ids.length} indeterminate={selectedOnPage > 0 && selectedOnPage < ids.length} onChange={checked => selection.togglePage(ids, checked)} />
            </th>
            <th scope="col" className="w-10 px-1"><span className="sr-only">Expandir</span></th>
            {visible.map(column => {
              const key = SORTABLE[column.key];
              const active = key && sort.key === key;
              return (
                <th key={column.key} scope="col" aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined} className="whitespace-nowrap px-1.5 py-1 text-caption font-medium text-fg-2">
                  {key ? (
                    <button type="button" onClick={() => onSort(key)} className="inline-flex min-h-10 min-w-10 items-center gap-1 rounded-md font-medium hover:text-fg-1">
                      {column.label}
                      {active ? (sort.direction === 'asc' ? <ArrowUp size={14} aria-hidden /> : <ArrowDown size={14} aria-hidden />) : null}
                    </button>
                  ) : column.label}
                </th>
              );
            })}
            <th scope="col" className="w-12 px-1"><span className="sr-only">Ações</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const id = row.tracker.id;
            const isOpen = selection.expanded.has(id);
            return (
              <React.Fragment key={id}>
                <tr className={cn('border-b border-line transition-colors duration-quick hover:bg-surface-2', !row.active && 'text-fg-2')}>
                  <td className="px-1"><Checkbox className="h-10 w-10 justify-center" aria-label={`Selecionar ${row.tracker.imei}`} checked={selection.selected.has(id)} onChange={() => selection.toggleSelected(id)} /></td>
                  <td className="px-1">
                    <IconButton aria-label={`${isOpen ? 'Recolher' : 'Expandir'} detalhes de ${row.tracker.imei}`} aria-expanded={isOpen} onClick={() => selection.toggleExpanded(id)}
                      icon={<ChevronRight size={18} aria-hidden className={cn('transition-transform duration-quick', isOpen && 'rotate-90')} />} />
                  </td>
                  {visible.map(column => (
                    <td key={column.key} className="max-w-56 whitespace-nowrap px-1.5 py-2 align-middle">
                      {column.key === 'code' && <span className="font-mono text-caption">{row.code}</span>}
                      {column.key === 'model' && <Cells.Model row={row} />}
                      {column.key === 'imei' && <ImeiButton row={row} onOpen={onOpenDetails} />}
                      {column.key === 'chip' && <Cells.Chip row={row} />}
                      {column.key === 'vehicle' && <Cells.Vehicle row={row} />}
                      {column.key === 'stock' && <Cells.Stock row={row} />}
                      {column.key === 'lastConnection' && <Cells.Time at={row.status?.lastConnectionAt} />}
                      {column.key === 'lastPosition' && <Cells.Time at={row.status?.lastPositionAt} />}
                      {column.key === 'status' && <TrackerStatusIcons row={row} />}
                    </td>
                  ))}
                  <td className="px-1"><TrackerRowActions row={row} handlers={handlers} /></td>
                </tr>
                {isOpen && <tr className="border-b border-line bg-surface-2"><td colSpan={span} className="px-6 py-4"><TrackerExpandedRow row={row} /></td></tr>}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
