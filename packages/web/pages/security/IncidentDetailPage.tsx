import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Copy, FileText, History, Link2, Link2Off, Pencil, RefreshCw, Route, ShieldAlert, Trash2 } from 'lucide-react';
import { formatDuration, recoveryDurationMs } from '@ktag/shared';
import type { SecurityIncident, SecurityIncidentEvent, SecurityInterestPoint, SecurityRoutePoint, TrackingLinkInfo } from '@ktag/shared';
import {
  Badge, Button, ConfirmStrongModal, CurrencyInput, DetailGrid, Detail, EmptyState, Field, Input, InfoCard, KpiCard, NotFoundState, PageContainer,
  RecordHeader, SegmentedControl, Select, Skeleton, Textarea,
} from '../../components/ui';
import { ConfirmModal } from '../../components/ConfirmModal';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../contexts/NotificationContext';
import { SecurityApiError, publicTrackingUrl, securityApi } from '../../services/securityApi';
import { hasPermission, PERMISSIONS } from '../../utils/permissions';
import { IncidentMap } from './components/IncidentMap';
import {
  daysSince, formatDateTime, formatMoney, incidentStatusMeta, incidentTypeLabel, localDateInput, localTimeInput, toTimestamp,
} from './incidentUtils';

const ANALYSIS_TTL_MS = 30 * 60_000;
const EVENT_LABEL: Record<SecurityIncidentEvent['action'], string> = {
  created: 'Ocorrência registrada', edited: 'Dados editados', status_changed: 'Situação alterada', cancelled: 'Registro cancelado',
  analysis_updated: 'Análise de rota atualizada', link_created: 'Link de monitoramento gerado', link_revoked: 'Link de monitoramento revogado',
};
const STATUS_LABEL = { open: 'Em aberto', recovered: 'Recuperado', lost: 'Perda total', cancelled: 'Cancelado' } as const;
const LINK_HOURS = [{ value: '6', label: '6 horas' }, { value: '24', label: '24 horas' }, { value: '72', label: '3 dias' }, { value: '168', label: '7 dias' }];

/** Reinicia o estado da ficha quando o id da rota muda. */
export const IncidentDetailPage: React.FC = () => {
  const { incidentId = '' } = useParams();
  return <IncidentDetail key={incidentId} incidentId={incidentId} />;
};

