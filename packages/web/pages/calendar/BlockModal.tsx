import React from 'react';
import { type OperationalConfig, type UnavailabilityKind } from '@ktag/shared';
import { Button, Field, Input, Modal, SegmentedControl } from '../../components/ui';
import { schedulingData } from '../../services/schedulingData';
import { formatBr } from './dates';
import { BLOCK_PERIODS, periodSpan, toScheduleBlock, validateBlock, type BlockDraft, type BlockErrors } from './blockForm';

interface BlockModalProps {
  draft: BlockDraft | null;
  resourceName: string;
  config: OperationalConfig;
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** Cadastro/edição de bloqueio de agenda de um técnico (grava em `schedule_blocks` da empresa). */
export const BlockModal: React.FC<BlockModalProps> = ({ draft, resourceName, config, onClose, onSaved }) => {
  const [form, setForm] = React.useState<BlockDraft | null>(draft);
  const [errors, setErrors] = React.useState<BlockErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [failure, setFailure] = React.useState('');
  const reasonRef = React.useRef<HTMLInputElement>(null);

  // Novo rascunho (outro técnico/horário): reinicia o formulário durante o render, sem efeito.
  const [seenDraft, setSeenDraft] = React.useState(draft);
  if (draft !== seenDraft) { setSeenDraft(draft); setForm(draft); setErrors({}); setFailure(''); }

  const update = (patch: Partial<BlockDraft>) => setForm(current => current ? { ...current, ...patch } : current);
  const span = form ? periodSpan(config, form.period) : null;

  const save = async () => {
    if (!form || saving) return;
    const found = validateBlock(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    setFailure('');
    try {
      await schedulingData.saveBlock(toScheduleBlock(form, () => crypto.randomUUID()));
      onSaved(form.period === 'CUSTOM' ? `${resourceName} ficará indisponível de ${form.startTime} até ${form.endTime}.` : `${resourceName} ficará indisponível neste período.`);
    } catch {
      setFailure('Não foi possível salvar o bloqueio. Verifique a conexão e a permissão e tente de novo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={!!draft}
      onOpenChange={open => { if (!open && !saving) onClose(); }}
      title={form?.id ? 'Editar bloqueio' : 'Bloquear intervalo'}
      description={form ? `${resourceName} · ${formatBr(form.date)}` : undefined}
      initialFocusRef={reasonRef}
    >
      {form && (
        <form className="space-y-4" onSubmit={event => { event.preventDefault(); void save(); }}>
          <div>
            <span className="m-eyebrow mb-2 block">Período</span>
            <SegmentedControl<UnavailabilityKind> aria-label="Período do bloqueio" value={form.period} onChange={period => update({ period })} options={BLOCK_PERIODS} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Início" error={errors.time}>
              <Input type="time" value={form.period === 'CUSTOM' ? form.startTime : span?.start || ''} disabled={form.period !== 'CUSTOM'} onChange={event => update({ startTime: event.target.value })} />
            </Field>
            <Field label="Fim">
              <Input type="time" value={form.period === 'CUSTOM' ? form.endTime : span?.end || ''} disabled={form.period !== 'CUSTOM'} onChange={event => update({ endTime: event.target.value })} />
            </Field>
          </div>
          <Field label="Motivo" error={errors.reason}>
            <Input ref={reasonRef} value={form.reason} onChange={event => update({ reason: event.target.value })} placeholder="Ex.: Serviço para outra empresa" maxLength={120} />
          </Field>
          <p className="rounded-xl bg-yellow-500/10 p-3 text-2xs font-bold text-warning">Este intervalo será removido do cálculo de vagas do técnico.</p>
          {failure && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-2xs font-bold text-red-600">{failure}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="secondary" className="flex-1" onClick={onClose} disabled={saving}>Cancelar</Button>
            <Button type="submit" className="flex-1" loading={saving}>Registrar bloqueio</Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
