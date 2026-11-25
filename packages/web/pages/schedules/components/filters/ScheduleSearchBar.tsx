import React from 'react';
import { FileSpreadsheet, FileText, Search } from 'lucide-react';

interface ScheduleSearchBarProps {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  /** Mostra o período (De/Até) e a exportação. */
  isPrivileged: boolean;
  onExportPDF: () => void;
  onExportExcel: () => void;
  isExporting: boolean;
  filterStartDate?: string;
  setFilterStartDate?: (date: string) => void;
  filterEndDate?: string;
  setFilterEndDate?: (date: string) => void;
}

const dateBox = 'flex h-11 min-w-0 flex-1 items-center xl:w-44 xl:flex-none rounded-xl border border-line bg-surface px-3 shadow-sm transition-colors duration-quick focus-within:border-primary-500 focus-within:ring-2 focus-within:ring-primary-500/30 xl:rounded-2xl';
const iconButton = 'flex h-11 flex-1 items-center justify-center rounded-xl border border-line bg-surface p-3 text-fg-3 shadow-sm transition-colors duration-quick disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:w-11 sm:flex-none xl:rounded-2xl';

export const ScheduleSearchBar: React.FC<ScheduleSearchBarProps> = ({
  searchTerm, setSearchTerm, isPrivileged, onExportPDF, onExportExcel, isExporting,
  filterStartDate, setFilterStartDate, filterEndDate, setFilterEndDate,
}) => (
  <div className="flex w-full min-w-0 flex-1 flex-col items-start gap-3 xl:flex-row xl:flex-wrap xl:items-center xl:justify-end">
    <div className="relative order-1 w-full xl:order-2 xl:min-w-[14rem] xl:max-w-xs xl:flex-1">
      <Search size={16} aria-hidden className="absolute left-4 top-1/2 -translate-y-1/2 text-fg-3" />
      <input
        type="search"
        aria-label="Buscar solicitações"
        placeholder="Buscar solicitações..."
        value={searchTerm}
        onChange={event => setSearchTerm(event.target.value)}
        className="h-11 w-full rounded-xl border border-line bg-surface py-3 pl-10 pr-4 text-xs font-bold text-fg-1 shadow-sm outline-none transition-colors duration-quick placeholder:text-fg-3 focus-visible:border-primary-500 focus-visible:ring-2 focus-visible:ring-primary-500/30 xl:rounded-2xl"
      />
    </div>

    <div className="order-2 flex w-full min-w-0 flex-col gap-3 sm:flex-row xl:order-1 xl:w-auto">
      {isPrivileged && setFilterStartDate && setFilterEndDate && (
        <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row">
          <label className={dateBox}>
            <span className="mr-2 shrink-0 text-2xs font-black uppercase text-fg-3">De</span>
            <input type="date" value={filterStartDate ?? ''} onChange={event => setFilterStartDate(event.target.value)} className="w-full min-w-0 bg-transparent text-xs font-bold text-fg-1 outline-none" />
          </label>
          <label className={dateBox}>
            <span className="mr-2 shrink-0 text-2xs font-black uppercase text-fg-3">Até</span>
            <input type="date" value={filterEndDate ?? ''} onChange={event => setFilterEndDate(event.target.value)} className="w-full min-w-0 bg-transparent text-xs font-bold text-fg-1 outline-none" />
          </label>
        </div>
      )}
      {isPrivileged && (
        <div className="flex w-full gap-2 sm:w-auto">
          <button type="button" onClick={onExportPDF} disabled={isExporting} title="Baixar PDF operacional" aria-label="Baixar PDF operacional" className={`${iconButton} hover:border-red-500/30 hover:text-red-500`}><FileText size={18} aria-hidden /></button>
          <button type="button" onClick={onExportExcel} disabled={isExporting} title="Baixar planilha Excel" aria-label="Baixar planilha Excel" className={`${iconButton} hover:border-emerald-500/30 hover:text-emerald-500`}><FileSpreadsheet size={18} aria-hidden /></button>
        </div>
      )}
    </div>
  </div>
);
