import { useState } from 'react';
import { useToast } from '../../../components/ui';
import { exportRowsToXlsx } from '../../../utils/excel';
import { toCsv } from '../../trackers/utils/trackerExport';
import { STATUS_LABEL } from '../utils/chipForm';
import { mapChipsToExportData, type ChipRow } from '../utils/chipList';

const stamp = () => new Date().toISOString().slice(0, 10);
const PDF_COLUMNS = ['Operadora', 'Número', 'ICCID', 'Status', 'MBytes', 'Valor', 'Equipamento'];

/** Exporta a seleção (ou, sem seleção, tudo que o filtro atual mostra) em PDF, Excel ou CSV. */
export function useChipExport(filtered: ChipRow[], selectedIds: Set<string>) {
  const [exporting, setExporting] = useState(false);
  const { toast } = useToast();
  const source = () => mapChipsToExportData(selectedIds.size ? filtered.filter(row => selectedIds.has(row.sim.id)) : filtered, status => STATUS_LABEL[status as keyof typeof STATUS_LABEL] ?? status);
  const run = async (kind: string, task: (data: ReturnType<typeof source>) => Promise<void> | void) => {
    const data = source();
    if (!data.length) { toast.warning('Nada para exportar', 'Nenhum chip corresponde aos filtros.'); return; }
    setExporting(true);
    try { await task(data); toast.success(`Exportação ${kind} concluída`, `${data.length} chip(s).`); }
    catch { toast.error(`Não foi possível exportar em ${kind}`, 'Tente novamente.'); }
    finally { setExporting(false); }
  };
  return {
    exporting,
    exportPdf: () => run('PDF', async data => {
      const { jsPDF } = await import('jspdf');
      const { default: autoTable } = await import('jspdf-autotable');
      const doc = new jsPDF('l', 'mm', 'a4');
      doc.setFontSize(16); doc.setTextColor(24, 24, 27); doc.text('Lista de chips', 14, 18);
      doc.setFontSize(9); doc.setTextColor(113, 113, 122); doc.text(`Total: ${data.length} | Gerado em: ${new Date().toLocaleString('pt-BR')}`, 14, 25);
      autoTable(doc, { startY: 30, head: [PDF_COLUMNS], body: data.map(row => PDF_COLUMNS.map(column => row[column])), theme: 'striped', headStyles: { fillColor: [24, 24, 27], textColor: [255, 255, 255] }, styles: { fontSize: 8 } });
      doc.save(`chips_${stamp()}.pdf`);
    }),
    exportExcel: () => run('Excel', data => exportRowsToXlsx(data, 'Chips', `chips_${stamp()}.xlsx`)),
    exportCsv: () => run('CSV', data => {
      const url = URL.createObjectURL(new Blob([toCsv(data)], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a'); link.href = url; link.download = `chips_${stamp()}.csv`;
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    }),
  };
}
