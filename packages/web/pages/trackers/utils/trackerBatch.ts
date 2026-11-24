import { isValidIccid, isValidPhone, normalizeEquipmentIdentifier, normalizeIccid, normalizePhone } from '@ktag/shared';
import { digitsOnly, readBatchLines } from './batchCommon';

/** Formato de cada linha: só IMEI, IMEI + ICCID de chip já cadastrado, ou IMEI + ICCID + número (cadastra o chip junto). */
export type TrackerBatchFormat = 'imei' | 'imei_iccid' | 'imei_iccid_phone';

export type TrackerBatchRow = {
  line: number; raw: string; valid: boolean; error?: string;
  imei: string; iccid?: string; phoneNumber?: string;
};

export const BATCH_LIMIT = 500;
export const TRACKER_BATCH_HINT: Record<TrackerBatchFormat, { expected: string; example: string }> = {
  imei: { expected: 'IMEI', example: '490154203237518\n356938035643809' },
  imei_iccid: { expected: 'IMEI ICCID', example: '490154203237518 8955170000000000011\n356938035643809 8955170000000000029' },
  imei_iccid_phone: { expected: 'IMEI ICCID NUMERO', example: '490154203237518 8955170000000000011 84999990001\n356938035643809 8955170000000000029 84999990002' },
};

const imeiError = (value: string): string | null => {
  try { normalizeEquipmentIdentifier('imei', value); return null; } catch (error) { return error instanceof Error ? error.message : 'IMEI inválido.'; }
};

/**
 * Analisa o texto colado: normaliza, valida cada linha e marca repetições (a segunda ocorrência falha).
 * `existingImeis` / `existingIccids` (opcionais) antecipam conflitos que o servidor também checaria.
 */
export function parseTrackerBatch(text: string, format: TrackerBatchFormat, existing: { imeis?: Set<string>; iccids?: Set<string> } = {}): TrackerBatchRow[] {
  const maxTokens = format === 'imei' ? 1 : format === 'imei_iccid' ? 2 : 3;
  const firstSeen = { imei: new Map<string, number>(), iccid: new Map<string, number>() };
  return readBatchLines(text).map(({ line, raw, tokens }) => {
    const imei = digitsOnly(tokens[0] ?? '');
    const iccid = tokens[1] !== undefined ? normalizeIccid(tokens[1]) : undefined;
    const phoneNumber = tokens[2] !== undefined ? normalizePhone(tokens[2]) : undefined;
    const row: TrackerBatchRow = { line, raw, valid: false, imei, ...(iccid ? { iccid } : {}), ...(phoneNumber ? { phoneNumber } : {}) };
    const fail = (error: string) => ({ ...row, error });

    if (tokens.length > maxTokens) return fail(`Muitas colunas: esperado ${TRACKER_BATCH_HINT[format].expected}.`);
    const problem = imeiError(imei);
    if (problem) return fail(problem);
    if (format !== 'imei') {
      if (tokens[1] === undefined) return fail('Informe o ICCID do chip depois do IMEI.');
      if (!isValidIccid(iccid)) return fail(`ICCID inválido: ${tokens[1]} (use de 18 a 22 dígitos).`);
    }
    if (phoneNumber && !isValidPhone(phoneNumber)) return fail('Número da linha deve conter DDD e 10 ou 11 dígitos.');

    const imeiLine = firstSeen.imei.get(imei);
    if (imeiLine) return fail(`IMEI repetido (já na linha ${imeiLine}).`);
    firstSeen.imei.set(imei, line);
    if (existing.imeis?.has(imei)) return fail('IMEI já cadastrado nesta empresa.');
    if (iccid) {
      const iccidLine = firstSeen.iccid.get(iccid);
      if (iccidLine) return fail(`ICCID repetido (já na linha ${iccidLine}).`);
      firstSeen.iccid.set(iccid, line);
      if (format === 'imei_iccid_phone' && existing.iccids?.has(iccid)) return fail('ICCID já cadastrado nesta empresa.');
    }
    return { ...row, valid: true };
  });
}

export const summarizeBatch = (rows: Array<{ valid: boolean }>) => ({ total: rows.length, valid: rows.filter(row => row.valid).length, invalid: rows.filter(row => !row.valid).length });

/** Itens no contrato de POST /api/trackers/batch (só as linhas válidas, na ordem). */
export const toBatchItems = (rows: TrackerBatchRow[], format: TrackerBatchFormat) =>
  rows.filter(row => row.valid).map(row => (format === 'imei' ? { imei: row.imei } : { imei: row.imei, iccid: row.iccid, ...(row.phoneNumber ? { phoneNumber: row.phoneNumber } : {}) }));

/** Edição em lote usa só os IMEIs (um por linha, demais colunas ignoradas). */
export const parseImeiList = (text: string, existing?: Set<string>): TrackerBatchRow[] =>
  parseTrackerBatch(text.split(/\r?\n/).map(line => line.trim().split(/[\s;,]+/)[0] ?? '').join('\n'), 'imei', {}).map(row => (row.valid && existing && !existing.has(row.imei) ? { ...row, valid: false, error: 'IMEI não cadastrado.' } : row));
