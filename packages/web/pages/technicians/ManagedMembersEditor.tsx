import * as React from 'react';
import { Pencil, Plus, Trash2, UserRound } from 'lucide-react';
import { formatPhone, type SchedulingManagedMember } from '@ktag/shared';
import { Badge, Button, ConfirmDialog, Field, Input, Switch } from '../../components/ui';
import { BrazilianPhoneInput } from '../../components/ui/brazilian-phone-input';
import { inputClassName } from '../../components/ui/input';
import { NumberInput } from '../../components/settings/scheduling/fields';
import { BlocksEditor } from './BlocksEditor';
import { legacyDatesToBlocks, validateMember, type MemberErrors } from './utils/technicianForm';

interface Props {
  members: SchedulingManagedMember[];
  onChange: (members: SchedulingManagedMember[]) => void;
  /** Capacidade herdada da gestora quando o membro não define a sua. */
  defaultCapacity: number;
  today: string;
  error?: string;
}

/** Técnicos próprios de uma gestora: cada um é uma agenda individual (nome, telefone, vagas/dia, ativo, bloqueios). */
export function ManagedMembersEditor({ members, onChange, defaultCapacity, today, error }: Props) {
  const [draft, setDraft] = React.useState<SchedulingManagedMember | null>(null);
  const [isNew, setIsNew] = React.useState(false);
  const [errors, setErrors] = React.useState<MemberErrors>({});
  const [toRemove, setToRemove] = React.useState<SchedulingManagedMember | null>(null);

  const edit = (member?: SchedulingManagedMember) => {
    setIsNew(!member);
    setErrors({});
    setDraft(member
      ? { ...member, unavailabilityPeriods: [...(member.unavailabilityPeriods || [])], unavailableDates: [...(member.unavailableDates || [])] }
      : { id: crypto.randomUUID(), name: '', phone: '', active: true, unavailabilityPeriods: [], unavailableDates: [] });
  };
  const patch = (changes: Partial<SchedulingManagedMember>) => { setDraft(current => (current ? { ...current, ...changes } : current)); setErrors({}); };

  const commit = () => {
    if (!draft) return;
    const found = validateMember(draft);
    setErrors(found);
    if (Object.keys(found).length) return;
    const member = { ...draft, name: draft.name.trim() };
    onChange(members.some(item => item.id === member.id) ? members.map(item => (item.id === member.id ? member : item)) : [...members, member]);
    setDraft(null);
  };

  return (
    <div className="space-y-4">
      <p className="text-caption text-fg-2">Cada técnico tem agenda e vagas próprias; ele herda a escala semanal da gestora. Os avisos por WhatsApp vão somente para a gestora.</p>
      {error && <p role="alert" className="text-caption font-medium text-danger">{error}</p>}

      {members.length === 0 && !draft && <p className="text-sm text-fg-2">Nenhum técnico próprio cadastrado.</p>}
      {members.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {members.map(member => (
            <li key={member.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-fg-2"><UserRound size={18} aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-black uppercase text-fg-1">{member.name || 'Sem nome'}</p>
                <p className="truncate text-caption text-fg-2">{member.dailyCapacity ?? defaultCapacity} vagas/dia{member.phone ? ` · ${formatPhone(member.phone)}` : ''}{member.unavailabilityPeriods?.length ? ` · ${member.unavailabilityPeriods.length} bloqueio(s)` : ''}</p>
              </div>
              <Badge tone={member.active === false ? 'neutral' : 'emerald'} size="xs">{member.active === false ? 'Inativo' : 'Ativo'}</Badge>
              <div className="flex items-center gap-1">
                <Button type="button" variant="outline" size="sm" onClick={() => edit(member)}><Pencil size={14} aria-hidden />Editar</Button>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remover ${member.name || 'técnico'}`} className="text-danger" onClick={() => setToRemove(member)}><Trash2 size={16} aria-hidden /></Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {draft ? (
        <div className="space-y-4 rounded-xl border border-line-2 bg-surface-2 p-3 sm:p-4">
          <p className="m-eyebrow m-eyebrow-accent">{isNew ? 'Novo técnico da gestora' : 'Editando técnico da gestora'}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Nome" required htmlFor="member-name" error={errors.name}><Input id="member-name" value={draft.name} onChange={event => patch({ name: event.target.value })} /></Field>
            <Field label="Telefone (opcional)" htmlFor="member-phone" error={errors.phone}>
              <BrazilianPhoneInput id="member-phone" className={inputClassName} value={draft.phone || ''} onValueChange={phone => patch({ phone })} placeholder="(00) 00000-0000" />
            </Field>
            <Field label="Vagas por dia" htmlFor="member-capacity" error={errors.dailyCapacity} hint={`De 1 a 20. Vazio herda ${defaultCapacity} da gestora.`}>
              <NumberInput id="member-capacity" value={draft.dailyCapacity} min={1} max={20} suffix="vagas" onChange={dailyCapacity => patch({ dailyCapacity: Number.isNaN(dailyCapacity) ? undefined : dailyCapacity })} />
            </Field>
            <div className="flex items-end pb-1"><Switch checked={draft.active !== false} onChange={active => patch({ active })} className="w-full">Técnico ativo</Switch></div>
          </div>
          <div>
            <p className="m-eyebrow mb-2">Bloqueios próprios</p>
            <BlocksEditor
              idPrefix="member-block"
              today={today}
              blocks={draft.unavailabilityPeriods || []}
              onChange={unavailabilityPeriods => patch({ unavailabilityPeriods })}
              legacyDates={draft.unavailableDates || []}
              onRemoveLegacy={date => patch({ unavailableDates: (draft.unavailableDates || []).filter(item => item !== date) })}
              onConvertLegacy={date => patch({
                unavailableDates: (draft.unavailableDates || []).filter(item => item !== date),
                unavailabilityPeriods: [...(draft.unavailabilityPeriods || []), ...legacyDatesToBlocks([date], () => crypto.randomUUID())],
              })}
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-line pt-3">
            <Button type="button" variant="outline" onClick={() => setDraft(null)}>Cancelar</Button>
            <Button type="button" onClick={commit}>{isNew ? 'Adicionar técnico' : 'Concluir edição'}</Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" onClick={() => edit()}><Plus size={16} aria-hidden />Adicionar técnico</Button>
      )}

      <ConfirmDialog
        open={Boolean(toRemove)}
        onClose={() => setToRemove(null)}
        title="Remover técnico da gestora?"
        description={<>{toRemove?.name || 'O técnico'} deixa de aparecer na agenda. Serviços já agendados com ele não são apagados. A remoção só vale depois de salvar a ficha.</>}
        confirmLabel="Remover"
        onConfirm={() => onChange(members.filter(item => item.id !== toRemove?.id))}
      />
    </div>
  );
}
