import React from 'react';
import { Check, Columns3, Download, FileCode, FileSpreadsheet, FileText, RefreshCw, Trash2 } from 'lucide-react';
import { Button, DropdownMenu, SearchBar } from '../../../components/ui';
import { COLUMN_DEFS, type ColumnKey } from '../utils/trackerList';

type Props = {
  search: string; onSearch: (value: string) => void;
  onCheckStatus: () => void; checking: boolean;
  onExport: { pdf: () => void; excel: () => void; csv: () => void }; exporting: boolean; exportLabel: string;
  columns: ColumnKey[]; onToggleColumn: (key: ColumnKey) => void; showColumns: boolean;
  selectedCount: number; onBatchRemove: () => void;
};

export function TrackerToolbar({ search, onSearch, onCheckStatus, checking, onExport, exporting, exportLabel, columns, onToggleColumn, showColumns, selectedCount, onBatchRemove }: Props) {
  return (
    <div className="space-y-3">
      <SearchBar sticky={false} value={search} onChange={onSearch} placeholder="Buscar por IMEI, modelo, chip ou placa" label="Buscar equipamentos" />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" loading={checking} onClick={onCheckStatus}><RefreshCw size={16} aria-hidden /> Verificar status</Button>
        <DropdownMenu align="start" trigger={<Button type="button" variant="outline" loading={exporting}><Download size={16} aria-hidden /> {exportLabel}</Button>}
          items={[
            { key: 'pdf', label: 'PDF', icon: <FileText size={16} aria-hidden />, onSelect: onExport.pdf },
            { key: 'xlsx', label: 'Excel', icon: <FileSpreadsheet size={16} aria-hidden />, onSelect: onExport.excel },
            { key: 'csv', label: 'CSV', icon: <FileCode size={16} aria-hidden />, onSelect: onExport.csv },
          ]} />
        {showColumns && (
          <DropdownMenu align="start" trigger={<Button type="button" variant="outline"><Columns3 size={16} aria-hidden /> Colunas</Button>}
            items={COLUMN_DEFS.map(column => ({
              key: column.key, label: column.label, disabled: column.locked,
              icon: columns.includes(column.key) ? <Check size={16} aria-hidden /> : <span className="inline-block w-4" aria-hidden />,
              description: column.locked ? 'Sempre visível' : columns.includes(column.key) ? 'Visível' : 'Oculta',
              onSelect: () => onToggleColumn(column.key),
            }))} />
        )}
        {selectedCount > 0 && (
          <Button type="button" variant="danger" className="sm:ml-auto" onClick={onBatchRemove}><Trash2 size={16} aria-hidden /> Remoção em lote ({selectedCount})</Button>
        )}
      </div>
    </div>
  );
}
