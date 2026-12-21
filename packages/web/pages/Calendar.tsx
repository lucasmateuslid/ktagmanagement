import React, { Suspense, lazy, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { CalendarDays, RotateCw, Users } from 'lucide-react';
import { zonedNow, type UnavailabilityPeriod } from '@ktag/shared';
import { Alert, Button, ConfirmDialog, EmptyState, Field, PageContainer, Select, Skeleton } from '../components/ui';
import { TrackingModal } from '../components/TrackingModal';
import { TechnicianAvailabilityAlert } from '../components/TechnicianAvailabilityAlert';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useSchedulingContext } from '../hooks/useSchedulingContext';
import { useNow } from '../hooks/useNow';
import { schedulingData } from '../services/schedulingData';
import { storage } from '../services/storage';
import { whatsappService } from '../services/whatsappService';
import { hasPermission, PERMISSIONS } from '../utils/permissions';
import type { Company, Schedule, Technician } from '../types';
import { BlockModal } from './calendar/BlockModal';
import { DEFAULT_BLOCK_REASON, type BlockDraft } from './calendar/blockForm';
import { CalendarHeader, tabPanelId } from './calendar/CalendarHeader';
import { MonthView } from './calendar/MonthView';
import { OperationalDayView } from './calendar/OperationalDayView';
import { TeamView } from './calendar/TeamView';
import { UpcomingBanner } from './calendar/UpcomingBanner';
import { WeekView } from './calendar/WeekView';
import { rangeTitle, shiftDate, type RangeMode } from './calendar/dates';
import { scopedTechnicians, type CalendarData } from './calendar/dayModel';
import { type ZoomMinutes } from './calendar/layout';
import { isManagementCompany, type CalendarTab, type LocationScope, type ScopeSpec } from './calendar/scope';
import { upcomingSchedules } from './calendar/upcoming';
import { useCalendarSources } from './calendar/useCalendarSources';
import type { BlockRequest } from './calendar/TechnicianGrid';
import type { DayColumn } from './calendar/dayModel';

const OperationalAvailability = lazy(() => import('./calendar/OperationalAvailability'));

interface CalendarProps {
  /** Dentro da Central de agendamentos: sem contêiner de página nem modal próprio. */
  embedded?: boolean;
  sourceSchedules?: Schedule[];
  sourceTechnicians?: Technician[];
  sourceCompanies?: Company[];
  onOpenSchedule?: (schedule: Schedule) => void;
}

