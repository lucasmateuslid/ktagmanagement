import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BarChart3, Building2, MapPin, Pencil, Phone, Plus, Trash2, Users, Wrench } from 'lucide-react';
import type { TechnicianAvailabilityRule } from '@ktag/shared';
import { storage } from '../services/storage';
import { schedulingData } from '../services/schedulingData';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useSchedulingContext } from '../hooks/useSchedulingContext';
import { hasPermission, PERMISSIONS } from '../utils/permissions';
import type { Schedule, Technician } from '../types';
import {
  Badge, Button, ConfirmDialog, EmptyState, PageContainer, PageHeader, SearchBar, SegmentedControl, SkeletonRows, Switch,
} from '../components/ui';
import { buttonVariants } from '../components/ui/button';
import { ReadStatusAlert } from '../components/ReadStatusAlert';
import { useReadHealth } from '../lib/readHealth';
import { cn } from '../lib/utils';
import { TechnicianStatsModal } from './technicians/TechnicianStatsModal';
import { providerLabel, attendsAtFixedPoint } from './technicians/utils/technicianForm';
import { weeklyPlanFromRules, weekVagas, weeklyRuleId } from './technicians/utils/weeklyPlan';

const TECHNICIAN_READ_SOURCES = ['technicians', 'schedules'] as const;

type TypeFilter = 'all' | 'INTERNAL' | 'EXTERNAL' | 'EQUIPMENT_COMPANY' | 'MANAGEMENT_COMPANY';
type StatusFilter = 'all' | 'active' | 'inactive';

const TYPE_OPTIONS: Array<{ value: TypeFilter; label: string }> = [
  { value: 'all', label: 'Todos' }, { value: 'INTERNAL', label: 'Interno' }, { value: 'EXTERNAL', label: 'Externo' },
  { value: 'EQUIPMENT_COMPANY', label: 'Equipadora' }, { value: 'MANAGEMENT_COMPANY', label: 'Gestora' },
];
const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'Todos' }, { value: 'active', label: 'Ativos' }, { value: 'inactive', label: 'Inativos' },
];
const ACTIVE_STATUSES = ['Confirmada', 'Reagendada', 'Em análise'];

const locationLabel = (tech: Technician) => (tech.serviceLocationType === 'Ambos' ? 'Domicílio e ponto fixo' : tech.serviceLocationType === 'Ponto Fixo' ? 'Ponto fixo' : 'Domicílio');

