import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, ChevronLeft, ChevronRight, ClipboardList, Plus, RotateCw, UserRound } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../contexts/NotificationContext';
import { storage } from '../../services/storage';
import { Schedule, Technician, Company } from '../../types';
import { TrackingModal } from '../../components/TrackingModal';
import { TechnicianAvailabilityAlert } from '../../components/TechnicianAvailabilityAlert';
import { whatsappService } from '../../services/whatsappService';
import { Alert, Button, EmptyState, IconButton, PageContainer, PageHeader, SegmentedControl, Select, Skeleton, KpiCard } from '../../components/ui';
import { Calendar as OperationalCalendar } from '../Calendar';
import { cn } from '../../lib/utils';

import { useScheduleStats } from './hooks/useScheduleStats';
import { useScheduleFilters } from './hooks/useScheduleFilters';
import { useScheduleExport } from './hooks/useScheduleExport';
import { ScheduleSearchBar } from './components/filters/ScheduleSearchBar';
import { ScheduleDropdownFilters } from './components/filters/ScheduleDropdownFilters';
import { AdminScheduleCard } from './components/cards/AdminScheduleCard';
import { UserScheduleCard } from './components/cards/UserScheduleCard';
import { StatBlocks } from './components/dashboard/StatBlocks';
import { ScheduleKanban } from './components/ScheduleKanban';
import { OverduePanel } from './components/OverduePanel';
import { applyKanbanMove, KanbanLaneId, moveBlockedReason } from './utils/scheduleKanban';
import { firstName, getDelayState, isFinalStatus, QueueOrder, scheduleMatchesSearch, sortQueue } from './utils/scheduleDomain';
import { formatBrDate } from '../../utils/scheduleDates';

type CentralView = 'fila' | 'quadro' | 'calendario' | 'indicadores';
type AdminTab = 'pendentes' | 'agendados' | 'historico';

const PAGE_SIZE = 12;

/** KPI que também é filtro: botão com aria-pressed; clicar de novo desmarca (quando `onClear` existe). */
const FilterKpi: React.FC<{ label: string; value: number; pressed: boolean; onClick: () => void; tone?: 'danger' }> = ({ label, value, pressed, onClick, tone }) => (
  <button
    type="button"
    aria-pressed={pressed}
    onClick={onClick}
    className={cn(
      'm-card flex min-h-24 flex-col items-start justify-between gap-2 text-left active:scale-[0.99]',
      pressed ? 'border-accent ring-2 ring-accent-ring' : '',
    )}
    style={{ padding: 16 }}
  >
    <span className="text-caption text-fg-2">{label}</span>
    <span className={cn('font-display text-3xl font-semibold tracking-tight tabular-nums', tone === 'danger' && value > 0 ? 'text-danger' : 'text-fg-1')}>{value}</span>
  </button>
);

