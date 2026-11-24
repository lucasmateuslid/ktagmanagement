import React from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { IconButton, Input, SearchBar, Tooltip } from '../../../../components/ui';

interface ScheduleSearchBarProps {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  isPrivileged: boolean;
  onExportPDF: () => void;
  onExportExcel: () => void;
  isExporting: boolean;
  filterDate?: string;
  setFilterDate?: (date: string) => void;
}

export const ScheduleSearchBar: React.FC<ScheduleSearchBarProps> = ({
  searchTerm, setSearchTerm, isPrivileged, onExportPDF, onExportExcel, isExporting, filterDate, setFilterDate,
}) => (
  <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center">
    <SearchBar
      sticky={false}
      className="min-w-0 flex-1"
      value={searchTerm}
      onChange={setSearchTerm}
      placeholder="Buscar por placa, cliente, endereço, telefone ou OS"
      label="Buscar agendamentos"
      actions={isPrivileged ? (
        <>
          <Tooltip content="Exportar PDF"><IconButton aria-label="Exportar PDF" icon={<FileText size={18} aria-hidden />} onClick={onExportPDF} disabled={isExporting} /></Tooltip>
          <Tooltip content="Exportar planilha"><IconButton aria-label="Exportar planilha" icon={<FileSpreadsheet size={18} aria-hidden />} onClick={onExportExcel} disabled={isExporting} /></Tooltip>
        </>
      ) : undefined}
    />
    {isPrivileged && setFilterDate && (
      <Input type="date" aria-label="Filtrar por data" value={filterDate ?? ''} onChange={e => setFilterDate(e.target.value)} className="sm:w-44" />
    )}
  </div>
);
