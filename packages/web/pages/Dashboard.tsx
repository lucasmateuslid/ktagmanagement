import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useConnection } from '../contexts/ConnectionContext';
import { useAuth } from '../contexts/AuthContext';
import { Button, PageHeader, StatusDot } from '../components/ui';
import { ReadStatusAlert, readSourceLabel } from '../components/ReadStatusAlert';
import { UpdateTagsModal } from '../components/UpdateTagsModal';
import { TechnicianDashboard } from './TechnicianDashboard';
import { hasPermission, PERMISSIONS } from '../utils/permissions';
import { useReadHealth } from '../lib/readHealth';
import { useDashboardData, type DashboardList } from './dashboard/hooks/useDashboardData';
import { useOverviewExtras } from './dashboard/hooks/useOverviewExtras';
import { calculateMonthlyServiceSummary } from './dashboard/utils/dashboardCalculations';
import { buildAttentionItems, computeMonthIndicators, computeTodayAgenda, upcomingWithinHour } from './dashboard/utils/overviewCalculations';
import {
  attentionReadiness, blockReadiness, collectionStatus, subscriptionStatus, type SourceStatuses,
} from './dashboard/utils/overviewReadiness';
import {
  AttentionPanel, MonthIndicatorsCard, OverviewKpis, QuickShortcuts, SourceFailureAlert, TagSignalCard, TheftCard, TodayPanel, UpcomingBanner,
} from './dashboard/components/OverviewSections';
import { UntaggedVehiclesSection } from './dashboard/components/UntaggedVehiclesSection';
import { AnalyticsSection } from './dashboard/components/AnalyticsSection';

const INITIAL_NOW = Date.now();
/** Coleções lidas pela visão geral, na ordem do aviso de leitura. */
const READ_SOURCES: readonly (DashboardList | 'schedules')[] = ['tags', 'vehicles', 'clients', 'companies', 'categories', 'technicians', 'schedules'];

