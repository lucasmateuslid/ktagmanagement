/** Peças comuns do cadastro em lote (equipamentos e chips): linhas coladas da planilha e resultado por linha. */

export type BatchLine = { line: number; raw: string; tokens: string[] };
export type BatchOutcome = { line: number; raw: string; ok: boolean; message: string };

/** Separadores aceitos entre colunas: espaço, tab, ponto e vírgula e vírgula. */
export const splitBatchLine = (raw: string): string[] => raw.split(/[\s;,]+/).map(token => token.trim()).filter(Boolean);

/** Linhas não vazias, com o número da linha original (1-based) preservado. */
export function readBatchLines(text: string): BatchLine[] {
  return text.split(/\r?\n/).flatMap((raw, index) => {
    const tokens = splitBatchLine(raw);
    return tokens.length ? [{ line: index + 1, raw: raw.trim(), tokens }] : [];
  });
}

export const digitsOnly = (value: string) => value.replace(/\D/g, '');

/**
 * Cruza o retorno do servidor (`row` = posição 1-based entre as linhas enviadas) com as linhas da tela.
 * Linhas inválidas na pré-visualização nunca foram enviadas e entram como falha.
 */
export function mergeBatchOutcomes(
  rows: Array<{ line: number; raw: string; valid: boolean; error?: string }>,
  serverErrors: Array<{ row: number; error: string }>,
  okMessage = 'Cadastrada',
): BatchOutcome[] {
  const sent = rows.filter(row => row.valid);
  const failed = new Map(serverErrors.map(item => [item.row, item.error]));
  const sentIndex = new Map(sent.map((row, index) => [row.line, index + 1]));
  return rows.map(row => {
    if (!row.valid) return { line: row.line, raw: row.raw, ok: false, message: row.error || 'Linha inválida.' };
    const error = failed.get(sentIndex.get(row.line) ?? -1);
    return error ? { line: row.line, raw: row.raw, ok: false, message: error } : { line: row.line, raw: row.raw, ok: true, message: okMessage };
  });
}

/** O que sobra no campo "Dados" depois de salvar: só as linhas que falharam, no texto original. */
export const remainingBatchText = (outcomes: BatchOutcome[]): string => outcomes.filter(outcome => !outcome.ok).map(outcome => outcome.raw).join('\n');
