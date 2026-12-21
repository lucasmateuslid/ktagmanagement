import React from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Badge, Checkbox } from '../../../components/ui';
import type { ChipSelection } from '../hooks/useChipList';
import { normalizeChipStatus, providerLabel, statusLabel } from '../utils/chipForm';
import { CHIP_COLUMNS, formatMoney, type ChipColumnKey, type ChipRow, type ChipSort, type ChipSortKey } from '../utils/chipList';
import { ChipRowActions, type ChipActionHandlers } from './ChipRowActions';

export const STATUS_TONE = { in_stock: 'neutral', reserved: 'blue', installed: 'emerald', maintenance: 'accent', returned: 'neutral', retired: 'red' } as const;
export const ChipStatusBadge = ({ row }: { row: ChipRow }) => <Badge tone={STATUS_TONE[normalizeChipStatus(row.sim.status)]} size="xs">{statusLabel(row.sim.status)}</Badge>;
export const NumberButton = ({ row, onOpen }: { row: ChipRow; onOpen: (row: ChipRow) => void }) => (
  <button type="button" onClick={() => onOpen(row)} className="inline-flex min-h-10 items-center rounded-md text-sm text-fg-1 underline decoration-line-strong underline-offset-4 hover:decoration-accent">{row.sim.phoneNumber || 'Sem número'}</button>
);

type Props = { rows: ChipRow[]; columns: ChipColumnKey[]; sort: ChipSort; onSort: (key: ChipSortKey) => void; selection: ChipSelection; handlers: ChipActionHandlers };

export function ChipsTable({ rows, columns, sort, onSort, selection, handlers }: Props) {
  const visible = CHIP_COLUMNS.filter(column => columns.includes(column.key));
  const ids = rows.map(row => row.sim.id);
  const selectedOnPage = ids.filter(id => selection.selected.has(id)).length;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-line bg-surface-2">
            <th scope="col" className="w-12 px-1"><Checkbox className="h-10 w-10 justify-center" aria-label="Selecionar todos desta página" checked={ids.length > 0 && selectedOnPage === ids.length} indeterminate={selectedOnPage > 0 && selectedOnPage < ids.length} onChange={checked => selection.togglePage(ids, checked)} /></th>
            {visible.map(column => {
              const active = sort.key === column.key;
              const numeric = column.key === 'dataMb' || column.key === 'value';
              return (
                <th key={column.key} scope="col" aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined} className={`whitespace-nowrap px-2 py-1 text-caption font-medium text-fg-2 ${numeric ? 'text-right' : ''}`}>
                  <button type="button" onClick={() => onSort(column.key)} className="inline-flex min-h-10 min-w-10 items-center gap-1 rounded-md font-medium hover:text-fg-1">
                    {column.label}{active ? (sort.direction === 'asc' ? <ArrowUp size={14} aria-hidden /> : <ArrowDown size={14} aria-hidden />) : null}
                  </button>
                </th>
              );
            })}
            <th scope="col" className="w-12 px-1"><span className="sr-only">Ações</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.sim.id} className="border-b border-line transition-colors duration-quick hover:bg-surface-2">
              <td className="px-1"><Checkbox className="h-10 w-10 justify-center" aria-label={`Selecionar ${row.sim.phoneNumber || row.sim.iccid}`} checked={selection.selected.has(row.sim.id)} onChange={() => selection.toggleSelected(row.sim.id)} /></td>
              {visible.map(column => (
                <td key={column.key} className={`max-w-56 whitespace-nowrap px-2 py-2 align-middle ${column.key === 'dataMb' || column.key === 'value' ? 'text-right tabular-nums' : ''}`}>
                  {column.key === 'code' && <span className="font-mono text-caption">{row.code}</span>}
                  {column.key === 'supplier' && (row.supplierName || <span className="text-fg-3">Sem broker</span>)}
                  {column.key === 'provider' && (providerLabel(row.sim.provider) || <span className="text-fg-3">Não informada</span>)}
                  {column.key === 'number' && <NumberButton row={row} onOpen={handlers.onDetails} />}
                  {column.key === 'iccid' && <span className="font-mono text-caption text-fg-1">{row.sim.iccid}</span>}
                  {column.key === 'status' && <ChipStatusBadge row={row} />}
                  {column.key === 'dataMb' && (row.sim.dataMb != null ? row.sim.dataMb.toLocaleString('pt-BR') : <span className="text-fg-3">–</span>)}
                  {column.key === 'value' && formatMoney(row.sim.monthlyCost)}
                </td>
              ))}
              <td className="px-1"><ChipRowActions row={row} handlers={handlers} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