export const SchedulesPage = () => {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const { addNotification } = useNotification();

  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedSchedule, setSelectedSchedule] = useState<Schedule | null>(null);
  const [viewDate, setViewDate] = useState(new Date());
  const [view, setView] = useState<CentralView>('fila');
  const [queueOrder, setQueueOrder] = useState<QueueOrder>('priority');
  const [limitState, setLimitState] = useState({ key: '', limit: PAGE_SIZE });
  const [movingId, setMovingId] = useState('');

  // --- DADOS ---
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

  // --- FILTROS E INDICADORES ---
  const {
    filteredList, isPrivileged, searchTerm, setSearchTerm, statusFilter, setStatusFilter, adminTab, setAdminTab,
    showMyRequests, setShowMyRequests, filterTech, setFilterTech, filterService, setFilterService,
    filterStatusDropdown, setFilterStatusDropdown, filterDevice, setFilterDevice, filterDate, setFilterDate,
    filterOverdue, setFilterOverdue, queueCounts,
  } = useScheduleFilters(schedules, technicians, user, viewDate);

  const stats = useScheduleStats(schedules, technicians, viewDate, isPrivileged);
  const { handleExportPDF, handleExportExcel, isExporting } = useScheduleExport(filteredList, technicians, companies, user, viewDate, stats);
  const adminMode = isPrivileged && !showMyRequests;

  const overdueItems = useMemo(() => schedules.filter(s => getDelayState(s).isOverdue), [schedules]);
  const orderedList = useMemo(() => (adminMode ? sortQueue(filteredList, queueOrder) : filteredList), [filteredList, queueOrder, adminMode]);
  const kanbanList = useMemo(
    () => schedules.filter(s => scheduleMatchesSearch(s, searchTerm) && (filterTech === 'Todos Técnicos' || (filterTech === 'Sem Técnico' ? !s.technicianId : s.technicianId === technicians.find(t => t.name === filterTech)?.id))),
    [schedules, searchTerm, filterTech, technicians],
  );
  const userStats = useMemo(() => {
    // Na visão "Minhas solicitações" de um administrador, só as que ele pediu ou tocou.
    const mine = isPrivileged ? schedules.filter(s => s.requesterId === user?.id || (s.history || []).some(h => h.actionBy === user?.name)) : schedules;
    const total = mine.length;
    const completed = mine.filter(s => s.status === 'Concluída').length;
    const canceled = mine.filter(s => s.status === 'Cancelada').length;
    return { total, completed, canceled, pending: total - completed - canceled };
  }, [schedules, isPrivileged, user]);

  // O limite de "Mostrar mais" volta ao padrão quando qualquer filtro muda.
  const filterKey = [adminTab, statusFilter, searchTerm, filterTech, filterService, filterStatusDropdown, filterDevice, filterDate, filterOverdue, showMyRequests, queueOrder, view].join('|');
  const visibleLimit = limitState.key === filterKey ? limitState.limit : PAGE_SIZE;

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
    const blocked = moveBlockedReason(schedule, target);
    if (blocked) { addNotification('error', 'Movimento não permitido', blocked); return; }
    setMovingId(schedule.id);
    try {
      await persistSchedule(applyKanbanMove(schedule, target, user?.name || 'Operador'), false);
      addNotification('success', 'Atualizado', `${schedule.vehiclePlate} movido no quadro.`);
    } catch { addNotification('error', 'Erro', 'Falha ao mover a solicitação.'); }
    finally { setMovingId(''); }
  };

  const handleDeleteSchedule = async (id: string) => {
    const s = schedules.find(item => item.id === id);
    await storage.deleteSchedule(id);
    if (user && s) storage.logAction(user, 'DELETE', 'Schedule', `Removeu agendamento: ${s.vehiclePlate}`, id);
    setSelectedSchedule(null);
    addNotification('success', 'Excluído', 'Agendamento removido.');
  };

  // --- RENDER ---
  const total = schedules.length;
  const subtitle = adminMode
    ? `${total} ${total === 1 ? 'solicitação' : 'solicitações'}, ${queueCounts.pending} aguardando análise e ${queueCounts.scheduled} agendadas.`
    : 'Acompanhe o andamento dos serviços da sua frota.';

  const actions = (
    <>
      {isPrivileged && (
        <Button variant="outline" aria-pressed={showMyRequests} onClick={() => setShowMyRequests(!showMyRequests)} className={showMyRequests ? 'border-accent' : ''}>
          <UserRound size={16} aria-hidden /> Minhas solicitações
        </Button>
      )}
      <Button onClick={() => navigate('/schedule/new')}><Plus size={16} aria-hidden /> Nova solicitação</Button>
    </>
  );

  const monthNav = (
    <div className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
      <IconButton aria-label="Mês anterior" icon={<ChevronLeft size={18} aria-hidden />} onClick={() => handleNavigateMonth('prev')} />
      <span className="min-w-36 text-center text-sm font-medium text-fg-1 first-letter:uppercase" aria-live="polite">{viewDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</span>
      <IconButton aria-label="Próximo mês" icon={<ChevronRight size={18} aria-hidden />} onClick={() => handleNavigateMonth('next')} />
    </div>
  );

  const renderList = () => {
    if (loading) return <div className="grid grid-cols-1 gap-4 xl:grid-cols-2" aria-busy="true" aria-label="Carregando agendamentos">{[0, 1, 2, 3].map(i => <Skeleton key={i} h={240} rounded="2xl" />)}</div>;
    if (loadError) return <Alert tone="danger" title="Falha ao carregar" action={<Button size="sm" variant="outline" onClick={() => setReloadKey(k => k + 1)}><RotateCw size={14} aria-hidden /> Tentar de novo</Button>}>{loadError}</Alert>;
    if (filteredList.length === 0) {
      const filtering = !!(searchTerm || filterDate || filterOverdue || filterTech !== 'Todos Técnicos' || filterService !== 'Todos Serviços' || filterDevice !== 'Todos Dispositivos' || filterStatusDropdown !== 'Todos Status');
      return (
        <div className="rounded-2xl border border-line bg-surface">
          <EmptyState
            icon={<ClipboardList size={22} aria-hidden />}
            title={filtering ? 'Nenhuma solicitação com esses filtros' : total === 0 ? 'Nenhuma solicitação ainda' : 'Nada por aqui'}
            description={filtering ? 'Ajuste a busca ou limpe os filtros para ver mais resultados.' : total === 0 ? 'Crie a primeira solicitação de serviço para acompanhá-la aqui.' : 'Não há solicitações nesta lista.'}
            action={filtering
              ? <Button variant="outline" onClick={() => { setSearchTerm(''); setFilterDate(''); setFilterOverdue(false); setFilterTech('Todos Técnicos'); setFilterService('Todos Serviços'); setFilterDevice('Todos Dispositivos'); setFilterStatusDropdown('Todos Status'); }}>Limpar filtros</Button>
              : <Button onClick={() => navigate('/schedule/new')}><Plus size={16} aria-hidden /> Nova solicitação</Button>}
          />
        </div>
      );
    }
    const visible = orderedList.slice(0, visibleLimit);
    return (
      <>
        <div className={cn('grid gap-4', adminMode ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1')}>
          {visible.map((item, index) => adminMode
            ? <AdminScheduleCard key={item.id} item={item} position={index + 1} technicians={technicians} onClick={setSelectedSchedule} />
            : <UserScheduleCard key={item.id} item={item} technicians={technicians} onClick={setSelectedSchedule} onCopy={handleCopyConfirmation} />)}
        </div>
        {orderedList.length > visibleLimit && (
          <div className="flex flex-col items-center gap-2 py-2">
            <p className="text-caption text-fg-2">Mostrando {visible.length} de {orderedList.length}</p>
            <Button variant="outline" onClick={() => setLimitState({ key: filterKey, limit: visibleLimit + PAGE_SIZE })}>Mostrar mais</Button>
          </div>
        )}
      </>
    );
  };

  const queueKpis = (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {([['pendentes', 'Pendentes', queueCounts.pending], ['agendados', 'Agendados', queueCounts.scheduled], ['historico', 'Histórico', queueCounts.history]] as [AdminTab, string, number][]).map(([key, label, count]) => (
        <FilterKpi key={key} label={label} value={count} pressed={!filterOverdue && adminTab === key} onClick={() => { setFilterOverdue(false); setAdminTab(key); }} />
      ))}
      <FilterKpi label="Atrasados" value={overdueItems.length} tone="danger" pressed={filterOverdue} onClick={() => setFilterOverdue(!filterOverdue)} />
    </div>
  );

  const userKpis = (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <KpiCard label="Total" value={userStats.total} />
      <KpiCard label="Pendentes" value={userStats.pending} />
      <KpiCard label="Concluídas" value={userStats.completed} />
      <KpiCard label="Canceladas" value={userStats.canceled} />
    </div>
  );

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title={adminMode ? 'Central de agendamentos' : 'Minhas solicitações'}
        subtitle={subtitle}
        icon={<CalendarClock size={22} aria-hidden />}
        actions={actions}
        className="!mb-0"
      />

      {adminMode && (
        <SegmentedControl<CentralView>
          aria-label="Visão da central"
          value={view}
          onChange={setView}
          className="sm:w-fit"
          options={[{ value: 'fila', label: 'Fila' }, { value: 'quadro', label: 'Quadro' }, { value: 'calendario', label: 'Calendário' }, { value: 'indicadores', label: 'Indicadores' }]}
        />
      )}

      {adminMode && (view === 'fila' || view === 'quadro') && <TechnicianAvailabilityAlert technicians={technicians} />}

      {adminMode && view === 'fila' && (
        <>
          <OverduePanel items={overdueItems} technicians={technicians} active={filterOverdue} onToggle={() => setFilterOverdue(!filterOverdue)} onOpen={setSelectedSchedule} />
          {queueKpis}
          <ScheduleSearchBar searchTerm={searchTerm} setSearchTerm={setSearchTerm} isPrivileged onExportPDF={handleExportPDF} onExportExcel={handleExportExcel} isExporting={isExporting} filterDate={filterDate} setFilterDate={setFilterDate} />
          <ScheduleDropdownFilters technicians={technicians} filterTech={filterTech} setFilterTech={setFilterTech} filterService={filterService} setFilterService={setFilterService} filterStatusDropdown={filterStatusDropdown} setFilterStatusDropdown={setFilterStatusDropdown} filterDevice={filterDevice} setFilterDevice={setFilterDevice} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-fg-2" aria-live="polite">{filteredList.length} {filteredList.length === 1 ? 'solicitação' : 'solicitações'}</p>
            <div className="flex items-center gap-2">
              <span className="text-caption text-fg-2">Ordenar</span>
              <Select id="queue-order" className="w-56" value={queueOrder} onChange={setQueueOrder} options={[
                { value: 'priority', label: 'Atrasados e chegada' }, { value: 'arrival', label: 'Ordem de chegada' }, { value: 'date', label: 'Data do serviço' },
              ]} />
            </div>
          </div>
          {renderList()}
        </>
      )}

      {adminMode && view === 'quadro' && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_16rem]">
            <ScheduleSearchBar searchTerm={searchTerm} setSearchTerm={setSearchTerm} isPrivileged={false} onExportPDF={handleExportPDF} onExportExcel={handleExportExcel} isExporting={isExporting} />
            <Select id="board-tech" value={filterTech} onChange={setFilterTech} options={[{ value: 'Todos Técnicos', label: 'Todos os técnicos' }, { value: 'Sem Técnico', label: 'Sem técnico' }, ...technicians.map(t => ({ value: t.name, label: t.name }))]} />
          </div>
          {loading ? <Skeleton h={320} rounded="2xl" /> : loadError ? <Alert tone="danger" title="Falha ao carregar" action={<Button size="sm" variant="outline" onClick={() => setReloadKey(k => k + 1)}>Tentar de novo</Button>}>{loadError}</Alert>
            : <ScheduleKanban schedules={kanbanList.filter(s => !isFinalStatus(s.status) || s.status === 'Concluída')} technicians={technicians} onOpen={setSelectedSchedule} onMove={handleKanbanMove} movingId={movingId} />}
        </>
      )}

      {adminMode && view === 'calendario' && (
        <OperationalCalendar embedded sourceSchedules={schedules} sourceTechnicians={technicians} sourceCompanies={companies} onOpenSchedule={setSelectedSchedule} />
      )}

      {adminMode && view === 'indicadores' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold tracking-tight text-fg-1">Resultados do período</h2>
            {monthNav}
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard label="Total no mês" value={stats.total} />
            <KpiCard label="Agendadas" value={stats.scheduled} />
            <KpiCard label="Concluídas" value={stats.completed} />
            <KpiCard label="Canceladas" value={stats.canceled} />
          </div>
          <StatBlocks data={stats} />
        </>
      )}

      {!adminMode && (
        <>
          {userKpis}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {!isPrivileged || showMyRequests ? (
              <SegmentedControl aria-label="Filtrar solicitações" className="sm:w-72" value={statusFilter} onChange={setStatusFilter} options={[{ value: 'active', label: 'Em andamento' }, { value: 'completed', label: 'Histórico' }]} />
            ) : null}
            <div className="min-w-0 flex-1">
              <ScheduleSearchBar searchTerm={searchTerm} setSearchTerm={setSearchTerm} isPrivileged={false} onExportPDF={handleExportPDF} onExportExcel={handleExportExcel} isExporting={isExporting} />
            </div>
          </div>
          {renderList()}
        </>
      )}

      {selectedSchedule && (
        <TrackingModal
          schedule={selectedSchedule}
          technicians={technicians}
          companies={companies}
          onClose={() => setSelectedSchedule(null)}
          onUpdate={handleUpdateSchedule}
          onDelete={handleDeleteSchedule}
          currentUser={user}
        />
      )}
    </PageContainer>
  );
};
