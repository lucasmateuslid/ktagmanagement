import { useState } from 'react';
import { useToast } from '../../../components/ui';
import { exportRowsToXlsx } from '../../../utils/excel';
import { mapTrackersToExportData, PDF_COLUMNS, toCsv } from '../utils/trackerExport';
import type { TrackerRow } from '../utils/trackerList';

const stamp = () => new Date().toISOString().slice(0, 10);

/** Exporta a seleção (ou, sem seleção, tudo que o filtro atual mostra) em PDF, Excel ou CSV. */
export function useTrackerExport(filteredRows: TrackerRow[], selectedIds: Set<string>) {
  const [exporting, setExporting] = useState(false);
  const { toast } = useToast();
  const source = () => {
    const rows = selectedIds.size ? filteredRows.filter(row => selectedIds.has(row.tracker.id)) : filteredRows;
    return mapTrackersToExportData(rows);
  };
  const run = async (kind: string, task: (data: ReturnType<typeof source>) => Promise<void> | void) => {
    const data = source();
    if (!data.length) { toast.warning('Nada para exportar', 'Nenhum equipamento corresponde aos filtros.'); return; }
    setExporting(true);
    try { await task(data); toast.success(`Exportação ${kind} concluída`, `${data.length} equipamento(s).`); }
    catch { toast.error(`Não foi possível exportar em ${kind}`, 'Tente novamente.'); }
    finally { setExporting(false); }
  };

  const exportPdf = () => run('PDF', async data => {
    const { jsPDF } = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable');
    const doc = new jsPDF('l', 'mm', 'a4');
    doc.setFontSize(16); doc.setTextColor(24, 24, 27);
    doc.text('Lista de equipamentos rastreadores', 14, 18);
    doc.setFontSize(9); doc.setTextColor(113, 113, 122);
    doc.text(`Total: ${data.length} | Gerado em: ${new Date().toLocaleString('pt-BR')}`, 14, 25);
    autoTable(doc, { startY: 30, head: [[...PDF_COLUMNS]], body: data.map(row => PDF_COLUMNS.map(column => row[column])), theme: 'striped', headStyles: { fillColor: [24, 24, 27], textColor: [255, 255, 255] }, styles: { fontSize: 8 } });
    doc.save(`equipamentos_${stamp()}.pdf`);
  });
  const exportExcel = () => run('Excel', data => exportRowsToXlsx(data, 'Equipamentos', `equipamentos_${stamp()}.xlsx`));
  const exportCsv = () => run('CSV', data => {
    const url = URL.createObjectURL(new Blob([toCsv(data)], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url; link.download = `equipamentos_${stamp()}.csv`;
    document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  });
  return { exporting, exportPdf, exportExcel, exportCsv };
}