const IncidentDetail: React.FC<{ incidentId: string }> = ({ incidentId }) => {
  const navigate = useNavigate();
  const routerLocation = useLocation();
  const { user, customRoles } = useAuth();
  const { addNotification } = useNotification();
  const canManage = hasPermission(user, customRoles, PERMISSIONS.SECURITY_MANAGE) || hasPermission(user, customRoles, PERMISSIONS.SECURITY);
  const canDelete = hasPermission(user, customRoles, PERMISSIONS.SECURITY_DELETE);
  const isAdmin = user?.role === 'admin' || user?.role === 'sysadmin' || user?.role === 'superadmin';

  const [incident, setIncident] = useState<SecurityIncident | null>(null);
  const [events, setEvents] = useState<SecurityIncidentEvent[]>([]);
  const [links, setLinks] = useState<TrackingLinkInfo[]>([]);
  const [route, setRoute] = useState<SecurityRoutePoint[]>([]);
  const [interest, setInterest] = useState<SecurityInterestPoint[]>([]);
  const [analyzable, setAnalyzable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [analysisState, setAnalysisState] = useState<'idle' | 'running' | 'failed'>('idle');
  const [analysisMessage, setAnalysisMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [issued, setIssued] = useState<{ token: string; expiresAt: number } | null>(
    () => (routerLocation.state?.trackingToken ? { token: routerLocation.state.trackingToken as string, expiresAt: Date.now() + 24 * 3_600_000 } : null),
  );
  const [linkHours, setLinkHours] = useState('24');
  const [justCreated] = useState(Boolean(routerLocation.state?.justCreated));

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ type: 'robbery' as 'robbery' | 'theft', date: '', time: '', policeReport: '', notes: '', valueCents: 0 });
  const [recoveredCents, setRecoveredCents] = useState(0);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'lost' | 'cancel' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const alive = useRef(true);

  const fill = useCallback((value: SecurityIncident) => {
    setDraft({
      type: value.type, date: localDateInput(value.timestamp), time: localTimeInput(value.timestamp), policeReport: value.policeReport || '',
      notes: value.notes || '', valueCents: Math.round((value.stolenValue ?? 0) * 100),
    });
    setRecoveredCents(Math.round((value.recoveredValue ?? value.stolenValue ?? 0) * 100));
  }, []);

  const runAnalysis = useCallback(async (manual: boolean) => {
    setAnalysisState('running'); setAnalysisMessage(null);
    try {
      await securityApi.analyze(incidentId);
      const intelligence = await securityApi.intelligence(incidentId);
      if (!alive.current) return;
      setRoute(intelligence.locations); setInterest(intelligence.interestPoints); setIncident(intelligence.incident); setEvents(intelligence.events);
      setAnalysisState('idle');
      if (manual) addNotification('success', 'Análise atualizada', 'Rota e locais de interesse recalculados.');
    } catch (error) {
      if (!alive.current) return;
      setAnalysisState('failed');
      setAnalysisMessage((error as Error).message || 'Não foi possível analisar a rota agora.');
    }
  }, [incidentId, addNotification]);

  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    alive.current = true;
    let cancelled = false;
    Promise.all([securityApi.get(incidentId), securityApi.intelligence(incidentId)])
      .then(([detail, intelligence]) => {
        if (cancelled) return;
        setIncident(detail.incident); setEvents(detail.events); setLinks(detail.links);
        setRoute(intelligence.locations); setInterest(intelligence.interestPoints); setAnalyzable(intelligence.analyzable);
        fill(detail.incident);
        setNotFound(false); setLoadError(null);
        const stale = !detail.incident.lastAnalyzedAt || Date.now() - detail.incident.lastAnalyzedAt > ANALYSIS_TTL_MS;
        if (detail.incident.status === 'open' && intelligence.analyzable && stale) void runAnalysis(false);
      })
      .catch(error => {
        if (cancelled) return;
        if (error instanceof SecurityApiError && error.status === 404) setNotFound(true);
        else setLoadError((error as Error).message || 'Não foi possível carregar a ocorrência.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; alive.current = false; };
  }, [incidentId, fill, runAnalysis, reloadTick]);

  const copy = async (text: string, label: string) => {
    try { await navigator.clipboard.writeText(text); addNotification('success', 'Copiado', `${label} copiado para a área de transferência.`); }
    catch { addNotification('error', 'Não foi possível copiar', 'Copie manualmente o texto exibido.'); }
  };

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setActionError(null);
    try { await action(); }
    catch (error) { setActionError((error as Error).message || 'Não foi possível concluir a ação.'); }
    finally { if (alive.current) setBusy(false); }
  };

  const generateLink = () => run(async () => {
    const result = await securityApi.createLink(incidentId, Number(linkHours));
    setIssued({ token: result.trackingToken, expiresAt: result.trackingLink.expiresAt });
    const detail = await securityApi.get(incidentId);
    setLinks(detail.links); setEvents(detail.events);
  });

  const revoke = (link: TrackingLinkInfo) => run(async () => {
    await securityApi.revokeLink(incidentId, link.id);
    const detail = await securityApi.get(incidentId);
    setLinks(detail.links); setEvents(detail.events); setIssued(null);
    addNotification('info', 'Link revogado', 'O link deixou de funcionar imediatamente.');
  });

  const saveEdit = () => run(async () => {
    if (!incident) return;
    const result = await securityApi.update(incident.id, {
      type: draft.type, timestamp: toTimestamp(draft.date, draft.time), policeReport: draft.policeReport, notes: draft.notes, stolenValue: draft.valueCents / 100,
    });
    setIncident(result.incident); fill(result.incident); setEditing(false);
    setEvents((await securityApi.get(incidentId)).events);
    addNotification('success', 'Dados atualizados', 'As alterações foram salvas.');
  });

  const changeStatus = (status: 'open' | 'recovered' | 'lost') => run(async () => {
    if (status === 'open' && !reason.trim()) { setReasonError('Informe o motivo para reabrir.'); return; }
    setReasonError(null);
    const result = await securityApi.setStatus(incidentId, status, { recoveredValue: status === 'recovered' ? recoveredCents / 100 : undefined, reason: reason.trim() || undefined });
    setIncident(result.incident); fill(result.incident); setReason('');
    setEvents((await securityApi.get(incidentId)).events);
    addNotification('success', 'Situação atualizada', `Ocorrência marcada como ${STATUS_LABEL[status].toLowerCase()}.`);
  });

  const cancelRecord = async () => {
    if (!reason.trim()) { setReasonError('Informe o motivo do cancelamento.'); setConfirm(null); return; }
    setReasonError(null);
    await run(async () => {
      const result = await securityApi.cancel(incidentId, reason.trim());
      setIncident(result.incident); setReason('');
      const detail = await securityApi.get(incidentId); setEvents(detail.events); setLinks(detail.links);
      addNotification('info', 'Registro cancelado', 'A ocorrência saiu das contas e dos indicadores.');
    });
    setConfirm(null);
  };

  const removeRecord = async () => {
    if (!incident) return;
    await securityApi.removePermanently(incident.id, incident.vehiclePlate);
    addNotification('info', 'Ocorrência excluída', 'O registro foi removido permanentemente.');
    navigate('/security', { replace: true });
  };

  if (loading) {
    return (
      <PageContainer size="full" className="space-y-6">
        <Skeleton className="h-24" /><div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-24" />)}</div><Skeleton className="h-96" />
      </PageContainer>
    );
  }
  if (notFound) return <NotFoundState what="Ocorrência" onBack={() => navigate('/security')} />;
  if (loadError || !incident) {
    return (
      <PageContainer size="5xl">
        <EmptyState icon={<ShieldAlert size={22} aria-hidden />} title="Não foi possível carregar a ocorrência" description={loadError || undefined} action={<Button onClick={() => { setLoading(true); setReloadTick(tick => tick + 1); }}>Tentar novamente</Button>} />
      </PageContainer>
    );
  }

  const meta = incidentStatusMeta(incident.status);
  const closed = incident.status !== 'open';
  const editable = canManage && incident.status !== 'cancelled';
  const duration = recoveryDurationMs(incident);
  const activeLinks = links.filter(link => link.active);
  const trackingUrl = issued ? publicTrackingUrl(issued.token) : null;

  return (
    <PageContainer size="full" className="space-y-6">
      <RecordHeader
        title={<span className="font-mono tracking-wide">{incident.vehiclePlate}</span>}
        subtitle={[incident.vehicleModel, incident.clientName].filter(Boolean).join(' · ')}
        icon={<ShieldAlert size={22} aria-hidden />}
        backLabel="Voltar ao Centro de Segurança"
        onBack={() => navigate('/security')}
        badges={<><Badge tone="red">{incidentTypeLabel(incident.type)}</Badge><Badge tone={meta.tone}>{meta.label}</Badge>{incident.hasTag && <Badge tone="blue">Tag</Badge>}{incident.hasTracker && <Badge tone="blue">Rastreador</Badge>}<Badge tone="neutral">Origem: {incident.source}</Badge></>}
        actions={canManage && incident.status === 'open' ? <Button variant="outline" onClick={() => document.getElementById('monitoring-links')?.scrollIntoView({ behavior: 'smooth' })}><Link2 size={16} aria-hidden /> Link de monitoramento</Button> : undefined}
      />

      {justCreated && issued && trackingUrl && (
        <div role="status" className="rounded-2xl border border-success/40 bg-emerald-500/10 p-4">
          <p className="flex items-center gap-2 text-sm font-bold text-fg-1"><CheckCircle2 size={18} className="text-success" aria-hidden />Alerta ativado. Compartilhe o link com as autoridades.</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row"><Input readOnly aria-label="Link de monitoramento" value={trackingUrl} className="font-mono text-caption" onFocus={event => event.currentTarget.select()} /><Button onClick={() => void copy(trackingUrl, 'Link')}><Copy size={14} aria-hidden /> Copiar link</Button></div>
        </div>
      )}
      {actionError && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm font-semibold text-danger">{actionError}</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard className="p-6"><span className="text-caption text-fg-2">Valor sinistrado</span><p className="mt-3 font-display text-2xl font-semibold text-danger">{formatMoney(incident.stolenValue)}</p></KpiCard>
        <KpiCard className="p-6"><span className="text-caption text-fg-2">Valor recuperado</span><p className="mt-3 font-display text-2xl font-semibold text-success">{formatMoney(incident.recoveredValue)}</p></KpiCard>
        <KpiCard className="p-6"><span className="text-caption text-fg-2">{incident.status === 'recovered' ? 'Tempo até recuperar' : 'Tempo decorrido'}</span><p className="mt-3 font-display text-2xl font-semibold text-fg-1">{incident.status === 'recovered' ? formatDuration(duration) : `${daysSince(incident.timestamp)} ${daysSince(incident.timestamp) === 1 ? 'dia' : 'dias'}`}</p></KpiCard>
        <KpiCard className="p-6"><span className="text-caption text-fg-2">B.O.</span><p className={`mt-3 font-display text-2xl font-semibold ${incident.policeReport ? 'text-fg-1' : 'text-warning'}`}>{incident.policeReport || 'Pendente'}</p></KpiCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.8fr)_minmax(18rem,1fr)]">
        <div className="space-y-6">
          <InfoCard
            title="Inteligência de recuperação" icon={<Route size={16} aria-hidden />}
            description="Últimos 15 dias · raio de 75 m · 2 visitas ou 15 minutos de permanência"
            aside={incident.status === 'open' && analyzable && canManage ? <Button variant="outline" size="sm" disabled={analysisState === 'running'} onClick={() => void runAnalysis(true)}><RefreshCw size={14} className={analysisState === 'running' ? 'animate-spin' : ''} aria-hidden /> Reanalisar</Button> : undefined}
          >
            <IncidentMap incident={incident} route={route} interestPoints={interest} />
            {!analyzable && <p className="mt-3 rounded-xl bg-surface-2 p-3 text-caption text-fg-2">Análise de rota indisponível: o veículo não tem rastreador ou tag vinculados.</p>}
            {analysisState === 'failed' && <p role="alert" className="mt-3 rounded-xl bg-primary-500/10 p-3 text-caption text-fg-1">{analysisMessage}</p>}
            {interest.length > 0 && (
              <ul className="mt-4 divide-y divide-line">
                {interest.map(point => (
                  <li key={point.id} className="flex items-start justify-between gap-3 py-2.5 text-caption">
                    <span className="min-w-0 text-fg-1">{point.address || `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}`}</span>
                    <span className="shrink-0 font-mono text-fg-2">{point.visitCount}× · {formatDuration(point.totalDwellMs)}</span>
                  </li>
                ))}
              </ul>
            )}
          </InfoCard>

          <InfoCard title="Histórico da ocorrência" icon={<History size={16} aria-hidden />}>
            <ol className="space-y-4 border-l border-line pl-5">
              {events.map(event => (
                <li key={event.id} className="relative">
                  <span aria-hidden className="absolute -left-[1.55rem] top-1.5 h-2 w-2 rounded-full bg-accent" />
                  <p className="text-sm font-bold text-fg-1">{EVENT_LABEL[event.action]}{event.toStatus && event.action === 'status_changed' ? `: ${STATUS_LABEL[event.fromStatus ?? 'open']} → ${STATUS_LABEL[event.toStatus]}` : ''}</p>
                  <p className="text-caption text-fg-3">{formatDateTime(event.timestamp)}{event.actorName ? ` · ${event.actorName}` : ''}{event.reason ? ` · ${event.reason}` : ''}</p>
                </li>
              ))}
            </ol>
          </InfoCard>
        </div>

        <div className="space-y-6">
          <InfoCard
            title="Dados da ocorrência" icon={<FileText size={16} aria-hidden />}
            aside={editable && !editing ? <Button variant="ghost" size="sm" onClick={() => setEditing(true)}><Pencil size={14} aria-hidden /> Editar</Button> : undefined}
          >
            {editing ? (
              <form className="space-y-4" onSubmit={event => { event.preventDefault(); void saveEdit(); }}>
                <SegmentedControl<'robbery' | 'theft'> aria-label="Tipo" value={draft.type} onChange={type => setDraft(d => ({ ...d, type }))} options={[{ value: 'theft', label: 'Furto' }, { value: 'robbery', label: 'Roubo' }]} />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Data"><Input type="date" value={draft.date} max={localDateInput()} onChange={e => setDraft(d => ({ ...d, date: e.target.value }))} /></Field>
                  <Field label="Horário"><Input type="time" value={draft.time} onChange={e => setDraft(d => ({ ...d, time: e.target.value }))} /></Field>
                </div>
                <Field label="Boletim de ocorrência"><Input value={draft.policeReport} maxLength={120} onChange={e => setDraft(d => ({ ...d, policeReport: e.target.value }))} /></Field>
                <Field label="Valor do sinistro"><CurrencyInput value={draft.valueCents} onChange={valueCents => setDraft(d => ({ ...d, valueCents }))} /></Field>
                <Field label="Observações"><Textarea rows={3} maxLength={2000} value={draft.notes} onChange={e => setDraft(d => ({ ...d, notes: e.target.value }))} /></Field>
                <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => { fill(incident); setEditing(false); }}>Cancelar</Button><Button type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Salvando…' : 'Salvar alterações'}</Button></div>
              </form>
            ) : (
              <DetailGrid cols={1}>
                <Detail label="Data e horário" value={formatDateTime(incident.timestamp)} />
                <Detail label="Local" value={incident.occurrenceLocation?.address || '—'} />
                <Detail label="Bairro / cidade" value={[incident.neighborhood, incident.city].filter(Boolean).join(', ') || '—'} />
                <Detail label="Filial" value={incident.companyName || '—'} />
                <Detail label="Observações" value={incident.notes || '—'} />
                <Detail label="Registrado por" value={incident.createdByName || '—'} />
              </DetailGrid>
            )}
          </InfoCard>

          <InfoCard title="Link de monitoramento" icon={<Link2 size={16} aria-hidden />} description="Página pública, sem login, com a posição atual do veículo. Expira e pode ser revogada." className="scroll-mt-24">
            <div id="monitoring-links" className="space-y-4">
              {trackingUrl && issued && (
                <div className="rounded-xl border border-primary-500/30 bg-primary-500/10 p-3">
                  <p className="text-caption font-semibold text-fg-1">Novo link (válido até {formatDateTime(issued.expiresAt)}). Copie agora: ele não é exibido novamente.</p>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row"><Input readOnly aria-label="Link gerado" value={trackingUrl} className="font-mono text-caption" onFocus={event => event.currentTarget.select()} /><Button variant="outline" onClick={() => void copy(trackingUrl, 'Link')}><Copy size={14} aria-hidden /> Copiar</Button></div>
                </div>
              )}
              {canManage && (incident.status === 'open' || incident.status === 'recovered') && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <Field label="Validade" className="sm:flex-1"><Select value={linkHours} onChange={setLinkHours} options={LINK_HOURS} /></Field>
                  <Button disabled={busy} onClick={() => void generateLink()}><Link2 size={14} aria-hidden /> Gerar novo link</Button>
                </div>
              )}
              {activeLinks.length === 0 ? <p className="text-caption text-fg-3">Nenhum link ativo.</p> : (
                <ul className="divide-y divide-line">
                  {activeLinks.map(link => (
                    <li key={link.id} className="flex items-center justify-between gap-3 py-2.5 text-caption">
                      <span className="min-w-0 text-fg-2">Expira {formatDateTime(link.expiresAt)} · {link.accessCount} {link.accessCount === 1 ? 'acesso' : 'acessos'}</span>
                      {canManage && <Button variant="ghost" size="sm" aria-label="Revogar link" disabled={busy} onClick={() => void revoke(link)}><Link2Off size={14} aria-hidden /> Revogar</Button>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </InfoCard>

          {editable && (
            <InfoCard title="Situação" icon={<CheckCircle2 size={16} aria-hidden />}>
              <div className="space-y-4">
                {incident.status === 'open' ? (
                  <>
                    <Field label="Valor recuperado"><CurrencyInput value={recoveredCents} onChange={setRecoveredCents} /></Field>
                    <div className="flex flex-col gap-2 sm:flex-row"><Button className="flex-1" disabled={busy} onClick={() => void changeStatus('recovered')}><CheckCircle2 size={14} aria-hidden /> Marcar recuperado</Button><Button variant="outline" className="flex-1" disabled={busy} onClick={() => setConfirm('lost')}>Perda total</Button></div>
                  </>
                ) : (
                  <Button variant="outline" disabled={busy} onClick={() => void changeStatus('open')}>Reabrir ocorrência</Button>
                )}
                <Field label={closed ? 'Motivo (obrigatório para reabrir)' : 'Motivo (obrigatório para cancelar)'} error={reasonError || undefined}><Textarea rows={2} maxLength={500} value={reason} onChange={e => { setReason(e.target.value); setReasonError(null); }} /></Field>
                {canDelete && <Button variant="outline" disabled={busy} onClick={() => reason.trim() ? setConfirm('cancel') : setReasonError('Informe o motivo do cancelamento.')}>Cancelar registro</Button>}
                {canDelete && isAdmin && <Button variant="danger" disabled={busy} onClick={() => setConfirmDelete(true)}><Trash2 size={14} aria-hidden /> Excluir permanentemente</Button>}
              </div>
            </InfoCard>
          )}
        </div>
      </div>

      <ConfirmModal
        isOpen={confirm === 'lost'} onClose={() => setConfirm(null)} type="warning" title="Marcar como perda total?"
        message="O veículo não será recuperado e o prejuízo passa a contar nos indicadores. Você pode reabrir depois informando um motivo."
        confirmText="Confirmar perda total" onConfirm={async () => { setConfirm(null); await changeStatus('lost'); }}
      />
      <ConfirmModal
        isOpen={confirm === 'cancel'} onClose={() => setConfirm(null)} type="danger" title="Cancelar este registro?"
        message="A ocorrência sai das contas e indicadores e os links ativos são revogados. O histórico é mantido."
        confirmText="Cancelar registro" onConfirm={cancelRecord}
      />
      <ConfirmStrongModal
        open={confirmDelete} onClose={() => setConfirmDelete(false)} onConfirm={removeRecord} title="Excluir ocorrência permanentemente"
        description="Esta ação apaga a ocorrência, a rota analisada e o histórico, e não pode ser desfeita."
        confirmText={incident.vehiclePlate} confirmLabel="Excluir permanentemente"
      />
    </PageContainer>
  );
};
