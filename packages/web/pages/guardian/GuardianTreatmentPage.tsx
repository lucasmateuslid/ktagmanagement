import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, HandHelping, History, MessageSquarePlus, Radio, UserRound, Check } from 'lucide-react';
import {
  GUARDIAN_CAUSE_LABEL, GUARDIAN_CAUSES, GUARDIAN_CONTACT_LABEL, GUARDIAN_CONTACT_RESULTS, GUARDIAN_EVENT_LABEL, GUARDIAN_STATUS_LABEL,
  GUARDIAN_STATUSES, type GuardianCause, type GuardianContactResult, type GuardianTreatment, type GuardianTreatmentEvent, type GuardianTreatmentStatus,
} from '@ktag/shared';
import {
  Alert, Badge, Button, Detail, DetailGrid, EmptyState, Field, InfoCard, Input, NotFoundState, PageContainer, RecordHeader, Select, Skeleton,
  Switch, Textarea, useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { GuardianApiError, guardianApi, type TreatmentDetail, type TreatmentPatch } from '../../services/guardianApi';
import { hasPermission, PERMISSIONS } from '../../utils/permissions';
import { outageLabel } from '../../utils/guardian';
import { BandBadge, StateBadge } from './parts';
import { useGuardianData } from './hooks/useGuardianData';

const STAGES = ['Sem tratativa', 'Em tratativa', 'Análise pendente', 'Resolvida'] as const;

/** Em que etapa do processo a ficha está: 0 aberta pelo sistema, 1 em andamento, 2 tag voltou, 3 encerrada. */
function stageOf(row: { state: string }, treatment: GuardianTreatment | null): number {
  if (row.state === 'pending_review') return 2;
  if (treatment && treatment.status !== 'resolved') return 1;
  if (treatment?.status === 'resolved' && row.state !== 'untreated') return 3;
  return 0;
}

function StageStepper({ current }: { current: number }) {
  return (
    <ol aria-label="Etapas do processo" className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-surface p-3 shadow-sm sm:grid-cols-4">
      {STAGES.map((label, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={label} aria-current={active ? 'step' : undefined} className={`flex items-center gap-2 rounded-xl px-3 py-2 ${active ? 'bg-primary-500/10 ring-1 ring-primary-500/30' : ''}`}>
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-2xs font-black tabular-nums ${done ? 'bg-success text-fg-on-accent' : active ? 'bg-accent text-fg-on-accent' : 'bg-surface-2 text-fg-3'}`}>{done ? <Check size={14} aria-hidden /> : index + 1}</span>
            <span className={`text-label-sm uppercase ${active ? 'text-fg-1' : done ? 'text-fg-2' : 'text-fg-3'}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

const statusOptions = GUARDIAN_STATUSES.map(value => ({ value, label: GUARDIAN_STATUS_LABEL[value] }));
const causeOptions: Array<{ value: GuardianCause | 'none'; label: string }> = [{ value: 'none', label: 'Ainda não identificada' }, ...GUARDIAN_CAUSES.map(value => ({ value, label: GUARDIAN_CAUSE_LABEL[value] }))];
const contactOptions = GUARDIAN_CONTACT_RESULTS.map(value => ({ value, label: GUARDIAN_CONTACT_LABEL[value] }));

interface Draft {
  status: GuardianTreatmentStatus;
  cause: GuardianCause | 'none';
  smsSent: boolean;
  maintenanceDone: boolean;
  contact: GuardianContactResult;
  contactPhone: string;
  notes: string;
}
const draftOf = (treatment: GuardianTreatment): Draft => ({
  status: treatment.status, cause: treatment.cause ?? 'none', smsSent: treatment.actions.smsSent, maintenanceDone: treatment.actions.maintenanceDone,
  contact: treatment.actions.contact, contactPhone: treatment.contactPhone ?? '', notes: treatment.notes,
});

const dateTime = (value: number | null | undefined) => (value ? new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

function eventDetail(event: GuardianTreatmentEvent): string {
  const data = event.data as Record<string, any>;
  if (event.type === 'note') return String(data.text || '');
  if (event.type === 'status_changed') return `${GUARDIAN_STATUS_LABEL[data.from as GuardianTreatmentStatus] || data.from} → ${GUARDIAN_STATUS_LABEL[data.to as GuardianTreatmentStatus] || data.to}`;
  if (event.type === 'cause_set') return data.to ? GUARDIAN_CAUSE_LABEL[data.to as GuardianCause] : 'Causa removida';
  if (event.type === 'assigned') return data.toName ? `Para ${data.toName}` : 'Sem responsável';
  if (event.type === 'contact_updated') return data.phone ? String(data.phone) : 'Telefone removido';
  if (event.type === 'actions_updated') {
    const to = data.to || {};
    return [to.smsSent ? 'SMS enviado' : null, to.maintenanceDone ? 'Manutenção realizada' : null, `Contato: ${GUARDIAN_CONTACT_LABEL[to.contact as GuardianContactResult] || '—'}`].filter(Boolean).join(' · ');
  }
  if (event.type === 'reconnected') return data.lastSeenAt ? `Última leitura em ${dateTime(Number(data.lastSeenAt))}` : '';
  return '';
}

/** Ficha de tratativa de um veículo offline: causa, ações já feitas, contato, responsável e linha do tempo. */
export const GuardianTreatmentPage: React.FC = () => {
  const { vehicleId = '' } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, customRoles } = useAuth();
  const canManage = hasPermission(user, customRoles, PERMISSIONS.GUARDIAN_MANAGE);
  const data = useGuardianData();
  const row = useMemo(() => data.rows.find(item => item.vehicle.id === vehicleId), [data.rows, vehicleId]);

  const [detail, setDetail] = useState<TreatmentDetail | null>(null);
  const [detailError, setDetailError] = useState('');
  const [detailFor, setDetailFor] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const reconnectedSent = useRef<string | null>(null);

  const loadingDetail = detailFor !== vehicleId;
  const treatment = detail?.treatment ?? null;
  const open = Boolean(treatment && treatment.status !== 'resolved');

  const apply = useCallback((next: TreatmentDetail) => {
    setDetail(next);
    if (next.treatment) { setDraft(draftOf(next.treatment)); data.upsertTreatment(next.treatment); }
  }, [data]);

  useEffect(() => {
    let alive = true;
    guardianApi.forVehicle(vehicleId)
      .then(next => { if (alive) { setDetail(next); setDraft(next.treatment ? draftOf(next.treatment) : null); setDetailError(''); } })
      .catch((cause: Error) => { if (alive) { setDetail(null); setDraft(null); setDetailError(cause.message); } })
      .finally(() => { if (alive) setDetailFor(vehicleId); });
    return () => { alive = false; };
  }, [vehicleId]);

  // A tag voltou a comunicar com a ficha ainda aberta: registra o fato uma vez na linha do tempo.
  useEffect(() => {
    if (!canManage || !treatment || !row || row.state !== 'pending_review' || reconnectedSent.current === treatment.id) return;
    reconnectedSent.current = treatment.id;
    guardianApi.reconnected(treatment.id, row.lastSeenAt ?? Date.now())
      .then(result => { if (result.recorded) return guardianApi.forVehicle(vehicleId).then(setDetail); })
      .catch(() => { reconnectedSent.current = null; });
  }, [canManage, row, treatment, vehicleId]);

  const run = async (key: string, work: () => Promise<TreatmentDetail>, success: string) => {
    setBusy(key);
    setActionError('');
    try {
      apply(await work());
      toast.success(success);
    } catch (cause) {
      if (cause instanceof GuardianApiError && cause.code === 'OPEN_TREATMENT_ALREADY_EXISTS') {
        setActionError('Outra pessoa acabou de abrir a ficha deste veículo. Atualizando.');
        guardianApi.forVehicle(vehicleId).then(apply).catch(() => undefined);
      } else {
        setActionError((cause as Error).message);
      }
    } finally {
      setBusy(null);
    }
  };

  const dirty = useMemo(() => {
    if (!treatment || !draft) return false;
    const base = draftOf(treatment);
    return (Object.keys(base) as Array<keyof Draft>).some(key => base[key] !== draft[key]);
  }, [treatment, draft]);

  const save = () => {
    if (!treatment || !draft) return;
    const patch: TreatmentPatch = {
      status: draft.status, cause: draft.cause === 'none' ? null : draft.cause,
      actions: { smsSent: draft.smsSent, maintenanceDone: draft.maintenanceDone, contact: draft.contact },
      contactPhone: draft.contactPhone.trim() || null, notes: draft.notes,
    };
    return run('save', () => guardianApi.update(treatment.id, patch), 'Ficha atualizada.');
  };

  const addNote = async () => {
    if (!treatment) return;
    if (!note.trim()) { setNoteError('Escreva a anotação antes de registrar.'); return; }
    setNoteError('');
    setBusy('note');
    try {
      const event = await guardianApi.addNote(treatment.id, note);
      setDetail(current => (current ? { ...current, events: [event, ...current.events] } : current));
      setNote('');
      toast.success('Anotação registrada.');
    } catch (cause) {
      setNoteError((cause as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (data.loading && !data.rows.length) {
    return <PageContainer size="full"><div className="space-y-4" aria-busy="true"><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div></PageContainer>;
  }
  if (!row) return <NotFoundState what="Veículo" onBack={() => navigate('/guardian')} />;

  const needsTreatment = row.offline && !open;
  return (
    <PageContainer size="full" className="space-y-6">
      <RecordHeader
        backLabel="Guardião 360"
        onBack={() => navigate('/guardian')}
        eyebrow="Ficha de tratativa"
        title={<span className="font-mono">{row.vehicle.plate}</span>}
        subtitle={[row.vehicle.model, row.client?.name].filter(Boolean).join(' · ')}
        icon={<Radio size={22} aria-hidden />}
        badges={<><BandBadge band={row.band} /><StateBadge row={row} />{row.company && <Badge tone="neutral" size="xs">{row.company.name}</Badge>}</>}
      />

      <StageStepper current={stageOf(row, treatment ?? null)} />

      {data.treatmentsError && <Alert tone="warning" title="Fichas indisponíveis">{data.treatmentsError}</Alert>}
      {detailError && <Alert tone="danger" title="Não foi possível carregar a ficha">{detailError}</Alert>}
      {actionError && <Alert tone="danger" title="Não foi possível salvar">{actionError}</Alert>}
      {row.state === 'pending_review' && (
        <Alert tone="info" title="A tag voltou a comunicar">
          A última leitura foi há {outageLabel(row)}. Confirme a análise para encerrar a ficha.
        </Alert>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(22rem,1fr)] 2xl:grid-cols-[minmax(0,1.6fr)_minmax(28rem,1fr)]">
        <div className="space-y-6">
          <InfoCard title="Comunicação" icon={<Radio size={16} aria-hidden />}>
            <DetailGrid>
              <Detail label="Sem comunicar há" value={row.lastSeenAt === null ? 'Nunca comunicou' : outageLabel(row)} />
              <Detail label="Última comunicação" value={dateTime(row.lastSeenAt)} />
              <Detail label="Equipamento" value={row.tag?.name || 'Rastreador'} />
              <Detail label="Identificador" value={<span className="font-mono">{row.identifier || '—'}</span>} />
              <Detail label="Última posição" value={row.vehicle.lastPosition?.address || '—'} />
              <Detail label="Veículo" value={row.vehicle.status === 'maintenance' ? 'Em manutenção' : 'Ativo'} />
            </DetailGrid>
          </InfoCard>

          {loadingDetail ? (
            <Skeleton className="h-64 w-full" />
          ) : !open || !draft || !treatment ? (
            <InfoCard title="Tratativa" icon={<HandHelping size={16} aria-hidden />}>
              <EmptyState
                icon={<HandHelping size={22} aria-hidden />}
                title={treatment?.status === 'resolved' ? 'Ficha anterior resolvida' : needsTreatment ? 'Este veículo ainda não tem tratativa' : 'Veículo em dia'}
                description={needsTreatment
                  ? 'Abra a ficha para registrar a causa provável, o contato com o cliente e as ações já feitas.'
                  : treatment?.status === 'resolved'
                    ? `Resolvida em ${dateTime(treatment.resolvedAt)}.`
                    : 'Não há necessidade de ficha enquanto a tag estiver comunicando.'}
                action={canManage && row.offline ? (
                  <Button loading={busy === 'open'} onClick={() => void run('open', () => guardianApi.open({ vehicleId, outageSince: row.lastSeenAt, claim: true }), 'Ficha aberta e atribuída a você.')}>
                    Abrir ficha e assumir
                  </Button>
                ) : undefined}
              />
            </InfoCard>
          ) : (
            <InfoCard
              title="Tratativa"
              icon={<HandHelping size={16} aria-hidden />}
              description={`Aberta em ${dateTime(treatment.openedAt)}${treatment.createdByName ? ` por ${treatment.createdByName}` : ''}.`}
              aside={treatment.assignedToName ? <Badge tone="accent" size="xs" icon={<UserRound size={12} aria-hidden />}>{treatment.assignedToName}</Badge> : <Badge tone="neutral" size="xs">Sem responsável</Badge>}
            >
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Situação">
                  <Select<GuardianTreatmentStatus> value={draft.status} onChange={status => setDraft({ ...draft, status })} options={statusOptions} disabled={!canManage} />
                </Field>
                <Field label="Causa provável">
                  <Select<GuardianCause | 'none'> value={draft.cause} onChange={cause => setDraft({ ...draft, cause })} options={causeOptions} disabled={!canManage} />
                </Field>
                <Field label="Contato com o cliente">
                  <Select<GuardianContactResult> value={draft.contact} onChange={contact => setDraft({ ...draft, contact })} options={contactOptions} disabled={!canManage} />
                </Field>
                <Field label="Telefone de contato">
                  <Input value={draft.contactPhone} onChange={event => setDraft({ ...draft, contactPhone: event.target.value })} inputMode="tel" placeholder={row.client?.phone || ''} disabled={!canManage} />
                </Field>
                <div className="space-y-1 sm:col-span-2">
                  <Switch checked={draft.smsSent} onChange={smsSent => setDraft({ ...draft, smsSent })} disabled={!canManage}>SMS enviado ao chip</Switch>
                  <Switch checked={draft.maintenanceDone} onChange={maintenanceDone => setDraft({ ...draft, maintenanceDone })} disabled={!canManage}>Manutenção realizada</Switch>
                </div>
                <Field label="Observações" className="sm:col-span-2">
                  <Textarea value={draft.notes} onChange={event => setDraft({ ...draft, notes: event.target.value })} maxLength={4000} disabled={!canManage} />
                </Field>
              </div>
              {canManage && (
                <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-5">
                  <Button onClick={() => void save()} loading={busy === 'save'} disabled={!dirty}>Salvar alterações</Button>
                  {treatment.assignedTo !== user?.id && (
                    <Button variant="outline" loading={busy === 'claim'} onClick={() => void run('claim', () => guardianApi.update(treatment.id, { assignedTo: 'me' }), 'Tratativa assumida.')}>Assumir</Button>
                  )}
                  {treatment.assignedTo && (
                    <Button variant="ghost" loading={busy === 'release'} onClick={() => void run('release', () => guardianApi.update(treatment.id, { assignedTo: null }), 'Tratativa liberada.')}>Soltar</Button>
                  )}
                  {row.state === 'pending_review' ? (
                    <Button variant="outline" className="sm:ml-auto" loading={busy === 'confirm'} onClick={() => void run('confirm', () => guardianApi.confirmReview(treatment.id), 'Reconexão confirmada. Ficha resolvida.')}>
                      <CheckCircle2 size={16} aria-hidden /> Confirmar reconexão e resolver
                    </Button>
                  ) : (
                    <Button variant="outline" className="sm:ml-auto" loading={busy === 'resolve'} disabled={dirty} onClick={() => void run('resolve', () => guardianApi.update(treatment.id, { status: 'resolved' }), 'Ficha resolvida.')}>
                      <CheckCircle2 size={16} aria-hidden /> Resolver
                    </Button>
                  )}
                </div>
              )}
              {dirty && canManage && <p className="mt-2 text-caption text-fg-3">Há alterações não salvas.</p>}
            </InfoCard>
          )}
        </div>

        <div className="space-y-6">
          <InfoCard title="Cliente" icon={<UserRound size={16} aria-hidden />}>
            <DetailGrid cols={1}>
              <Detail label="Nome" value={row.client?.name || '—'} />
              <Detail label="Telefone" value={row.client?.phone || treatment?.contactPhone || '—'} />
              <Detail label="Empresa" value={row.company?.name || '—'} />
            </DetailGrid>
          </InfoCard>

          <InfoCard className="lg:sticky lg:top-20 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto" title="Linha do tempo" icon={<History size={16} aria-hidden />} description={treatment ? undefined : 'A linha do tempo começa quando a ficha é aberta.'}>
            {treatment && canManage && (
              <div className="mb-5 space-y-2">
                <Field label="Nova anotação" error={noteError}>
                  <Textarea value={note} onChange={event => setNote(event.target.value)} maxLength={2000} className="min-h-20" placeholder="Ex.: Cliente informou que o veículo está na oficina." />
                </Field>
                <Button variant="outline" onClick={() => void addNote()} loading={busy === 'note'}><MessageSquarePlus size={16} aria-hidden /> Registrar anotação</Button>
              </div>
            )}
            {detail?.events.length ? (
              <ol className="space-y-4">
                {detail.events.map(event => (
                  <li key={event.id} className="border-l-2 border-line pl-3">
                    <p className="text-sm font-bold text-fg-1">{GUARDIAN_EVENT_LABEL[event.type]}</p>
                    {eventDetail(event) && <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-fg-2">{eventDetail(event)}</p>}
                    <p className="mt-0.5 text-caption text-fg-3">{dateTime(event.createdAt)}{event.actorName ? ` · ${event.actorName}` : ''}</p>
                  </li>
                ))}
              </ol>
            ) : treatment ? <p className="text-sm text-fg-2">Sem registros.</p> : null}
          </InfoCard>
        </div>
      </div>
    </PageContainer>
  );
};