export const Dashboard = () => {
  const { user, customRoles } = useAuth();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { lastSync } = useConnection();

  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);

  const {
    tags, vehicles, companies, categories, settings, schedules, technicians, clients,
    loading, listErrors, schedulesLoaded, schedulesError, schedulesDenied, reload: reloadData,
  } = useDashboardData();

  const [now, setNow] = useState(INITIAL_NOW);
  useEffect(() => {
    const initial = setTimeout(() => setNow(Date.now()), 0);
    const iv = setInterval(() => setNow(Date.now()), 60000);
    return () => { clearTimeout(initial); clearInterval(iv); };
  }, []);

  // Cliente não tem visão geral: vai para a lista de veículos.
  useEffect(() => {
    if (user?.role === 'client') {
      navigate('/vehicles', { replace: true });
    }
  }, [user, navigate]);

  const vehiclesWithoutTag = useMemo(() => vehicles.filter(v => !v.tagId), [vehicles]);
  const serviceSummary = useMemo(() => calculateMonthlyServiceSummary(schedules, new Date(now)), [schedules, now]);

  // Visão geral: atenção agora, agenda do dia, sinal das tags, roubos e indicadores do mês.
  const canGuardian = hasPermission(user, customRoles, PERMISSIONS.GUARDIAN);
  const canSecurity = hasPermission(user, customRoles, PERMISSIONS.SECURITY);
  const extras = useOverviewExtras({ vehicles, tags, clients, companies }, { guardian: canGuardian, security: canSecurity }, now);
  const todayAgenda = useMemo(() => computeTodayAgenda(schedules, new Date(now)), [schedules, now]);
  const monthIndicators = useMemo(() => computeMonthIndicators(schedules, new Date(now)), [schedules, now]);
  const upcoming = useMemo(() => upcomingWithinHour(schedules, now), [schedules, now]);

  // Confiança nos dados: o que carregou, o que falhou e o que está desligado para este papel.
  const health = useReadHealth(READ_SOURCES);
  const statuses = useMemo<SourceStatuses>(() => {
    const list = (name: DashboardList) => collectionStatus(
      health.failed.includes(name) || listErrors.includes(name) ? 'failed' : health.stale.includes(name) ? 'stale' : undefined,
      loading,
    );
    return {
      tags: list('tags'),
      vehicles: list('vehicles'),
      companies: list('companies'),
      categories: list('categories'),
      technicians: list('technicians'),
      clients: list('clients'),
      // A escuta também registra a saúde: agenda vazia só da cópia local é falha, não "0 serviços".
      schedules: subscriptionStatus({
        loaded: schedulesLoaded, error: schedulesError || health.failed.includes('schedules'), denied: schedulesDenied,
      }),
      guardian: canGuardian ? subscriptionStatus({ loaded: extras.guardianReady, error: extras.guardianError }) : 'off',
      thefts: canSecurity ? subscriptionStatus({ loaded: extras.theftsReady, error: extras.theftsError }) : 'off',
    };
  }, [health.failed, health.stale, listErrors, loading, schedulesLoaded, schedulesError, schedulesDenied, canGuardian, canSecurity, extras.guardianReady, extras.guardianError, extras.theftsReady, extras.theftsError]);

  const attention = attentionReadiness(statuses);
  const attentionItems = useMemo(() => buildAttentionItems({
    guardian: attention.useGuardian ? extras.stats : null,
    openIncidents: canSecurity && attention.useIncidents ? (extras.thefts?.open ?? null) : null,
    pendingToday: attention.useSchedules ? todayAgenda.pending : 0,
    vehiclesWithoutTag: attention.useVehicles ? vehiclesWithoutTag.length : 0,
  }), [attention.useGuardian, attention.useIncidents, attention.useSchedules, attention.useVehicles, extras.stats, extras.thefts, canSecurity, todayAgenda.pending, vehiclesWithoutTag.length]);

  const reloadExtras = extras.reload;
  const retry = useCallback(async () => {
    await Promise.all([reloadData(), reloadExtras()]);
  }, [reloadData, reloadExtras]);

  if (user?.role === 'client') return null;
  if (user?.role === 'technician' || user?.role === 'admin_tecnico') return <TechnicianDashboard />;

  // Lista que lançou (ex.: ao decifrar) não passa pelo registro de leituras: sem isto, ficaria sem aviso nem "Tentar novamente".
  const unregisteredListFailures = listErrors.filter(name => !health.failed.includes(name)).map(readSourceLabel);
  const ownFailures = [
    ...unregisteredListFailures,
    statuses.schedules === 'failed' && !health.failed.includes('schedules') && 'agendamentos',
    statuses.guardian === 'failed' && 'fichas do Guardião',
    statuses.thefts === 'failed' && 'roubos e furtos',
  ].filter((name): name is string => Boolean(name));

  return (
    <div className="mx-auto max-w-[1600px] space-y-7 pb-24 font-sans">
      <PageHeader
        title={t('overview')}
        subtitle="Console de operações"
        className="mb-0 sm:mb-0"
        actions={(
          <>
            <Button size="sm" onClick={() => setIsUpdateModalOpen(true)}>
              <RefreshCw size={14} aria-hidden /> Atualizar veículos
            </Button>
            {lastSync && (
              <span className="hidden min-h-10 items-center gap-2 rounded-pill border border-line bg-surface px-4 font-mono text-caption text-fg-2 sm:inline-flex">
                <StatusDot tone="success" />
                ONLINE: {new Date(lastSync).toLocaleTimeString()}
              </span>
            )}
          </>
        )}
      />

      <div className="space-y-3 empty:hidden">
        <ReadStatusAlert sources={READ_SOURCES} onRetry={retry} />
        <SourceFailureAlert failed={ownFailures} onRetry={retry} />
      </div>

      <UpcomingBanner items={upcoming} />
      <AttentionPanel items={attentionItems} readiness={attention.state} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <TodayPanel agenda={todayAgenda} readiness={blockReadiness('today', statuses)} />
        {canGuardian && extras.stats ? (
          <div className="lg:row-span-2">
            <TagSignalCard stats={extras.stats} rows={extras.rows} readiness={blockReadiness('tagSignal', statuses)} />
          </div>
        ) : null}
        {canSecurity ? <TheftCard summary={extras.thefts} readiness={blockReadiness('thefts', statuses)} /> : null}
      </div>

      <OverviewKpis
        input={{
          vehicles: vehicles.length,
          clients: clients.length,
          servicesOpen: serviceSummary.open,
          servicesCompleted: serviceSummary.completed,
          readiness: {
            vehicles: blockReadiness('vehicles', statuses),
            clients: blockReadiness('clients', statuses),
            servicesOpen: blockReadiness('servicesOpen', statuses),
            servicesCompleted: blockReadiness('servicesCompleted', statuses),
          },
        }}
      />
      <MonthIndicatorsCard current={monthIndicators.current} previous={monthIndicators.previous} readiness={blockReadiness('monthIndicators', statuses)} />

      <UntaggedVehiclesSection
        vehicles={vehiclesWithoutTag}
        now={now}
        canAlert={user?.role === 'admin' || user?.role === 'admin_tecnico'}
        readiness={blockReadiness('noTag', statuses)}
      />

      <QuickShortcuts />

      <AnalyticsSection
        data={{ tags, vehicles, companies, categories, schedules, technicians, settings, now, canGuardian, statuses }}
      />

      <UpdateTagsModal
        isOpen={isUpdateModalOpen}
        onClose={() => setIsUpdateModalOpen(false)}
        vehicles={vehicles}
      />
    </div>
  );
};
