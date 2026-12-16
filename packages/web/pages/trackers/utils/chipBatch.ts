import { isValidPhone, normalizeIccid, normalizePhone, isValidIccid } from '@ktag/shared';
import { readBatchLines } from './batchCommon';

export type ChipBatchRow = { line: number; raw: string; valid: boolean; error?: string; iccid: string; phoneNumber?: string };

export const CHIP_BATCH_HINT = { expected: 'ICCID NUMERO', example: '8955170000000000011 84999990001\n8955170000000000029 84999990002' };

/** Linhas "ICCID NUMERO" (número opcional). `existingIccids` antecipa duplicidade já cadastrada. */
export function parseChipBatch(text: string, existingIccids: Set<string> = new Set()): ChipBatchRow[] {
  const seen = new Map<string, number>();
  return readBatchLines(text).map(({ line, raw, tokens }) => {
    const iccid = normalizeIccid(tokens[0]);
    const phoneNumber = tokens[1] !== undefined ? normalizePhone(tokens[1]) : undefined;
    const row: ChipBatchRow = { line, raw, valid: false, iccid, ...(phoneNumber ? { phoneNumber } : {}) };
    const fail = (error: string) => ({ ...row, error });
    if (tokens.length > 2) return fail(`Muitas colunas: esperado ${CHIP_BATCH_HINT.expected}.`);
    if (!isValidIccid(iccid)) return fail(`ICCID inválido: ${tokens[0]} (use de 18 a 22 dígitos).`);
    if (phoneNumber && !isValidPhone(phoneNumber)) return fail('Número da linha deve conter DDD e 10 ou 11 dígitos.');
    const first = seen.get(iccid);
    if (first) return fail(`ICCID repetido (já na linha ${first}).`);
    seen.set(iccid, line);
    if (existingIccids.has(iccid)) return fail('ICCID já cadastrado nesta empresa.');
    return { ...row, valid: true };
  });
}

/** Edição em lote: só os ICCIDs, e todos precisam existir. */
export function parseChipIccidList(text: string, existingIccids: Set<string>): ChipBatchRow[] {
  return parseChipBatch(text.split(/\r?\n/).map(line => line.trim().split(/[\s;,]+/)[0] ?? '').join('\n'))
    .map(row => (row.valid && !existingIccids.has(row.iccid) ? { ...row, valid: false, error: 'ICCID não cadastrado.' } : row));
}
