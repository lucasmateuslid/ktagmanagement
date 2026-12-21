import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, ClipboardList, Columns3, LayoutGrid, Plus, RotateCw, UserCircle2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../contexts/NotificationContext';
import { storage } from '../../services/storage';
import { schedulingApi } from '../../services/schedulingApi';
import { Schedule, Technician, Company } from '../../types';
import { TrackingModal } from '../../components/TrackingModal';
import { TechnicianAvailabilityAlert } from '../../components/TechnicianAvailabilityAlert';
import { whatsappService } from '../../services/whatsappService';
import { Alert, Button, EmptyState, IconButton, PageContainer, Skeleton } from '../../components/ui';
import { Calendar as OperationalCalendar } from '../Calendar';
import { useNow } from '../../hooks/useNow';
import { useSchedulingContext } from '../../hooks/useSchedulingContext';
import { cn } from '../../lib/utils';
import { formatBrDate } from '../../utils/scheduleDates';

import { useScheduleStats } from './hooks/useScheduleStats';
import { useScheduleFilters } from './hooks/useScheduleFilters';
import { useScheduleExport } from './hooks/useScheduleExport';
import { ScheduleTabs } from './components/filters/ScheduleTabs';
import { ScheduleSearchBar } from './components/filters/ScheduleSearchBar';
import { ScheduleDropdownFilters } from './components/filters/ScheduleDropdownFilters';
import { AdminScheduleCard } from './components/cards/AdminScheduleCard';
import { UserScheduleCard } from './components/cards/UserScheduleCard';
import { StatBlocks } from './components/dashboard/StatBlocks';
import { ScheduleKanban } from './components/ScheduleKanban';
import { OverdueVehiclesPanel } from './components/OverdueVehiclesPanel';
import { TransferResponsibleModal } from './components/TransferResponsibleModal';
import { nativeFieldClass } from './components/fieldStyles';
import { applyKanbanMove, canMoveKanban, KanbanLaneId, moveBlockedReason } from './utils/scheduleKanban';
import { completionMissing, firstName, getDelayState } from './utils/scheduleDomain';
import {
  DEFAULT_QUEUE_FILTERS, SCHEDULE_WINDOW_DAYS, deadlineFor, describeClaimError, isInDisplayWindow, isRequestedBy, sortQueue,
  type QueueContext, type QueueOrder,
} from './utils/scheduleQueue';
import { effectiveStatus } from './utils/scheduleStatusUtils';

type CentralView = 'list' | 'calendar' | 'kanban';

const PAGE_SIZE = 50;

const VIEW_OPTIONS: Array<{ id: CentralView; label: string; icon: typeof LayoutGrid }> = [
  { id: 'list', label: 'Central', icon: LayoutGrid },
  { id: 'calendar', label: 'Calendário', icon: CalendarIcon },
  { id: 'kanban', label: 'Kanban', icon: Columns3 },
];

const ORDER_HINT: Record<QueueOrder, string> = {
  priority: 'atrasos primeiro, depois ordem de chegada',
  arrival: 'ordem de chegada',
  deadline: 'prazos vencidos e perto de vencer primeiro',
};

const toggleBase = 'flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-2.5 text-2xs font-black uppercase tracking-widest transition-all duration-quick focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:flex-none sm:gap-2 sm:px-4';

const UserStat: React.FC<{ label: string; value: number; tone?: string }> = ({ label, value, tone }) => (
  <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
    <span className={cn('text-2xs font-black uppercase tracking-widest text-fg-3', tone)}>{label}</span>
    <p className={cn('mt-1 text-2xl font-black text-fg-1', tone)}>{value}</p>
  </div>
);

