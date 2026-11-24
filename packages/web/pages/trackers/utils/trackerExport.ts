import { COMMUNICATION_BAND_LABEL } from '@ktag/shared';
import type { TrackerRow } from './trackerList';

const formatDateTime = (at: number | null | undefined) => (at ? new Date(at).toLocaleString('pt-BR') : '');
const yesNo = (value: boolean | null | undefined, yes: string, no: string) => (value === true ? yes : value === false ? no : 'Sem informação');

export type ExportRow = Record<string, string>;

export const mapTrackersToExportData = (rows: TrackerRow[]): ExportRow[] => rows.map(({ tracker, status, sim, vehicle, supplierName, band, active, code }) => ({
  'Código': code,
  'Marca': tracker.manufacturer,
  'Modelo': tracker.modelName,
  'IMEI': tracker.imei,
  'Número de série': tracker.serialNumber || '',
  'Chip': sim?.phoneNumber || '',
  'ICCID': sim?.iccid || '',
  'Operadora': sim?.provider || '',
  'Veículo': vehicle ? `${vehicle.plate} - ${vehicle.model}` : 'Sem veículo',
  'Estoque': tracker.stockId || '',
  'Lote': tracker.batch || '',
  'Fornecedor': supplierName || '',
  'Situação': active ? 'Ativo' : 'Inativo',
  'Comunicação': COMMUNICATION_BAND_LABEL[band],
  'Última conexão': formatDateTime(status?.lastConnectionAt),
  'Última posição': formatDateTime(status?.lastPositionAt),
  'Ignição': yesNo(status?.ignition, 'Ligada', 'Desligada'),
  'Bloqueio': yesNo(status?.blocked, 'Bloqueado', 'Desbloqueado'),
  'Alimentação': yesNo(status?.charging, 'Carregando', 'Descarregando'),
  'Cadastro': formatDateTime(tracker.createdAt),
}));

/** CSV com aspas escapadas e BOM (Excel em português abre acentos corretamente). */
export function toCsv(data: ExportRow[]): string {
  if (!data.length) return '';
  const headers = Object.keys(data[0]);
  const cell = (value: unknown) => {
    let text = String(value ?? '');
    // Evita que a planilha interprete o conteúdo como fórmula.
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  return `${'\uFEFF'}${[headers.map(cell).join(';'), ...data.map(row => headers.map(header => cell(row[header])).join(';'))].join('\r\n')}`;
}

export const PDF_COLUMNS = ['Código', 'Marca', 'Modelo', 'IMEI', 'Chip', 'Veículo', 'Estoque', 'Comunicação', 'Última conexão'] as const;
