import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CalendarOff, CalendarRange, Layers, MapPin, UserPlus, Users, Wrench } from 'lucide-react';
import { zonedNow, type ProviderType, type ScheduleBlock } from '@ktag/shared';
import { storage } from '../../services/storage';
import { schedulingData } from '../../services/schedulingData';
import { securityService } from '../../services/security';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../contexts/NotificationContext';
import { useSchedulingContext } from '../../hooks/useSchedulingContext';
import { hasPermission, PERMISSIONS } from '../../utils/permissions';
import type { Technician, User } from '../../types';
import {
  Alert, Button, Checkbox, Field, FormPage, FormSection, Input, NotFoundState, PageContainer, SegmentedControl, Select, Skeleton, StickyFormFooter, Switch,
} from '../../components/ui';
import { BrazilianDocumentInput } from '../../components/ui/brazilian-document-input';
import { BrazilianPhoneInput } from '../../components/ui/brazilian-phone-input';
import { inputClassName } from '../../components/ui/input';
import { LocationPicker } from '../../components/LocationPicker';
import { NumberInput } from '../../components/settings/scheduling/fields';
import { cn } from '../../lib/utils';
import { BlocksEditor } from './BlocksEditor';
import { ManagedMembersEditor } from './ManagedMembersEditor';
import { TechnicianWeeklyGrid } from './TechnicianWeeklyGrid';
import {
  LOCATION_OPTIONS, PROVIDER_OPTIONS, SERVICE_OPTIONS, TECHNICIAN_COLORS, attendsAtFixedPoint, diffBlocks, futureBlocks, legacyDatesToBlocks,
  newTechnicianDraft, sortBlocks, toggleInList, validateTechnicianForm, type TechnicianErrors,
} from './utils/technicianForm';
import { planUsesExtra, rulesFromWeeklyPlan, validateWeeklyPlan, weeklyPlanFromRules, orphanCodes, type WeeklyPlan } from './utils/weeklyPlan';

const RATE_FIELDS: Array<[keyof NonNullable<Technician['serviceRates']>, string]> = [
  ['installation', 'Instalação'], ['maintenance', 'Manutenção'], ['removal', 'Retirada'], ['inspection', 'Vistoria'],
  ['tagInstallation', 'Instalação de tag'], ['tagRemoval', 'Retirada de tag'], ['tagExchange', 'Troca de tag'],
];

