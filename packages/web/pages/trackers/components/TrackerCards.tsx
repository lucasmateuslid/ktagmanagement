import React from 'react';
import { ChevronDown } from 'lucide-react';
import { Checkbox } from '../../../components/ui';
import { cn } from '../../../lib/utils';
import type { TrackerRow } from '../utils/trackerList';
import { TrackerExpandedRow } from './TrackerExpandedRow';
import { TrackerRowActions, type RowActionHandlers } from './TrackerRowActions';
import { Cells, ImeiButton, type ListSelection } from './TrackersTable';
import { statusItems, TONE_TEXT } from './trackerStatus';

/** Lista de cartões (< xl): todos os campos da tabela, com o status escrito por extenso. */
export function TrackerCards({ rows, selection, handlers, onOpenDetails }: { rows: TrackerRow[]; selection: ListSelection; handlers: RowActionHandlers; onOpenDetails: (row: TrackerRow) => void }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map(row => {
        const id = row.tracker.id;
        const isOpen = selection.expanded.has(id);
        return (
          <li key={id} className={cn('p-4', !row.active && 'bg-surface-2/50')}>
            <div className="flex items-start gap-1">
              <Checkbox className="h-10 w-10 shrink-0 justify-center" aria-label={`Selecionar ${row.tracker.imei}`} checked={selection.selected.has(id)} onChange={() => selection.toggleSelected(id)} />
              <div className="min-w-0 flex-1 pt-1">
                <p className="text-sm"><Cells.Model row={row} /></p>
                <ImeiButton row={row} onOpen={onOpenDetails} />
                <span className="ml-2 font-mono text-caption text-fg-2">{row.code}</span>
              </div>
              <TrackerRowActions row={row} handlers={handlers} />
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 pl-11 text-sm">
              <div><dt className="text-caption text-fg-2">Chip</dt><dd><Cells.Chip row={row} /></dd></div>
              <div><dt className="text-caption text-fg-2">Veículo</dt><dd><Cells.Vehicle row={row} /></dd></div>
              <div><dt className="text-caption text-fg-2">Estoque</dt><dd><Cells.Stock row={row} /></dd></div>
              <div><dt className="text-caption text-fg-2">Última conexão</dt><dd><Cells.Time at={row.status?.lastConnectionAt} /></dd></div>
              <div><dt className="text-caption text-fg-2">Última posição</dt><dd><Cells.Time at={row.status?.lastPositionAt} /></dd></div>
            </dl>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 pl-11" aria-label="Status do equipamento">
              {statusItems(row).filter(item => ['comm', 'active'].includes(item.key) ? (item.key === 'comm' || !row.active) : true).map(({ key, Icon, tone, text }) => (
                <li key={key} className={cn('inline-flex items-center gap-1.5 text-caption', TONE_TEXT[tone])}><Icon size={14} aria-hidden /><span className="text-fg-1">{text}</span></li>
              ))}
            </ul>
            <button type="button" aria-expanded={isOpen} onClick={() => selection.toggleExpanded(id)} className="ml-10 mt-1 inline-flex min-h-10 items-center gap-1 rounded-md px-1 text-caption font-medium text-fg-2 hover:text-fg-1">
              {isOpen ? 'Menos detalhes' : 'Mais detalhes'} <ChevronDown size={14} aria-hidden className={cn('transition-transform duration-quick', isOpen && 'rotate-180')} />
            </button>
            {isOpen && <div className="mt-2 pl-11"><TrackerExpandedRow row={row} /></div>}
          </li>
        );
      })}
    </ul>
  );
}
