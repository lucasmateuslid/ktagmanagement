import * as React from 'react';
import { CalendarOff, Plus, Trash2, Undo2 } from 'lucide-react';
import type { UnavailabilityPeriod } from '@ktag/shared';
import { Badge, Button, Field, Input, Select } from '../../components/ui';
import { formatBrDate } from '../../utils/scheduleDates';
import {
  BLOCK_PERIOD_OPTIONS, blockFromDraft, blockPeriodLabel, emptyBlockDraft, sortBlocks, validateBlockDraft,
  type BlockDraft, type BlockErrors,
} from './utils/technicianForm';

interface Props {
  blocks: UnavailabilityPeriod[];
  onChange: (blocks: UnavailabilityPeriod[]) => void;
  /** Dias inteiros do cadastro antigo (`unavailableDates`), sem motivo. */
  legacyDates?: string[];
  onRemoveLegacy?: (date: string) => void;
  /** Cria um bloqueio novo para a data antiga e a tira da lista legada. */
  onConvertLegacy?: (date: string) => void;
  readOnly?: boolean;
  /** Prefixo dos ids de campo (vários editores na mesma tela). */
  idPrefix: string;
  today: string;
}

/** Lista e criação de bloqueios (dia inteiro, manhã, tarde ou horário específico) com motivo. */
export function BlocksEditor({ blocks, onChange, legacyDates = [], onRemoveLegacy, onConvertLegacy, readOnly, idPrefix, today }: Props) {
  const [draft, setDraft] = React.useState<BlockDraft>(emptyBlockDraft);
  const [errors, setErrors] = React.useState<BlockErrors>({});
  const patch = (changes: Partial<BlockDraft>) => { setDraft(current => ({ ...current, ...changes })); setErrors({}); };

  const add = () => {
    const found = validateBlockDraft(draft, today);
    setErrors(found);
    if (Object.keys(found).length) return;
    onChange(sortBlocks([...blocks, blockFromDraft(draft, crypto.randomUUID())]));
    setDraft(emptyBlockDraft());
  };

  const empty = blocks.length === 0 && legacyDates.length === 0;

  return (
    <div className="space-y-4">
      {empty ? (
        <p className="flex items-center gap-2 text-sm text-fg-2"><CalendarOff size={16} aria-hidden />Nenhum bloqueio futuro.</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {legacyDates.map(date => (
            <li key={`legacy-${date}`} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <span className="w-24 font-mono text-sm text-fg-1">{formatBrDate(date)}</span>
              <span className="min-w-0 flex-1 text-sm text-fg-2">Dia inteiro (legado) · sem motivo</span>
              <Badge tone="neutral" size="xs">Legado</Badge>
              {!readOnly && (
                <div className="flex items-center gap-1">
                  {onConvertLegacy && <Button type="button" variant="outline" size="sm" onClick={() => onConvertLegacy(date)}>Converter</Button>}
                  {onRemoveLegacy && <Button type="button" variant="ghost" size="icon" aria-label={`Remover bloqueio legado de ${formatBrDate(date)}`} className="text-danger" onClick={() => onRemoveLegacy(date)}><Trash2 size={16} aria-hidden /></Button>}
                </div>
              )}
            </li>
          ))}
          {blocks.map(block => (
            <li key={block.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <span className="w-24 font-mono text-sm text-fg-1">{formatBrDate(block.date)}</span>
              <span className="min-w-0 flex-1 text-sm text-fg-1">
                <span className="font-semibold">{blockPeriodLabel(block)}</span>
                {block.reason ? <span className="text-fg-2"> · {block.reason}</span> : null}
              </span>
              {!readOnly && <Button type="button" variant="ghost" size="icon" aria-label={`Remover bloqueio de ${formatBrDate(block.date)}`} className="text-danger" onClick={() => onChange(blocks.filter(item => item.id !== block.id))}><Trash2 size={16} aria-hidden /></Button>}
            </li>
          ))}
        </ul>
      )}

      {!readOnly && (
        <div className="rounded-xl border border-line-2 bg-surface-2 p-3 sm:p-4">
          <p className="m-eyebrow mb-3">Novo bloqueio</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Data" htmlFor={`${idPrefix}-date`} error={errors.date}>
              <Input id={`${idPrefix}-date`} type="date" min={today} value={draft.date} onChange={event => patch({ date: event.target.value })} />
            </Field>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${idPrefix}-period`} className="select-none text-sm font-medium text-fg-1">Período</label>
              <Select id={`${idPrefix}-period`} value={draft.period} onChange={period => patch({ period })} options={BLOCK_PERIOD_OPTIONS} />
            </div>
            {draft.period === 'CUSTOM' && (
              <>
                <Field label="Início" htmlFor={`${idPrefix}-start`}><Input id={`${idPrefix}-start`} type="time" value={draft.startTime} onChange={event => patch({ startTime: event.target.value })} /></Field>
                <Field label="Fim" htmlFor={`${idPrefix}-end`} error={errors.time}><Input id={`${idPrefix}-end`} type="time" value={draft.endTime} onChange={event => patch({ endTime: event.target.value })} /></Field>
              </>
            )}
            <Field label="Motivo" htmlFor={`${idPrefix}-reason`} error={errors.reason} className={draft.period === 'CUSTOM' ? 'sm:col-span-2 lg:col-span-4' : 'lg:col-span-2'}>
              <Input id={`${idPrefix}-reason`} value={draft.reason} placeholder="Ex.: férias, consulta, curso" onChange={event => patch({ reason: event.target.value })} />
            </Field>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => { setDraft(emptyBlockDraft()); setErrors({}); }}><Undo2 size={16} aria-hidden />Limpar</Button>
            <Button type="button" variant="outline" onClick={add}><Plus size={16} aria-hidden />Adicionar bloqueio</Button>
          </div>
        </div>
      )}
    </div>
  );
}