/** Agenda operacional: casca fina que liga dados, escopo e visões (dia, semana, mês, equipe, gestora, consulta). */
export const Calendar: React.FC<CalendarProps> = ({ embedded = false, sourceSchedules, sourceTechnicians, sourceCompanies, onOpenSchedule }) => {
  const { user, customRoles } = useAuth();
  const { addNotification } = useNotification();
  const context = useSchedulingContext();
  const sources = useCalendarSources({ sourceSchedules, sourceTechnicians, sourceCompanies });
  const nowMs = useNow(30_000);

  const [tab, setTab] = useState<CalendarTab>('home');
  const [range, setRange] = useState<RangeMode>('day');
  const [picked, setPicked] = useState<string | null>(null);
  const [managerId, setManagerId] = useState('');
  const [memberId, setMemberId] = useState('');
  const [managedLocation, setManagedLocation] = useState<LocationScope>('home');
  const [zoom, setZoom] = useState<ZoomMinutes>(20);
  const [selected, setSelected] = useState<Schedule | null>(null);
  const [blockDraft, setBlockDraft] = useState<{ draft: BlockDraft; name: string } | null>(null);
  const [blockToDelete, setBlockToDelete] = useState<{ id: string; name: string } | null>(null);

  const { technicians, schedules, companies } = sources;
  const { config } = context;
  const today = zonedNow(nowMs, config.timezone).date;
  const date = picked ?? today;
  const canManageBlocks = hasPermission(user, customRoles, PERMISSIONS.OPERATIONAL_PLAN);
  const open = onOpenSchedule ?? setSelected;

  const managers = useMemo(() => technicians.filter(isManagementCompany), [technicians]);
  const manager = managers.find(item => item.id === managerId) || managers.find(item => item.active) || managers[0];
  const effectiveRange: RangeMode = tab === 'fixed' ? 'day' : range;
  const ranges: RangeMode[] = tab === 'fixed' ? ['day'] : ['month', 'week', 'day', 'team'];

  const spec: ScopeSpec = tab === 'managed'
    ? { kind: 'managed', managerId: manager?.id, memberId: memberId || undefined, location: managedLocation }
    : { kind: tab === 'fixed' ? 'fixed' : 'home' };
  const data: CalendarData = useMemo(
    () => ({ technicians, schedules, context: { config, regions: context.regions, rules: context.rules, plans: context.plans, blocks: context.blocks }, spec, nowMs }),
    // `spec` é recriado a cada render; as partes que o compõem entram como dependência.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [technicians, schedules, config, context.regions, context.rules, context.plans, context.blocks, spec.kind, spec.managerId, spec.memberId, spec.location, nowMs],
  );
  const upcoming = useMemo(() => upcomingSchedules(schedules, nowMs, config.timezone), [schedules, nowMs, config.timezone]);

  if (user?.role === 'client') return <Navigate to="/" replace />;

  const goToDay = (day: string) => { setPicked(day); setRange('day'); };
  const changeTab = (next: CalendarTab) => {
    setTab(next);
    if (next === 'fixed') setRange('day');
  };

  const handleUpdateSchedule = async (updated: Schedule) => {
    try {
      const previous = schedules.find(item => item.id === updated.id);
      await storage.saveSchedule(updated);
      addNotification('success', 'Atualizado', 'Agendamento atualizado com sucesso.');
      if (previous && previous.status !== updated.status && updated.clientPhone) {
        const first = (updated.clientName || updated.requesterName || '').split(' ')[0];
        whatsappService.sendMessage(updated.clientPhone, whatsappService.getScheduleStatusMessage(first, updated.vehiclePlate, updated.status, updated.confirmedDate ? `${updated.confirmedDate.split('-').reverse().join('/')} às ${updated.confirmedTime || 'horário a definir'}` : undefined));
      }
      sources.reload();
      setSelected(updated);
    } catch { addNotification('error', 'Erro', 'Falha ao salvar agendamento.'); }
  };

  const handleDeleteSchedule = async (id: string) => {
    try {
      await storage.deleteSchedule(id);
      addNotification('success', 'Excluído', 'Agendamento removido com sucesso.');
      sources.reload();
      setSelected(null);
    } catch { addNotification('error', 'Erro', 'Falha ao excluir agendamento.'); }
  };

  const requestBlock = (request: BlockRequest) => setBlockDraft({
    name: request.column.name,
    draft: {
      id: request.block?.id, technicianId: request.column.id, date, period: request.block?.period ?? 'CUSTOM',
      startTime: request.startTime, endTime: request.endTime, reason: request.block?.reason ?? DEFAULT_BLOCK_REASON,
    },
  });
  const requestDelete = (column: DayColumn, block: UnavailabilityPeriod) => setBlockToDelete({ id: block.id, name: column.name });

  const title = tab === 'managed' ? 'Técnicos da gestora' : tab === 'fixed' ? 'Agenda Ponto Fixo' : 'Agenda Operacional';
  const loading = sources.loading || context.loading;
  const failure = sources.error || context.error;
  const hasScope = tab === 'managed' ? !!manager : scopedTechnicians(data).some(item => item.active);

  const managedControls = tab === 'managed' && (
    <div className="mt-3 flex flex-wrap items-end gap-3">
      <Field label="Gestora" className="w-full sm:w-64">
        <Select id="calendar-manager" value={manager?.id} placeholder="Nenhuma gestora" onChange={id => { setManagerId(id); setMemberId(''); }} options={managers.map(item => ({ value: item.id, label: `${item.companyName || item.name}${item.active ? '' : ' (inativa)'}` }))} />
      </Field>
      <Field label="Técnico" className="w-full sm:w-56">
        <Select id="calendar-member" value={memberId} onChange={setMemberId} options={[{ value: '', label: 'Todos' }, ...(manager?.managedTechnicians || []).map(member => ({ value: member.id, label: `${member.name}${member.active === false ? ' (inativo)' : ''}` }))]} />
      </Field>
      <Field label="Local" className="w-full sm:w-44">
        <Select id="calendar-location" value={managedLocation} onChange={value => setManagedLocation(value)} options={[{ value: 'home', label: 'Domicílio' }, { value: 'fixed', label: 'Ponto Fixo' }]} />
      </Field>
    </div>
  );

  const body = (() => {
    if (tab === 'availability') return <Suspense fallback={<Skeleton h={320} rounded="3xl" />}><OperationalAvailability /></Suspense>;
    if (loading) return <Skeleton h={480} rounded="2xl" aria-busy="true" />;
    if (failure) return <Alert tone="danger" title="Falha ao carregar a agenda" action={<Button size="sm" variant="outline" onClick={sources.reload}><RotateCw size={14} aria-hidden /> Tentar de novo</Button>}>{failure}</Alert>;
    if (!hasScope) {
      return (
        <div className="rounded-2xl border border-line bg-surface">
          <EmptyState
            icon={tab === 'managed' ? <Users size={22} aria-hidden /> : <CalendarDays size={22} aria-hidden />}
            title={tab === 'managed' ? 'Nenhuma gestora cadastrada' : 'Nenhum técnico ativo neste escopo'}
            description={tab === 'managed' ? 'Cadastre uma gestora e os técnicos dela para ver as agendas individuais.' : 'Cadastre ou ative técnicos que atendam neste local para montar a agenda.'}
          />
        </div>
      );
    }
    return (
      <div className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface">
        {tab === 'managed' && manager && !manager.managedTechnicians?.length && <p className="border-b border-line p-4 text-xs font-bold text-fg-2">Cadastre os técnicos desta gestora para visualizar as agendas individuais.</p>}
        {effectiveRange === 'month' && <MonthView data={data} date={date} onOpenDay={goToDay} />}
        {effectiveRange === 'week' && <WeekView data={data} date={date} technicians={technicians} onSelect={open} onOpenDay={goToDay} />}
        {effectiveRange === 'team' && <TeamView data={data} date={date} onSelect={open} onOpenDay={goToDay} />}
        {effectiveRange === 'day' && (
          <OperationalDayView
            data={data} date={date} zoom={zoom} onZoom={setZoom} restrictToOwnColumns={user?.role === 'technician'}
            canManageBlocks={canManageBlocks} blocks={context.blocks} onSelect={open} onBlock={requestBlock} onDeleteBlock={requestDelete}
          />
        )}
      </div>
    );
  })();

  const content = (
    <div className="flex min-w-0 flex-col gap-6">
      {tab !== 'availability' && !loading && <UpcomingBanner items={upcoming} technicians={technicians} onOpen={open} />}
      <CalendarHeader
        embedded={embedded} title={title} tab={tab} onTab={changeTab} ranges={ranges} range={effectiveRange} onRange={setRange}
        rangeTitle={rangeTitle(date, effectiveRange)} onShift={direction => setPicked(shiftDate(date, effectiveRange, direction))} onToday={() => setPicked(null)}
        showLegend={tab !== 'availability'}
      >
        {managedControls}
      </CalendarHeader>
      {tab !== 'managed' && tab !== 'availability' && !loading && <TechnicianAvailabilityAlert technicians={technicians} />}
      <div id={tabPanelId} role="tabpanel" aria-labelledby={`calendar-tab-${tab}`} className="min-w-0">{body}</div>

      <BlockModal
        draft={blockDraft?.draft ?? null} resourceName={blockDraft?.name ?? ''} config={config}
        onClose={() => setBlockDraft(null)}
        onSaved={message => { setBlockDraft(null); addNotification('success', 'Horário bloqueado', message); }}
      />
      <ConfirmDialog
        open={!!blockToDelete} onClose={() => setBlockToDelete(null)}
        title="Remover bloqueio" description="Esta vaga voltará a fazer parte da capacidade disponível do técnico." confirmLabel="Remover bloqueio"
        onConfirm={async () => {
          if (!blockToDelete) return;
          await schedulingData.deleteBlock(blockToDelete.id);
          addNotification('success', 'Bloqueio removido', 'O intervalo voltou a fazer parte da capacidade do técnico.');
          setBlockToDelete(null);
        }}
      />
      {selected && !onOpenSchedule && (
        <TrackingModal schedule={selected} technicians={technicians} companies={companies} onClose={() => setSelected(null)} onUpdate={handleUpdateSchedule} onDelete={handleDeleteSchedule} currentUser={user} />
      )}
    </div>
  );

  return embedded ? content : <PageContainer size="full">{content}</PageContainer>;
};