/** Ficha de cadastro/edição de técnico em página dedicada (/technicians/new e /technicians/:id/edit). */
export const TechnicianFormPage = () => {
  const { id: routeId } = useParams<{ id: string }>();
  const isEditing = Boolean(routeId);
  const navigate = useNavigate();
  const { user, customRoles } = useAuth();
  const { addNotification } = useNotification();
  const scheduling = useSchedulingContext();
  const canPlan = hasPermission(user, customRoles || [], PERMISSIONS.OPERATIONAL_PLAN);

  const [technicians, setTechnicians] = React.useState<Technician[] | null>(null);
  const [draft, setDraft] = React.useState<Partial<Technician>>(newTechnicianDraft);
  const [hydrated, setHydrated] = React.useState(!isEditing);
  const [errors, setErrors] = React.useState<TechnicianErrors>({});
  const [planError, setPlanError] = React.useState('');
  const [summary, setSummary] = React.useState('');
  const [isSaving, setIsSaving] = React.useState(false);
  const [loadError, setLoadError] = React.useState('');
  // Escala e bloqueios só viram rascunho quando o usuário mexe; até lá valem os dados em tempo real.
  const [planDraft, setPlanDraft] = React.useState<WeeklyPlan | null>(null);
  const [blocksDraft, setBlocksDraft] = React.useState<ScheduleBlock[] | null>(null);
  const [allowExtras, setAllowExtras] = React.useState<boolean | null>(null);
  const [newId] = React.useState(() => crypto.randomUUID());
  const technicianId = routeId || newId;
  const [now] = React.useState(() => Date.now());

  React.useEffect(() => {
    let cancelled = false;
    storage.getTechnicians()
      .then(list => { if (!cancelled) setTechnicians(list); })
      .catch(() => { if (!cancelled) { setTechnicians([]); setLoadError('Não foi possível carregar os técnicos. Tente recarregar a página.'); } });
    return () => { cancelled = true; };
  }, []);

  const existing = React.useMemo(() => technicians?.find(item => item.id === routeId), [technicians, routeId]);

  /* eslint-disable react-hooks/set-state-in-effect -- hidrata o rascunho uma vez com o cadastro salvo */
  React.useEffect(() => {
    if (hydrated || !technicians) return;
    if (existing) {
      setDraft({ ...newTechnicianDraft(), ...existing, serviceRates: { installation: 0, maintenance: 0, removal: 0, inspection: 0, ...(existing.serviceRates || {}) } });
      setHydrated(true);
    }
  }, [hydrated, technicians, existing]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const config = scheduling.config;
  const today = React.useMemo(() => zonedNow(now, config.timezone).date, [now, config.timezone]);

  const stored = React.useMemo(() => weeklyPlanFromRules(scheduling.rules, technicianId, config), [scheduling.rules, technicianId, config]);
  const plan = planDraft ?? stored.plan;
  const extrasOn = allowExtras ?? planUsesExtra(plan, config);
  const storedBlocks = React.useMemo(
    () => sortBlocks(futureBlocks(scheduling.blocks.filter(block => block.technicianId === technicianId), today)),
    [scheduling.blocks, technicianId, today],
  );
  const blocks = blocksDraft ?? storedBlocks;
  const orphans = orphanCodes(plan, config);

  const patch = (changes: Partial<Technician>) => {
    setDraft(current => ({ ...current, ...changes }));
    setErrors(current => {
      const keys = Object.keys(changes);
      const next = { ...current };
      if (keys.includes('name')) delete next.name;
      if (keys.includes('email')) delete next.email;
      if (keys.includes('phone')) delete next.phone;
      if (keys.includes('cpf')) delete next.cpf;
      if (keys.includes('dailyCapacity')) delete next.dailyCapacity;
      if (keys.includes('services')) delete next.services;
      if (keys.includes('serviceRates')) delete next.rates;
      if (keys.includes('fixedServiceLocation')) { delete next.fixedName; delete next.fixedAddress; delete next.fixedCoords; }
      if (keys.includes('managedTechnicians')) delete next.members;
      return next;
    });
    setSummary('');
  };

  const provider = (draft.providerType || 'INTERNAL') as ProviderType;
  const isManagement = provider === 'MANAGEMENT_COMPANY';
  const atFixedPoint = attendsAtFixedPoint(draft);
  const selectableRegions = scheduling.regions.filter(region => region.enabled).sort((a, b) => (a.groupName || a.name).localeCompare(b.groupName || b.name, 'pt-BR'));
  const hasLegacy = Boolean(draft.unavailableDates?.length);

  const convertLegacy = (date: string) => {
    setBlocksDraft(sortBlocks([...blocks, ...legacyDatesToBlocks([date], () => crypto.randomUUID()).map(block => ({ ...block, technicianId }))]));
    patch({ unavailableDates: (draft.unavailableDates || []).filter(item => item !== date) });
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving) return;
    const found = validateTechnicianForm(draft, { others: technicians || [] });
    const planProblem = canPlan && planDraft ? validateWeeklyPlan(planDraft, config) : '';
    setErrors(found);
    setPlanError(planProblem);
    if (Object.keys(found).length || planProblem) {
      setSummary('Corrija os campos destacados para salvar.');
      addNotification('error', 'Revise o formulário', 'Corrija os campos destacados para salvar.');
      return;
    }

    setIsSaving(true);
    setSummary('');
    const tech: Technician = {
      ...(existing || {}),
      id: technicianId,
      name: (draft.name || '').trim(),
      email: (draft.email || '').trim().toLowerCase(),
      phone: draft.phone || '',
      cpf: draft.cpf || undefined,
      pixKey: draft.pixKey?.trim() || undefined,
      active: draft.active ?? true,
      color: draft.color,
      serviceLocationType: draft.serviceLocationType,
      services: draft.services || [],
      serviceRates: draft.serviceRates,
      unavailableDates: draft.unavailableDates || [],
      providerType: provider,
      companyName: provider === 'INTERNAL' ? undefined : draft.companyName?.trim() || undefined,
      fixedServiceLocation: atFixedPoint ? draft.fixedServiceLocation : undefined,
      allowedRegionIds: draft.allowedRegionIds || [],
      dailyCapacity: draft.dailyCapacity || undefined,
      managedTechnicians: isManagement ? draft.managedTechnicians || [] : [],
    };

    try {
      await storage.saveTechnician(tech);
    } catch (error) {
      setIsSaving(false);
      setSummary(error instanceof Error ? error.message : 'Não foi possível salvar o técnico.');
      return;
    }

    try {
      if (!isEditing) {
        const users = await storage.getAllUsers();
        const email = tech.email || '';
        if (!users.some(item => item.email.toLowerCase() === email)) {
          const newUser: User = {
            id: technicianId, name: tech.name, email, password: await securityService.hashPassword('123456'),
            role: 'technician', status: 'approved', createdAt: Date.now(),
          };
          await storage.registerUserRequest(newUser);
        }
      }
      if (canPlan) {
        if (planDraft) await Promise.all(rulesFromWeeklyPlan(technicianId, planDraft, config).map(rule => schedulingData.saveAvailabilityRule(rule)));
        if (blocksDraft) {
          const diff = diffBlocks(storedBlocks, blocksDraft);
          await Promise.all([...diff.toSave.map(block => schedulingData.saveBlock(block)), ...diff.toDelete.map(id => schedulingData.deleteBlock(id))]);
        }
      }
    } catch (error) {
      setIsSaving(false);
      setSummary(`O técnico foi salvo, mas a escala ou os bloqueios não: ${error instanceof Error ? error.message : 'tente novamente.'}`);
      addNotification('error', 'Escala não salva', 'Os dados do técnico foram gravados, mas a escala ou os bloqueios falharam.');
      return;
    }

    addNotification('success', 'Técnico salvo', `${tech.name} foi ${isEditing ? 'atualizado' : 'cadastrado'}.`);
    navigate('/technicians');
  };

  const createAccess = async () => {
    if (!existing) return;
    const users = await storage.getAllUsers();
    const email = (draft.email || '').toLowerCase().trim();
    if (users.some(item => item.email.toLowerCase() === email)) { addNotification('error', 'Acesso já existe', 'Este técnico já possui usuário.'); return; }
    await storage.registerUserRequest({
      id: existing.id, name: draft.name || existing.name, email, password: await securityService.hashPassword('123456'),
      role: 'technician', status: 'approved', createdAt: Date.now(),
    } as User);
    addNotification('success', 'Acesso criado', 'Usuário do técnico criado com a senha inicial.');
  };

  const back = () => navigate('/technicians');

  if (!technicians || (isEditing && !hydrated && existing)) {
    return <PageContainer size="full"><div className="space-y-4" aria-busy="true"><Skeleton h={48} w={320} /><Skeleton h={260} rounded="2xl" /><Skeleton h={260} rounded="2xl" /></div></PageContainer>;
  }
  if (isEditing && !existing) return <NotFoundState what="Técnico" onBack={back} />;

  return (
    <FormPage
      eyebrow={isEditing ? 'Ficha do técnico' : 'Novo técnico'}
      title={isEditing ? draft.name || 'Técnico' : 'Cadastro de técnico'}
      subtitle="Dados, atendimento, escala semanal e bloqueios"
      icon={<Wrench size={22} aria-hidden />}
      backLabel="Equipe técnica"
      onBack={back}
      onSubmit={handleSave}
      footer={<StickyFormFooter onCancel={back} isSaving={isSaving} submitLabel={isEditing ? 'Salvar alterações' : 'Cadastrar técnico'} />}
    >
      {(summary || loadError) && <div className="xl:col-span-2"><Alert tone="danger" title={summary || loadError} /></div>}

      <FormSection title="Dados pessoais" description="Contato, documentos e cor na agenda.">
        <Field label="Nome completo" required error={errors.name} className="sm:col-span-2"><Input value={draft.name || ''} onChange={event => patch({ name: event.target.value })} autoComplete="off" /></Field>
        <Field label="E-mail" required error={errors.email}><Input type="email" value={draft.email || ''} onChange={event => patch({ email: event.target.value })} placeholder="tecnico@exemplo.com" /></Field>
        <Field label="Telefone" required error={errors.phone}><BrazilianPhoneInput className={inputClassName} value={draft.phone || ''} onValueChange={phone => patch({ phone })} placeholder="(00) 00000-0000" /></Field>
        <Field label="CPF" error={errors.cpf}><BrazilianDocumentInput kind="cpf" className={inputClassName} value={draft.cpf || ''} onValueChange={cpf => patch({ cpf })} /></Field>
        <Field label="Chave PIX"><Input value={draft.pixKey || ''} onChange={event => patch({ pixKey: event.target.value })} /></Field>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-sm font-medium text-fg-1">Cor na agenda</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cor na agenda">
            {TECHNICIAN_COLORS.map(color => (
              <button key={color} type="button" role="radio" aria-checked={draft.color === color} aria-label={`Cor ${color}`} onClick={() => patch({ color })}
                className={cn('h-10 w-10 rounded-full border-2 transition-transform active:scale-95', draft.color === color ? 'border-fg-1 ring-2 ring-primary-500/30' : 'border-transparent')} style={{ backgroundColor: color }} />
            ))}
          </div>
        </div>
        <Switch checked={draft.active ?? true} onChange={active => patch({ active })} className="sm:col-span-2" description="Técnicos inativos não recebem novos agendamentos.">Técnico ativo</Switch>
        {isEditing && <div className="sm:col-span-2"><Button type="button" variant="outline" onClick={() => void createAccess()}><UserPlus size={16} aria-hidden />Criar acesso ao app</Button></div>}
      </FormSection>

      <FormSection title="Atendimento" description="Tipo de provedor, onde atende e quais serviços e regiões cobre.">
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor="tech-provider" className="select-none text-sm font-medium text-fg-1">Tipo de provedor</label>
          <Select<ProviderType> id="tech-provider" value={provider} onChange={providerType => patch({ providerType })} options={PROVIDER_OPTIONS.map(item => ({ value: item.value, label: item.label, description: item.hint }))} />
        </div>
        {provider !== 'INTERNAL' && (
          <Field label={isManagement ? 'Nome da gestora' : 'Empresa'} className="sm:col-span-2"><Input value={draft.companyName || ''} onChange={event => patch({ companyName: event.target.value })} /></Field>
        )}

        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-sm font-medium text-fg-1">Tipo de local</span>
          <SegmentedControl aria-label="Tipo de local" value={draft.serviceLocationType || 'Domicílio'} onChange={serviceLocationType => patch({ serviceLocationType })} options={LOCATION_OPTIONS} />
        </div>

        {atFixedPoint && (
          <div className="space-y-4 rounded-xl border border-line-2 bg-surface-2 p-4 sm:col-span-2">
            <p className="m-eyebrow flex items-center gap-2"><MapPin size={14} aria-hidden />Ponto fixo</p>
            <Field label="Nome do ponto" required error={errors.fixedName}>
              <Input value={draft.fixedServiceLocation?.name || ''} onChange={event => patch({ fixedServiceLocation: { address: '', ...draft.fixedServiceLocation, name: event.target.value } })} placeholder="Ex.: Base Centro" />
            </Field>
            <div className="isolate space-y-2">
              <LocationPicker
                initialLat={draft.fixedServiceLocation?.lat ?? config.mapCenter?.lat}
                initialLng={draft.fixedServiceLocation?.lng ?? config.mapCenter?.lng}
                onLocationSelect={(address, lat, lng) => patch({ fixedServiceLocation: { name: draft.fixedServiceLocation?.name || '', ...draft.fixedServiceLocation, address, lat, lng } })}
              />
            </div>
            {draft.fixedServiceLocation?.address
              ? <p className="text-sm text-fg-1">{draft.fixedServiceLocation.address}{Number.isFinite(draft.fixedServiceLocation.lat) && <span className="ml-2 font-mono text-caption text-fg-3">{draft.fixedServiceLocation.lat?.toFixed(5)}, {draft.fixedServiceLocation.lng?.toFixed(5)}</span>}</p>
              : <p className="text-caption text-fg-2">Busque o endereço ou toque no mapa para posicionar o ponto.</p>}
            {(errors.fixedAddress || errors.fixedCoords) && <p role="alert" className="text-caption font-medium text-danger">{errors.fixedAddress || errors.fixedCoords}</p>}
          </div>
        )}

        <Field label="Capacidade diária" hint={`Vagas por dia. Vazio usa o padrão da empresa (${config.defaultDailyCapacity}).`} error={errors.dailyCapacity}>
          <NumberInput value={draft.dailyCapacity} min={1} max={50} suffix="vagas" onChange={value => patch({ dailyCapacity: Number.isNaN(value) ? undefined : value })} />
        </Field>

        <div className="flex flex-col gap-2 sm:col-span-2">
          <span className="text-sm font-medium text-fg-1">Serviços atendidos<span className="ml-1 text-danger" aria-hidden>*</span></span>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {SERVICE_OPTIONS.map(service => (
              <Checkbox key={service} checked={draft.services?.includes(service) || false} onChange={() => patch({ services: toggleInList(draft.services || [], service) })}>{service}</Checkbox>
            ))}
          </div>
          {errors.services && <p role="alert" className="text-caption font-medium text-danger">{errors.services}</p>}
        </div>

        <div className="flex flex-col gap-2 sm:col-span-2">
          <span className="flex items-center gap-2 text-sm font-medium text-fg-1"><Layers size={14} aria-hidden />Regiões atendidas</span>
          {selectableRegions.length === 0 ? (
            <p className="text-caption text-fg-2">A empresa ainda não cadastrou regiões. Quando houver, escolha aqui onde este técnico atende (vazio = todas).</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {selectableRegions.map(region => (
                  <Checkbox key={region.id} checked={draft.allowedRegionIds?.includes(region.id) || false} onChange={() => patch({ allowedRegionIds: toggleInList(draft.allowedRegionIds || [], region.id) })}>
                    <span className="inline-flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: region.color || '#71717a' }} />{region.name}</span>
                  </Checkbox>
                ))}
              </div>
              <p className="text-caption text-fg-2">{draft.allowedRegionIds?.length ? `${draft.allowedRegionIds.length} região(ões) selecionada(s).` : 'Nenhuma marcada: atende todas as regiões.'}</p>
            </>
          )}
        </div>
      </FormSection>

      <FormSection title="Tabela de preços" description="Valores pagos ao técnico por serviço concluído (R$).">
        {RATE_FIELDS.map(([key, label]) => (
          <Field key={key} label={label} error={key === 'installation' ? errors.rates : undefined}>
            <NumberInput value={draft.serviceRates?.[key] ?? 0} min={0} step={0.01} suffix="R$" onChange={value => patch({ serviceRates: { installation: 0, maintenance: 0, removal: 0, inspection: 0, ...draft.serviceRates, [key]: Number.isNaN(value) ? 0 : value } })} />
          </Field>
        ))}
      </FormSection>

      {isManagement && (
        <FormSection title="Técnicos da gestora" description="Cada técnico próprio tem agenda individual." aside={<Users size={18} aria-hidden className="text-fg-3" />} className="xl:col-span-2">
          <div className="sm:col-span-2">
            <ManagedMembersEditor members={draft.managedTechnicians || []} onChange={managedTechnicians => patch({ managedTechnicians })} defaultCapacity={draft.dailyCapacity || config.defaultDailyCapacity} today={today} error={errors.members} />
          </div>
        </FormSection>
      )}

      <FormSection title="Escala semanal" description={isManagement ? 'Vale para a gestora; os técnicos próprios herdam esta escala.' : 'Dias da semana por janela de vagas da empresa.'} aside={<CalendarRange size={18} aria-hidden className="text-fg-3" />} className="xl:col-span-2">
        <div className="space-y-3 sm:col-span-2">
          {!canPlan && <Alert tone="info">Você pode ver a escala, mas não tem permissão para alterá-la.</Alert>}
          {canPlan && !stored.registered && !planDraft && <Alert tone="info" title="Sem escala cadastrada">Enquanto não houver escala, vale o expediente padrão da empresa ({config.defaultWorkdayStart} às {config.defaultWorkdayEnd}). Ao salvar depois de editar a grade, ela passa a valer.</Alert>}
          {orphans.length > 0 && <Alert tone="warning" title="Janelas que não existem mais">A escala marca {orphans.join(', ')}, que a empresa removeu da configuração. Elas não geram vagas.</Alert>}
          {planError && <Alert tone="danger" title={planError} />}
          <TechnicianWeeklyGrid plan={plan} onChange={setPlanDraft} config={config} allowExtras={extrasOn} onAllowExtrasChange={setAllowExtras} disabled={!canPlan} />
        </div>
      </FormSection>

      <FormSection title="Bloqueios futuros" description="Folgas e indisponibilidades, com motivo. Elas retiram as vagas do período." aside={<CalendarOff size={18} aria-hidden className="text-fg-3" />} className="xl:col-span-2">
        <div className="sm:col-span-2">
          <BlocksEditor
            idPrefix="tech-block"
            today={today}
            readOnly={!canPlan}
            blocks={blocks}
            onChange={next => setBlocksDraft(next.map(block => ({ ...block, technicianId })))}
            legacyDates={hasLegacy ? draft.unavailableDates : []}
            onRemoveLegacy={date => patch({ unavailableDates: (draft.unavailableDates || []).filter(item => item !== date) })}
            onConvertLegacy={canPlan ? convertLegacy : undefined}
          />
        </div>
      </FormSection>
    </FormPage>
  );
};
