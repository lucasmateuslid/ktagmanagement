import React from 'react';
import { Checkbox } from '../../../components/ui';
import type { ChipSelection } from '../hooks/useChipList';
import { providerLabel } from '../utils/chipForm';
import { formatMoney, type ChipRow } from '../utils/chipList';
import { ChipRowActions, type ChipActionHandlers } from './ChipRowActions';
import { ChipStatusBadge, NumberButton } from './ChipsTable';

/** Lista de cartões (< xl): todos os campos da tabela. */
export function ChipCards({ rows, selection, handlers }: { rows: ChipRow[]; selection: ChipSelection; handlers: ChipActionHandlers }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map(row => (
        <li key={row.sim.id} className="p-4">
          <div className="flex items-start gap-1">
            <Checkbox className="h-10 w-10 shrink-0 justify-center" aria-label={`Selecionar ${row.sim.phoneNumber || row.sim.iccid}`} checked={selection.selected.has(row.sim.id)} onChange={() => selection.toggleSelected(row.sim.id)} />
            <div className="min-w-0 flex-1 pt-1">
              <NumberButton row={row} onOpen={handlers.onDetails} />
              <span className="block truncate font-mono text-caption text-fg-2">{row.sim.iccid}</span>
            </div>
            <ChipRowActions row={row} handlers={handlers} />
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 pl-11 text-sm">
            <div><dt className="text-caption text-fg-2">Status</dt><dd className="mt-0.5"><ChipStatusBadge row={row} /></dd></div>
            <div><dt className="text-caption text-fg-2">Operadora</dt><dd className="text-fg-1">{providerLabel(row.sim.provider) || '–'}</dd></div>
            <div><dt className="text-caption text-fg-2">Broker</dt><dd className="text-fg-1">{row.supplierName || <span className="text-fg-3">Sem broker</span>}</dd></div>
            <div><dt className="text-caption text-fg-2">Equipamento</dt><dd className="font-mono text-caption text-fg-1">{row.tracker?.imei || <span className="font-sans text-sm text-fg-3">Não associado</span>}</dd></div>
            <div><dt className="text-caption text-fg-2">MBytes</dt><dd className="tabular-nums text-fg-1">{row.sim.dataMb != null ? row.sim.dataMb.toLocaleString('pt-BR') : '–'}</dd></div>
            <div><dt className="text-caption text-fg-2">Valor</dt><dd className="tabular-nums text-fg-1">{formatMoney(row.sim.monthlyCost)}</dd></div>
          </dl>
        </li>
      ))}
    </ul>
  );
}
