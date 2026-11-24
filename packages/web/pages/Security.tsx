import React, { useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BarChart3, Flame, Search, ShieldAlert, Siren, AlertTriangle } from 'lucide-react';
import { Button, PageContainer, PageHeader, SegmentedControl } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { hasPermission, PERMISSIONS } from '../utils/permissions';
import { HeatmapTab } from './security/HeatmapTab';
import { IncidentsTab } from './security/IncidentsTab';
import { StatsTab } from './security/StatsTab';
import { VehicleLookupTab } from './security/VehicleLookupTab';
import { useIncidents } from './security/hooks/useIncidents';

type TabKey = 'incidents' | 'stats' | 'heatmap' | 'lookup';
const TABS: Array<{ value: TabKey; label: string }> = [
  { value: 'incidents', label: 'Ocorrências' },
  { value: 'stats', label: 'Indicadores' },
  { value: 'heatmap', label: 'Mapa de calor' },
  { value: 'lookup', label: 'Consultar veículo' },
];
const isTab = (value: string | null): value is TabKey => TABS.some(tab => tab.value === value);

/** Centro de Segurança: ocorrências, indicadores, mapa de calor e consulta de veículo. */
export const Security: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { user, customRoles } = useAuth();
  const canManage = hasPermission(user, customRoles, PERMISSIONS.SECURITY_MANAGE) || hasPermission(user, customRoles, PERMISSIONS.SECURITY);
  const requested = params.get('tab');
  const tab: TabKey = isTab(requested) ? requested : 'incidents';
  const data = useIncidents();

  const changeTab = useCallback((next: TabKey) => {
    setParams(next === 'incidents' ? {} : { tab: next }, { replace: true });
  }, [setParams]);

  return (
    <PageContainer size="full" className="space-y-6">
      <PageHeader
        title="Centro de Segurança"
        subtitle="Gestão de sinistros, consulta de veículos e inteligência de recuperação"
        icon={<ShieldAlert size={22} aria-hidden />}
        actions={canManage ? (
          <>
            <Button variant="outline" onClick={() => changeTab('lookup')}><Search size={16} aria-hidden /> Consultar placa</Button>
            <Button variant="danger" onClick={() => navigate('/security/new')}><AlertTriangle size={16} aria-hidden /> Registrar roubo</Button>
          </>
        ) : undefined}
      />

      <p className="m-eyebrow m-eyebrow-accent -mt-4 flex items-center gap-2">
        {tab === 'incidents' && <Siren size={12} aria-hidden />}{tab === 'stats' && <BarChart3 size={12} aria-hidden />}{tab === 'heatmap' && <Flame size={12} aria-hidden />}{tab === 'lookup' && <Search size={12} aria-hidden />}
        {TABS.find(item => item.value === tab)?.label}
      </p>

      <SegmentedControl<TabKey> aria-label="Seções do Centro de Segurança" value={tab} onChange={changeTab} options={TABS} className="lg:max-w-2xl" />

      {tab === 'incidents' && <IncidentsTab {...data} onReload={data.reload} />}
      {tab === 'stats' && <StatsTab incidents={data.incidents} companies={data.companies} loading={data.loading} />}
      {tab === 'heatmap' && <HeatmapTab />}
      {tab === 'lookup' && <VehicleLookupTab canManage={canManage} />}
    </PageContainer>
  );
};
