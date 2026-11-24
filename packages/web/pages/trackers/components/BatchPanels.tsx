import React from 'react';
import { CheckCircle2, Info, XCircle } from 'lucide-react';
import { Badge, Field, FormSection, Textarea } from '../../../components/ui';
import type { BatchOutcome } from '../utils/batchCommon';

type PreviewRow = { line: number; raw: string; valid: boolean; error?: string };
const MAX_SHOWN = 100;

/** Campo "Dados" do lote: formato esperado, área de colagem, pré-visualização e resultado por linha. */
export function BatchDataSection({ expected, example, note, text, onText, rows, outcomes, disabled }: {
  expected: string; example: string; note?: string; text: string; onText: (value: string) => void;
  rows: PreviewRow[]; outcomes: BatchOutcome[] | null; disabled?: boolean;
}) {
  const valid = rows.filter(row => row.valid).length; const invalid = rows.length - valid;
  return (
    <FormSection title="Dados" description="Cole as linhas da planilha. Colunas separadas por espaço, tab, ponto e vírgula ou vírgula." className="xl:col-span-2">
      <div className="flex items-start gap-2 rounded-xl border border-line bg-surface-2 p-3 text-sm text-fg-1 sm:col-span-2" role="note">
        <Info size={16} aria-hidden className="mt-0.5 shrink-0 text-info" />
        <p>Formato esperado: <span className="font-mono font-medium">{expected}</span>{note ? ` — ${note}` : ''}. Uma linha por registro (máximo de 500).</p>
      </div>
      <Field label="Dados" required className="sm:col-span-2" hint="Linhas que não puderem ser inseridas serão mantidas aqui para você corrigir.">
        <Textarea rows={10} className="font-mono" placeholder={example} value={text} disabled={disabled} spellCheck={false} onChange={event => onText(event.target.value)} />
      </Field>

      {rows.length > 0 && (
        <div className="space-y-2 sm:col-span-2" aria-live="polite">
          <p className="text-sm text-fg-1"><span className="font-medium">Pré-visualização:</span> {valid} {valid === 1 ? 'linha válida' : 'linhas válidas'}{invalid > 0 ? `, ${invalid} com erro` : ''}.</p>
          <PreviewTable rows={rows.slice(0, MAX_SHOWN).map(row => ({ line: row.line, raw: row.raw, ok: row.valid, message: row.valid ? 'Válida' : row.error || 'Linha inválida.' }))} />
          {rows.length > MAX_SHOWN && <p className="text-caption text-fg-2">Mostrando as primeiras {MAX_SHOWN} de {rows.length} linhas.</p>}
        </div>
      )}

      {outcomes && (
        <div className="space-y-2 sm:col-span-2" aria-live="polite">
          <p className="text-sm text-fg-1"><span className="font-medium">Resultado do envio:</span> {outcomes.filter(item => item.ok).length} {outcomes.filter(item => item.ok).length === 1 ? 'linha concluída' : 'linhas concluídas'}, {outcomes.filter(item => !item.ok).length} com falha (mantidas no campo acima).</p>
          <PreviewTable rows={outcomes.slice(0, MAX_SHOWN)} />
        </div>
      )}
    </FormSection>
  );
}

function PreviewTable({ rows }: { rows: Array<{ line: number; raw: string; ok: boolean; message: string }> }) {
  return (
    <div className="max-h-72 overflow-auto rounded-xl border border-line">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="sticky top-0 bg-surface-2 text-caption text-fg-2">
          <tr><th scope="col" className="px-3 py-2 font-medium">Linha</th><th scope="col" className="px-3 py-2 font-medium">Conteúdo</th><th scope="col" className="px-3 py-2 font-medium">Situação</th></tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.line} className="border-t border-line align-top">
              <td className="px-3 py-2 tabular-nums text-fg-2">{row.line}</td>
              <td className="max-w-48 truncate px-3 py-2 font-mono text-caption text-fg-1" title={row.raw}>{row.raw}</td>
              <td className="px-3 py-2">
                <Badge tone={row.ok ? 'emerald' : 'red'} size="xs" icon={row.ok ? <CheckCircle2 size={12} aria-hidden /> : <XCircle size={12} aria-hidden />}>{row.ok ? row.message : 'Erro'}</Badge>
                {!row.ok && <span className="mt-1 block text-caption text-fg-2">{row.message}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