/** Equipe técnica: busca, filtros por tipo e status, escala resumida e acesso à ficha. */
export const Technicians = () => {
  const { user, customRoles } = useAuth();
  const { addNotification } = useNotification();
  const navigate = useNavigate();
  const scheduling = useSchedulingContext();
  const canPlan = hasPermission(user, customRoles || [], PERMISSIONS.OPERATIONAL_PLAN);

  const [technicians, setTechnicians] = React.useState<Technician[] | null>(null);
  const [schedules, setSchedules] = React.useState<Schedule[]>([]);
  const [error, setError] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [type, setType] = React.useState<TypeFilter>('all');
  const [status, setStatus] = React.useState<StatusFilter>('all');
  const [statsFor, setStatsFor] = React.useState<Technician | null>(null);
  const [toDelete, setToDelete] = React.useState<Technician | null>(null);
  const [busyId, setBusyId] = React.useState('');

  const userId = user?.id || '';
  const readHealth = useReadHealth(TECHNICIAN_READ_SOURCES);
  const load = React.useCallback(async () => {
    try {
      const [techs, all] = await Promise.all([storage.getTechnicians(), storage.getSchedules('admin', userId)]);
      setTechnicians(techs);
      setSchedules(all);
      setError('');
    } catch {
      setTechnicians(current => current ?? []);
      setError('Não foi possível carregar a equipe. Tente novamente.');
    }
  }, [userId]);
  /* eslint-disable react-hooks/set-state-in-effect -- carga inicial da equipe */
  React.useEffect(() => { void load(); }, [load]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const activeCount = React.useMemo(() => {
    const counts = new Map<string, number>();
    schedules.forEach(item => { if (item.technicianId && ACTIVE_STATUSES.includes(item.status)) counts.set(item.technicianId, (counts.get(item.technicianId) || 0) + 1); });
    return counts;
  }, [schedules]);

  const rulesByTech = React.useMemo(() => {
    const map = new Map<string, TechnicianAvailabilityRule[]>();
    scheduling.rules.forEach(rule => map.set(rule.technicianId, [...(map.get(rule.technicianId) || []), rule]));
    return map;
  }, [scheduling.rules]);

  const regionName = React.useMemo(() => new Map(scheduling.regions.map(region => [region.id, region.name])), [scheduling.regions]);

  const filtered = React.useMemo(() => {
    const term = search.trim().toLowerCase();
    return (technicians || [])
      .filter(tech => (type === 'all' || (tech.providerType || 'INTERNAL') === type)
        && (status === 'all' || (status === 'active') === tech.active)
        && (!term || [tech.name, tech.email, tech.phone, tech.companyName].some(value => (value || '').toLowerCase().includes(term))))
      .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'pt-BR'));
  }, [technicians, search, type, status]);

  const toggleActive = async (tech: Technician, active: boolean) => {
    setBusyId(tech.id);
    try {
      await storage.saveTechnician({ ...tech, active });
      setTechnicians(current => (current || []).map(item => (item.id === tech.id ? { ...item, active } : item)));
    } catch (cause) {
      addNotification('error', 'Não foi possível alterar', cause instanceof Error ? cause.message : 'Tente novamente.');
    } finally {
      setBusyId('');
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    await storage.deleteTechnician(toDelete.id);
    if (canPlan) {
      // Escala e bloqueios do técnico não fazem sentido sem ele; falha aqui não desfaz a exclusão.
      await Promise.allSettled([
        ...Array.from({ length: 7 }, (_, day) => schedulingData.deleteAvailabilityRule(weeklyRuleId(toDelete.id, day))),
        ...scheduling.blocks.filter(block => block.technicianId === toDelete.id).map(block => schedulingData.deleteBlock(block.id)),
      ]);
    }
    addNotification('success', 'Técnico excluído', `${toDelete.name} foi removido da equipe.`);
    await load();
  };

  const total = technicians?.length || 0;
  const technicianListFailed = readHealth.failed.includes('technicians') && total === 0;

  return (
    <PageContainer>
      <PageHeader
        title="Equipe técnica"
        subtitle="Instaladores, gestoras, escalas e valores"
        icon={<Wrench size={22} aria-hidden />}
        actions={<Link to="/technicians/new" className={buttonVariants({ size: 'pill' })}><Plus size={16} aria-hidden />Novo técnico</Link>}
      />

      <div className="space-y-4">
        <SearchBar value={search} onChange={setSearch} placeholder="Buscar por nome, e-mail, telefone ou empresa" sticky={false} />
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <SegmentedControl aria-label="Filtrar por tipo de provedor" value={type} onChange={setType} options={TYPE_OPTIONS} className="lg:max-w-xl" />
          <div className="flex items-center gap-3">
            <SegmentedControl aria-label="Filtrar por situação" value={status} onChange={setStatus} options={STATUS_OPTIONS} className="min-w-64" />
          </div>
        </div>
        <p className="text-caption text-fg-2" aria-live="polite">{technicians ? `${filtered.length} de ${total} técnicos` : 'Carregando equipe…'}</p>
      </div>

      <div className="mt-4">
        <ReadStatusAlert sources={TECHNICIAN_READ_SOURCES} onRetry={load} />
      </div>
      {error && <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-danger-soft px-4 py-3 text-sm text-danger">{error}<Button variant="outline" size="sm" onClick={() => void load()}>Tentar de novo</Button></div>}

      <div className="mt-4">
        {!technicians ? (
          <SkeletonRows rows={5} cols={4} />
        ) : filtered.length === 0 && technicianListFailed ? (
          <EmptyState
            icon={<Users size={22} aria-hidden />}
            title="Não foi possível carregar a equipe."
            description="Tente novamente pelo aviso acima."
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Users size={22} aria-hidden />}
            title={total === 0 ? 'Nenhum técnico cadastrado' : 'Nenhum técnico encontrado'}
            description={total === 0 ? 'Cadastre o primeiro técnico para montar a escala e receber agendamentos.' : 'Ajuste a busca ou os filtros.'}
            action={total === 0 ? <Link to="/technicians/new" className={buttonVariants()}><Plus size={16} aria-hidden />Novo técnico</Link> : undefined}
          />
        ) : (
          <ul className="space-y-3">
            {filtered.map(tech => {
              const rules = rulesByTech.get(tech.id) || [];
              const { plan, registered } = weeklyPlanFromRules(rules, tech.id, scheduling.config);
              const members = tech.managedTechnicians?.length || 0;
              const regions = tech.allowedRegionIds?.length ? tech.allowedRegionIds.map(id => regionName.get(id) || id) : [];
              const count = activeCount.get(tech.id) || 0;
              return (
                <li key={tech.id} className={cn('rounded-2xl border border-line bg-surface p-4 shadow-sm transition-colors hover:border-line-strong sm:p-5', !tech.active && 'opacity-75')}>
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-4">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl font-display text-lg font-black text-white" style={{ backgroundColor: tech.color || '#64748b' }} aria-hidden>{tech.name.charAt(0)}</span>
                      <div className="min-w-0">
                        <Link to={`/technicians/${tech.id}/edit`} className="block truncate text-sm font-black uppercase text-fg-1 hover:text-accent">{tech.name}</Link>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-caption text-fg-2">
                          <span className="inline-flex items-center gap-1"><Phone size={12} aria-hidden />{tech.phone}</span>
                          {tech.companyName && <span className="inline-flex items-center gap-1"><Building2 size={12} aria-hidden />{tech.companyName}</span>}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <Badge tone={tech.providerType === 'MANAGEMENT_COMPANY' ? 'purple' : tech.providerType && tech.providerType !== 'INTERNAL' ? 'blue' : 'neutral'} size="xs">{providerLabel(tech.providerType)}</Badge>
                          <Badge tone="neutral" size="xs" icon={<MapPin size={10} aria-hidden />}>{locationLabel(tech)}{attendsAtFixedPoint(tech) && tech.fixedServiceLocation?.name ? `: ${tech.fixedServiceLocation.name}` : ''}</Badge>
                          <Badge tone={tech.active ? 'emerald' : 'neutral'} size="xs">{tech.active ? 'Ativo' : 'Inativo'}</Badge>
                        </div>
                      </div>
                    </div>

                    <dl className="grid grid-cols-3 gap-x-6 gap-y-2 text-center lg:w-[22rem] lg:shrink-0">
                      <div>
                        <dt className="m-eyebrow">{members ? 'Técnicos' : 'Vagas/sem.'}</dt>
                        <dd className="mt-1 font-display text-lg font-black tabular-nums text-fg-1">{members ? members : registered ? weekVagas(plan) : <span className="text-sm font-bold text-fg-3">Padrão</span>}</dd>
                      </div>
                      <div>
                        <dt className="m-eyebrow">Regiões</dt>
                        <dd className="mt-1 truncate text-sm font-bold text-fg-1" title={regions.join(', ')}>{regions.length ? (regions.length > 1 ? `${regions.length} regiões` : regions[0]) : 'Todas'}</dd>
                      </div>
                      <div>
                        <dt className="m-eyebrow">Ativos</dt>
                        <dd className="mt-1 font-display text-lg font-black tabular-nums text-fg-1">{count}</dd>
                      </div>
                    </dl>

                    <div className="flex items-center justify-between gap-1 border-t border-line pt-3 lg:justify-end lg:border-0 lg:pt-0">
                      <Switch checked={tech.active} disabled={busyId === tech.id} onChange={active => void toggleActive(tech, active)} aria-label={`${tech.active ? 'Desativar' : 'Ativar'} ${tech.name}`} />
                      <div className="flex items-center gap-1">
                        <Button type="button" variant="ghost" size="icon" aria-label={`Estatísticas de ${tech.name}`} onClick={() => setStatsFor(tech)}><BarChart3 size={18} aria-hidden /></Button>
                        <Button type="button" variant="ghost" size="icon" aria-label={`Editar ${tech.name}`} onClick={() => navigate(`/technicians/${tech.id}/edit`)}><Pencil size={18} aria-hidden /></Button>
                        <Button type="button" variant="ghost" size="icon" aria-label={`Excluir ${tech.name}`} className="text-danger" onClick={() => setToDelete(tech)}><Trash2 size={18} aria-hidden /></Button>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {statsFor && <TechnicianStatsModal technician={statsFor} schedules={schedules} onClose={() => setStatsFor(null)} />}

      <ConfirmDialog
        open={Boolean(toDelete)}
        onClose={() => setToDelete(null)}
        title="Excluir técnico?"
        description={<>O técnico <strong>{toDelete?.name}</strong> será removido da equipe{canPlan ? ', junto com a escala e os bloqueios dele' : ''}. Esta ação não pode ser desfeita.</>}
        confirmLabel="Excluir"
        onConfirm={remove}
      />
    </PageContainer>
  );
};