export const SchedulesPage = () => {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { addNotification } = useNotification();
  const now = useNow(30_000);
  const { config } = useSchedulingContext();

  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedSchedule, setSelectedSchedule] = useState<Schedule | null>(null);
  const [viewDate, setViewDate] = useState(new Date());
  const [queueOrder, setQueueOrder] = useState<QueueOrder>('priority');
  const [limitState, setLimitState] = useState({ key: '', limit: PAGE_SIZE });
  const [movingId, setMovingId] = useState('');
  const [busyId, setBusyId] = useState('');
  const [transferTarget, setTransferTarget] = useState<Schedule | null>(null);

  // --- DADOS (assinatura em tempo real; a janela de 120 dias é um recorte de exibição) ---
  useEffect(() => {
    let unsubscribe = () => {};
    let cancelled = false;
    const init = async () => {
      setLoading(true);
      setLoadError('');
      try {
        const [techs, comps] = await Promise.all([storage.getTechnicians(), storage.getCompanies()]);
        if (cancelled) return;
        setTechnicians(techs);
        setCompanies(comps);
        if (!user) return;
        let queryId = user.technicianId || user.id;
        if (user.role === 'technician' || user.role === 'admin_tecnico') {
          const tech = user.technicianId ? techs.find(t => t.id === user.technicianId) : techs.find(t => t.email?.toLowerCase() === user.email?.toLowerCase());
          if (tech) queryId = tech.id;
        }
        unsubscribe = storage.subscribeToSchedules(
          (isAdmin || user.role === 'moderator') ? 'admin' : (user.role === 'client' ? 'user' : (user.role === 'technician' ? 'technician' : 'user')),
          queryId,
          data => { if (!cancelled) { setSchedules([...data].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))); setLoading(false); } },
          () => { if (!cancelled) { setLoadError('Sem permissão ou sem conexão para ler os agendamentos. Tente de novo ou fale com o administrador.'); setLoading(false); } },
        );
      } catch {
        if (!cancelled) { setLoadError('Não foi possível carregar os agendamentos. Verifique a conexão e tente de novo.'); setLoading(false); }
      }
    };
    init();
    return () => { cancelled = true; unsubscribe(); };
  }, [user, isAdmin, reloadKey]);

  // --- FILTROS, JANELA E INDICADORES ---
  const {
    filters, setFilter, resetFilters, adminTab, setAdminTab, statusFilter, setStatusFilter, showMyRequests, setShowMyRequests,
    filteredList, tabCounts, isPrivileged, history, windowStart,
  } = useScheduleFilters(schedules, technicians, user, now, { overdue: searchParams.get('overdue') === '1' });

  const stats = useScheduleStats(schedules, technicians, viewDate, isPrivileged);
  const { handleExportPDF, handleExportExcel, isExporting } = useScheduleExport(filteredList, technicians, companies, user, viewDate, stats);

  const centralView: CentralView = (() => {
    const raw = searchParams.get('view');
    return raw === 'calendar' || raw === 'calendario' ? 'calendar' : raw === 'kanban' ? 'kanban' : 'list';
  })();
  const centralArea = searchParams.get('area') === 'dados' ? 'data' : 'operation';
  const adminMode = isPrivileged && !showMyRequests;

  const queueCtx: QueueContext = useMemo(() => ({
    now,
    deadlines: { claimDeadlineMinutes: config.claimDeadlineMinutes, confirmationDeadlineMinutes: config.confirmationDeadlineMinutes, deadlineWarningMinutes: config.deadlineWarningMinutes },
    timeZone: config.timezone,
  }), [now, config]);

  const overdueItems = useMemo(() => schedules
    .map(schedule => ({ schedule, delay: getDelayState(schedule, now) }))
    .filter(item => item.delay.isOverdue)
    .sort((a, b) => b.delay.overdueMinutes - a.delay.overdueMinutes), [schedules, now]);

  const orderedList = useMemo(
    () => (adminMode ? sortQueue(filteredList, queueOrder, queueCtx) : [...filteredList].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0) || b.id.localeCompare(a.id))),
    [filteredList, adminMode, queueOrder, queueCtx],
  );
  const kanbanList = useMemo(
    () => sortQueue(schedules.filter(s => isInDisplayWindow(s, windowStart)), queueOrder, queueCtx),
    [schedules, windowStart, queueOrder, queueCtx],
  );

  const userStats = useMemo(() => {
    const mine = isPrivileged ? schedules.filter(s => isRequestedBy(s, user?.id)) : schedules;
    const completed = mine.filter(s => effectiveStatus(s) === 'CONCLUIDO').length;
    const canceled = mine.filter(s => effectiveStatus(s) === 'CANCELADO').length;
    return { total: mine.length, completed, canceled, pending: mine.length - completed - canceled };
  }, [schedules, isPrivileged, user?.id]);

  const filtering = useMemo(() => JSON.stringify(filters) !== JSON.stringify(DEFAULT_QUEUE_FILTERS), [filters]);
  // "Mostrar mais" volta ao padrão quando qualquer filtro muda.
  const filterKey = [adminTab, statusFilter, JSON.stringify(filters), showMyRequests, queueOrder, centralView].join('|');
  const visibleLimit = limitState.key === filterKey ? limitState.limit : PAGE_SIZE;

  // --- URL: ?view=, ?area=, ?overdue=1 e ?schedule=<id> ---
  const updateParams = (change: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams);
    change(next);
    setSearchParams(next, { replace: true });
  };
  const setCentralView = (view: CentralView) => {
    setShowMyRequests(false);
    if (view !== 'list' && filters.overdue) setFilter('overdue', false);
    updateParams(next => {
      next.delete('area'); next.delete('overdue');
      if (view === 'list') next.delete('view'); else next.set('view', view);
    });
  };
  const setCentralArea = (area: 'operation' | 'data') => updateParams(next => { if (area === 'data') next.set('area', 'dados'); else next.delete('area'); next.delete('view'); });
  const toggleOverdueFilter = () => {
    const enabled = !filters.overdue;
    setFilter('overdue', enabled);
    updateParams(next => { if (enabled) next.set('overdue', '1'); else next.delete('overdue'); });
  };
  const toggleMyRequests = () => {
    const next = !showMyRequests;
    setShowMyRequests(next);
    if (next && filters.overdue) setFilter('overdue', false);
    if (next && centralView !== 'list') updateParams(params => params.delete('view'));
  };

  const overdueParam = searchParams.get('overdue') === '1';

  const scheduleParam = searchParams.get('schedule');
  const closeSelectedSchedule = () => {
    setSelectedSchedule(null);
    if (scheduleParam) updateParams(next => next.delete('schedule'));
  };

  // --- AÇÕES ---
  const handleNavigateMonth = (direction: 'prev' | 'next') => {
    const next = new Date(viewDate);
    next.setDate(1);
    next.setMonth(viewDate.getMonth() + (direction === 'next' ? 1 : -1));
    setViewDate(next);
  };

  const handleCopyConfirmation = async (e: React.MouseEvent, schedule: Schedule) => {
    e.stopPropagation();
    const tech = technicians.find(t => t.id === schedule.technicianId);
    const text = `Nova ordem de serviço (${schedule.id.substring(0, 8).toUpperCase()}) disponível.\n\n` +
      `Olá, ${firstName(schedule.clientName || schedule.requesterName)}!\n\n` +
      `O seu agendamento de ${schedule.serviceType} para o veículo ${schedule.vehicleModel} (${schedule.vehiclePlate}) foi confirmado.\n\n` +
      `Data: ${formatBrDate(schedule.confirmedDate, 'A definir')}\n` +
      `Horário: ${schedule.confirmedTime || 'A definir'}\n` +
      `Técnico responsável: ${tech?.name || 'A definir'}\n` +
      `O atendimento será realizado no endereço informado.\n\n` +
      `Fique tranquilo(a), nossa equipe estará no local dentro do horário programado.`;
    try {
      await navigator.clipboard.writeText(text);
      addNotification('success', 'Copiado', 'Mensagem de confirmação copiada.');
    } catch {
      addNotification('error', 'Não foi possível copiar', 'Permita o acesso à área de transferência e tente de novo.');
    }
  };

  const persistSchedule = async (updated: Schedule, openAfter: boolean) => {
    const previous = schedules.find(s => s.id === updated.id);
    const statusChanged = previous && previous.status !== updated.status;
    await storage.saveSchedule(updated);
    storage.logAction(user, 'UPDATE', 'Schedule', `Atualizou agendamento: ${updated.vehiclePlate}`, updated.id);
    if (openAfter) setSelectedSchedule(updated);
    if (statusChanged && updated.clientPhone) {
      const msg = whatsappService.getScheduleStatusMessage(
        firstName(updated.clientName || updated.requesterName),
        updated.vehiclePlate,
        updated.status,
        updated.confirmedDate ? `${formatBrDate(updated.confirmedDate)} às ${updated.confirmedTime || 'horário a definir'}` : undefined,
      );
      whatsappService.sendMessage(updated.clientPhone, msg);
    }
  };

  const handleUpdateSchedule = async (updated: Schedule) => {
    try { await persistSchedule(updated, true); } catch { addNotification('error', 'Erro', 'Falha ao salvar agendamento.'); }
  };

  const handleKanbanMove = async (schedule: Schedule, target: KanbanLaneId) => {
    if (movingId) return;
    const blocked = moveBlockedReason(schedule, target);
    if (blocked) { addNotification('error', 'Movimento não permitido', blocked); setSelectedSchedule(schedule); return; }
    setMovingId(schedule.id);
    try {
      await persistSchedule(applyKanbanMove(schedule, target, user?.name || 'Operador'), false);
      addNotification('success', 'Etapa atualizada', `${schedule.vehiclePlate} foi movido no quadro.`);
    } catch { addNotification('error', 'Não foi possível mover', 'Abra a ficha e confira os dados necessários para esta etapa.'); }
    finally { setMovingId(''); }
  };

  /** Valida o serviço que aguardava vínculo (vai para Concluída). */
  const handleValidate = async (schedule: Schedule) => {
    const missing = completionMissing(schedule);
    if (missing.length || !canMoveKanban(schedule, 'finalizadas')) {
      addNotification('error', 'Ficha incompleta', missing.length ? `Falta: ${missing.join(', ')}.` : 'Abra a ficha e confira os dados necessários.');
      setSelectedSchedule(schedule);
      return;
    }
    await handleKanbanMove(schedule, 'finalizadas');
  };

  const handleClaim = async (schedule: Schedule) => {
    if (busyId) return;
    setBusyId(schedule.id);
    try {
      await schedulingApi.claim(schedule.id);
      addNotification('success', 'Solicitação assumida', `Você é o responsável pela análise de ${schedule.vehiclePlate}.`);
    } catch (error) {
      addNotification('error', 'Não foi possível assumir', describeClaimError(error));
    } finally { setBusyId(''); }
  };

  const handleTransfer = async (schedule: Schedule, userId: string) => {
    if (busyId) return;
    setBusyId(schedule.id);
    try {
      await schedulingApi.assign(schedule.id, userId);
      addNotification('success', 'Responsável transferido', `A análise de ${schedule.vehiclePlate} mudou de responsável.`);
      setTransferTarget(null);
    } catch (error) {
      addNotification('error', 'Não foi possível transferir', describeClaimError(error));
    } finally { setBusyId(''); }
  };

  const handleDeleteSchedule = async (id: string) => {
    const s = schedules.find(item => item.id === id);
    await storage.deleteSchedule(id);
    if (user && s) storage.logAction(user, 'DELETE', 'Schedule', `Removeu agendamento: ${s.vehiclePlate}`, id);
    setSelectedSchedule(null);
    addNotification('success', 'Excluído', 'Agendamento removido.');
  };

  // --- RENDER ---
  const listColumns = adminMode ? 'grid grid-cols-1 gap-6 xl:grid-cols-[repeat(2,minmax(0,1fr))]' : 'space-y-4';

  const renderList = () => {
    if (loading) return <div className={listColumns} aria-busy="true" aria-label="Carregando agendamentos">{[0, 1, 2, 3].map(i => <Skeleton key={i} h={300} rounded="2xl" />)}</div>;
    if (loadError) return <Alert tone="danger" title="Falha ao carregar" action={<Button size="sm" variant="outline" onClick={() => setReloadKey(k => k + 1)}><RotateCw size={14} aria-hidden /> Tentar de novo</Button>}>{loadError}</Alert>;
    if (filteredList.length === 0) {
      return (
        <div className="rounded-2xl border border-line bg-surface">
          <EmptyState
            icon={<ClipboardList size={22} aria-hidden />}
            title={filtering ? 'Nenhuma solicitação com esses filtros' : schedules.length === 0 ? 'Nenhuma solicitação ainda' : 'Nenhuma solicitação por aqui'}
            description={filtering ? 'Ajuste a busca ou limpe os filtros para ver mais resultados.' : schedules.length === 0 ? 'Crie a primeira solicitação de serviço para acompanhá-la aqui.' : 'Não há solicitações nesta lista.'}
            action={filtering
              ? <Button variant="outline" onClick={() => { resetFilters(); if (overdueParam) updateParams(next => next.delete('overdue')); }}>Limpar filtros</Button>
              : <Button onClick={() => navigate('/schedule/new')}><Plus size={16} aria-hidden /> Nova solicitação</Button>}
          />
        </div>
      );
    }
    const visible = orderedList.slice(0, visibleLimit);
    return (
      <>
        <div className={listColumns}>
          {visible.map((item, index) => adminMode
            ? <AdminScheduleCard
                key={item.id} item={item} queuePosition={index + 1} technicians={technicians} now={now}
                onClick={setSelectedSchedule} onValidate={handleValidate} onClaim={handleClaim} onTransfer={setTransferTarget}
                deadline={deadlineFor(item, queueCtx)} busy={busyId === item.id}
              />
            : <UserScheduleCard key={item.id} item={item} listPosition={index + 1} technicians={technicians} now={now} onClick={setSelectedSchedule} onCopy={handleCopyConfirmation} />)}
        </div>
        {orderedList.length > visibleLimit && (
          <div className="flex flex-col items-center gap-2 py-2">
            <p className="text-xs font-medium text-fg-2">Mostrando {visible.length} de {orderedList.length}</p>
            <Button variant="outline" size="lg" onClick={() => setLimitState({ key: filterKey, limit: visibleLimit + PAGE_SIZE })}>Mostrar mais</Button>
          </div>
        )}
      </>
    );
  };

  const queueHeader = (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
      <div>
        <p className="text-sm font-black text-fg-1">{centralView === 'kanban' ? 'Ordem dos cards' : 'Fila de serviços'}</p>
        <p className="text-xs text-fg-2" aria-live="polite">{centralView === 'kanban' ? kanbanList.length : filteredList.length} solicitações · {ORDER_HINT[queueOrder]}</p>
      </div>
      <label className="flex items-center gap-2 text-xs font-bold text-fg-2">
        Ordenar
        <select value={queueOrder} onChange={event => setQueueOrder(event.target.value as QueueOrder)} className={cn(nativeFieldClass, 'w-auto text-xs font-bold')}>
          <option value="priority">Prioridade e chegada</option>
          <option value="arrival">Ordem de chegada</option>
          <option value="deadline">Prazo vencendo</option>
        </select>
      </label>
    </div>
  );

  const historyNotice = history.windowed && centralView !== 'calendar' && (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line px-4 py-3 text-xs text-fg-2">
      <span>Mostrando as OS em aberto e as criadas nos últimos {SCHEDULE_WINDOW_DAYS} dias{history.revealedCount ? `, mais ${history.revealedCount} do histórico` : ''}. Filtros de data mais antigos carregam o histórico automaticamente.</span>
      <Button variant="secondary" size="sm" onClick={history.loadMore} disabled={history.hiddenCount === 0} className="normal-case tracking-normal text-xs font-bold">Carregar histórico (mais 12 meses)</Button>
    </div>
  );

  const header = adminMode || (isPrivileged && showMyRequests) ? (
    <div className="flex flex-col items-start justify-between gap-6 xl:flex-row xl:items-end">
      <div>
        <h1 className="font-display text-2xl font-black uppercase tracking-tight text-fg-1 sm:text-3xl xl:whitespace-nowrap">Central de Agendamentos</h1>
        <p className="mt-1 text-xs font-medium text-fg-2">Gerencie solicitações, orçamentos e agenda da equipe.</p>
      </div>
      <div className="flex w-full flex-wrap gap-3 xl:w-auto xl:justify-end">
        {!showMyRequests && (
          <div role="group" aria-label="Visão da central" className="no-scrollbar flex w-full overflow-x-auto rounded-2xl border border-line bg-surface-2 p-1 sm:inline-flex sm:w-auto">
            {VIEW_OPTIONS.map(option => {
              const Icon = option.icon;
              const selected = centralView === option.id;
              return (
                <button key={option.id} type="button" aria-pressed={selected} onClick={() => setCentralView(option.id)} className={cn(toggleBase, selected ? 'bg-surface text-fg-1 shadow-sm' : 'text-fg-2 hover:text-fg-1')}>
                  <Icon size={15} aria-hidden className={selected && option.id !== 'list' ? 'text-primary-500' : ''} /> {option.label}
                </button>
              );
            })}
          </div>
        )}
        <button
          type="button"
          aria-pressed={showMyRequests}
          onClick={toggleMyRequests}
          className={cn('flex min-h-11 items-center gap-2 rounded-2xl border px-5 py-3 text-2xs font-black uppercase tracking-widest transition-all duration-quick focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500', showMyRequests ? 'border-transparent bg-fg-1 text-surface' : 'border-line bg-surface text-fg-2 hover:border-line-strong')}
        >
          <UserCircle2 size={16} aria-hidden /> Minhas Solicitações
        </button>
        {centralArea === 'data' && centralView === 'list' && !showMyRequests && (
          <div className="flex items-center rounded-2xl border border-line bg-surface p-1 shadow-sm">
            <IconButton aria-label="Mês anterior" icon={<ChevronLeft size={16} aria-hidden />} onClick={() => handleNavigateMonth('prev')} />
            <div className="flex w-28 flex-col items-center sm:w-32">
              <span className="text-2xs font-black uppercase tracking-widest text-fg-3">Período</span>
              <span className="text-xs font-black uppercase text-fg-1">{viewDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</span>
            </div>
            <IconButton aria-label="Próximo mês" icon={<ChevronRight size={16} aria-hidden />} onClick={() => handleNavigateMonth('next')} />
          </div>
        )}
      </div>
    </div>
  ) : (
    <div className="flex flex-col items-start justify-between gap-6 xl:flex-row xl:items-end">
      <div>
        <h1 className="font-display text-2xl font-black uppercase tracking-tight text-fg-1 sm:text-3xl xl:whitespace-nowrap">Minhas Solicitações</h1>
        <p className="mt-1 text-xs font-medium text-fg-2">Acompanhe o andamento dos serviços em sua frota.</p>
      </div>
      <Button size="lg" onClick={() => navigate('/schedule/new')} className="w-full xl:w-auto"><Plus size={18} strokeWidth={3} aria-hidden /> Nova Solicitação</Button>
    </div>
  );

  const showUserStats = !isPrivileged || showMyRequests;
  const showOperationalList = !isPrivileged || showMyRequests || (centralArea === 'operation' && centralView !== 'calendar');
  // A ficha acompanha a versão ao vivo da OS; `?schedule=<id>` abre a ficha direto pelo link.
  const selectedNamed = selectedSchedule ? (schedules.find(s => s.id === selectedSchedule.id) ?? selectedSchedule) : (scheduleParam ? schedules.find(s => s.id === scheduleParam) ?? null : null);

  return (
    <PageContainer className="min-w-0 space-y-6">
      {header}

      {adminMode && centralView === 'list' && (
        <div role="group" aria-label="Área da central" className="inline-flex w-full rounded-2xl bg-surface-2 p-1.5 sm:w-auto">
          {([['operation', 'Área operacional'], ['data', 'Área de dados']] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={centralArea === id} onClick={() => setCentralArea(id)} className={cn('min-h-11 flex-1 rounded-xl px-3 py-3 text-2xs font-black uppercase tracking-widest transition-all duration-quick focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:flex-none sm:px-7', centralArea === id ? 'bg-surface text-fg-1 shadow-sm' : 'text-fg-2')}>{label}</button>
          ))}
        </div>
      )}

      {adminMode && centralView === 'list' && centralArea === 'operation' && <TechnicianAvailabilityAlert technicians={technicians} />}

      {adminMode && centralView === 'list' && centralArea === 'data' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <UserStat label="Total no mês" value={stats.total} />
            <UserStat label="Agendadas" value={stats.scheduled} tone="text-blue-600 dark:text-blue-400" />
            <UserStat label="Concluídas" value={stats.completed} tone="text-emerald-600 dark:text-emerald-400" />
            <UserStat label="Canceladas" value={stats.canceled} tone="text-red-600 dark:text-red-400" />
          </div>
          <StatBlocks data={stats} />
        </div>
      )}

      {showUserStats && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <UserStat label="Total" value={userStats.total} />
          <UserStat label="Pendentes" value={userStats.pending} tone="text-yellow-600 dark:text-yellow-400" />
          <UserStat label="Concluídas" value={userStats.completed} tone="text-emerald-600 dark:text-emerald-400" />
          <UserStat label="Canceladas" value={userStats.canceled} tone="text-red-600 dark:text-red-400" />
        </div>
      )}

      {adminMode && centralView === 'calendar' && (
        <OperationalCalendar embedded sourceSchedules={schedules} sourceTechnicians={technicians} sourceCompanies={companies} onOpenSchedule={setSelectedSchedule} />
      )}

      {showOperationalList && (
        <>
          <div className="flex flex-col gap-4">
            {adminMode && centralView === 'list' && !loading && (
              <OverdueVehiclesPanel items={overdueItems} technicians={technicians} active={filters.overdue} onToggle={toggleOverdueFilter} onOpen={setSelectedSchedule} />
            )}
            {centralView !== 'kanban' && (
              <div className="flex flex-col gap-4 xl:flex-row xl:items-center">
                <ScheduleTabs isPrivileged={adminMode} adminTab={adminTab} setAdminTab={setAdminTab} statusFilter={statusFilter} setStatusFilter={setStatusFilter} counts={tabCounts} overdueActive={adminMode && filters.overdue} />
                <ScheduleSearchBar
                  searchTerm={filters.search} setSearchTerm={value => setFilter('search', value)} isPrivileged={adminMode}
                  onExportPDF={handleExportPDF} onExportExcel={handleExportExcel} isExporting={isExporting}
                  filterStartDate={filters.startDate} setFilterStartDate={value => setFilter('startDate', value)}
                  filterEndDate={filters.endDate} setFilterEndDate={value => setFilter('endDate', value)}
                />
              </div>
            )}
            {adminMode && centralView !== 'kanban' && <ScheduleDropdownFilters technicians={technicians} filters={filters} setFilter={setFilter} />}
          </div>

          {adminMode && queueHeader}
          {adminMode && historyNotice}

          {adminMode && centralView === 'kanban' ? (
            loading ? <Skeleton h={320} rounded="2xl" />
              : loadError ? <Alert tone="danger" title="Falha ao carregar" action={<Button size="sm" variant="outline" onClick={() => setReloadKey(k => k + 1)}>Tentar de novo</Button>}>{loadError}</Alert>
              : <ScheduleKanban schedules={kanbanList} technicians={technicians} onOpen={setSelectedSchedule} onMove={handleKanbanMove} movingId={movingId} now={now} />
          ) : renderList()}
        </>
      )}

      <TransferResponsibleModal schedule={transferTarget} busy={!!transferTarget && busyId === transferTarget.id} onClose={() => setTransferTarget(null)} onConfirm={handleTransfer} />

      {selectedNamed && (
        <TrackingModal
          schedule={selectedNamed}
          technicians={technicians}
          companies={companies}
          onClose={closeSelectedSchedule}
          onUpdate={handleUpdateSchedule}
          onDelete={handleDeleteSchedule}
          currentUser={user}
        />
      )}
    </PageContainer>
  );
};
