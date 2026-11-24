import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, Pencil, Search, Send } from 'lucide-react';
import { storage } from '../services/storage';
import { hinovaService } from '../services/hinova';
import { Schedule, DeviceType, ServiceType, Vehicle, User, Company, Technician } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { LocationPicker } from '../components/LocationPicker';
import { TechnicianAvailabilityAlert } from '../components/TechnicianAvailabilityAlert';
import { Alert, Button, Combobox, Detail, Field, FormPage, FormSection, Input, SegmentedControl, Select, Textarea } from '../components/ui';
import { BrazilianPhoneInput } from '../components/ui/brazilian-phone-input';
import { inputClassName } from '../components/ui/input';
import { Spinner } from '../components/ui/spinner';
import { formatBrDate, toLocalISODate } from '../utils/scheduleDates';
import {
  STEP_LABELS, firstInvalidStep, validateScheduleRequest, validateStep,
  ScheduleRequestErrors, ScheduleRequestStep, ScheduleRequestValues,
} from '../utils/scheduleRequestForm';
import { safeText } from './schedules/utils/scheduleDomain';
import { cn } from '../lib/utils';

const SERVICE_OPTIONS: { value: ServiceType; label: string }[] = ['Instalação', 'Manutenção', 'Retirada', 'Vistoria'].map(v => ({ value: v as ServiceType, label: v }));
const DEVICE_OPTIONS: { value: DeviceType; label: string }[] = ['Rastreador', 'Rastreador + Tag', 'Tag', 'Não precisa'].map(v => ({ value: v as DeviceType, label: v }));
const YES_NO = [{ value: 'sim', label: 'Sim' }, { value: 'nao', label: 'Não' }];
const triState = (v?: boolean) => (v === undefined ? undefined : v ? 'sim' : 'nao');

/** Campo de escolha (radiogroup) com rótulo e erro inline. */
const ChoiceField: React.FC<{ label: string; error?: string; className?: string; children: React.ReactNode }> = ({ label, error, className, children }) => (
  <div className={cn('flex flex-col gap-1.5', className)}>
    <span className="text-sm font-medium text-fg-1">{label}<span className="ml-1 text-danger" aria-hidden>*</span></span>
    {children}
    {error && <p role="alert" className="text-caption font-medium text-danger">{error}</p>}
  </div>
);

export const ScheduleRequest = () => {
  const { user } = useAuth();
  const { addNotification } = useNotification();
  const navigate = useNavigate();
  const location = useLocation();
  const editSchedule = location.state?.editSchedule as Schedule | undefined;
  const isEditing = !!editSchedule;
  const canPickRequester = user?.role === 'admin' || user?.role === 'admin_tecnico';
  const canSeeTeam = canPickRequester || user?.role === 'moderator';

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [errors, setErrors] = useState<ScheduleRequestErrors>({});
  const [summaryError, setSummaryError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [vehicleDb, setVehicleDb] = useState<Vehicle[]>([]);
  const [staff, setStaff] = useState<User[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [sgaStatus, setSgaStatus] = useState<'idle' | 'loading'>('idle');
  const headingRef = useRef<HTMLHeadingElement>(null);

  const [values, setValues] = useState<ScheduleRequestValues>({
    vehiclePlate: editSchedule?.vehiclePlate ?? '',
    vehicleModel: editSchedule?.vehicleModel ?? '',
    clientName: editSchedule?.clientName ?? '',
    clientPhone: editSchedule?.clientPhone ?? '',
    deviceType: editSchedule?.deviceType,
    serviceType: editSchedule?.serviceType ?? 'Instalação',
    needsInspection: editSchedule?.needsInspection,
    paymentOnSite: editSchedule?.paymentOnSite,
    place: editSchedule ? (editSchedule.technicianId && editSchedule.locationAddress === 'Ponto Fixo' ? 'ponto_fixo' : 'volante') : null,
    technicianId: editSchedule?.technicianId ?? '',
    locationAddress: editSchedule && editSchedule.locationAddress !== 'Ponto Fixo' ? editSchedule.locationAddress : '',
    preferredDate: editSchedule?.preferredDate ?? '',
    preferredTime: editSchedule?.preferredTime ?? '',
  });
  const [extra, setExtra] = useState({
    requesterId: editSchedule?.requesterId ?? '',
    requesterName: editSchedule?.requesterName ?? '',
    companyId: editSchedule?.companyId ?? '',
    fipeValue: editSchedule?.fipeValue ?? '',
    notes: editSchedule?.notes ?? '',
    locationLat: editSchedule?.locationLat ?? 0,
    locationLng: editSchedule?.locationLng ?? 0,
  });
  const patch = (changes: Partial<ScheduleRequestValues>) => {
    setValues(prev => ({ ...prev, ...changes }));
    setErrors(prev => { const next = { ...prev }; (Object.keys(changes) as (keyof ScheduleRequestValues)[]).forEach(k => delete next[k]); return next; });
    setSummaryError('');
  };

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [vehicles, comps, techs, users] = await Promise.all([
          storage.getVehicles(), storage.getCompanies(), storage.getTechnicians(),
          canPickRequester ? storage.getAllUsers() : Promise.resolve([] as User[]),
        ]);
        if (cancelled) return;
        setVehicleDb(vehicles);
        setCompanies(comps);
        setTechnicians(techs);
        setStaff(users.filter(u => u.role !== 'client').sort((a, b) => safeText(a.name).localeCompare(safeText(b.name), 'pt-BR')));
      } catch {
        if (!cancelled) addNotification('error', 'Dados auxiliares', 'Não foi possível carregar veículos, empresas e técnicos. Você ainda pode preencher à mão.');
      }
    };
    load();
    return () => { cancelled = true; };
  }, [canPickRequester, addNotification]);

  const fixedTechnicians = useMemo(() => technicians.filter(t => t.active && t.serviceLocationType === 'Ponto Fixo'), [technicians]);
  // Com um único técnico de ponto fixo ele já vem escolhido.
  const effective: ScheduleRequestValues = {
    ...values,
    technicianId: values.technicianId || (values.place === 'ponto_fixo' && fixedTechnicians.length === 1 ? fixedTechnicians[0].id : ''),
  };
  const requesterId = extra.requesterId || user?.id || '';
  const requesterName = extra.requesterName || safeText(user?.name);

  const selectedCompany = companies.find(c => c.id === extra.companyId);
  const ctx = { requiresClientName: selectedCompany?.hasSgaIntegration === false, isEditing };
  const sgaAvailable = selectedCompany?.hasSgaIntegration !== false;

  const handlePlateChange = (raw: string) => patch({ vehiclePlate: raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7) });

  const handlePlateBlur = () => {
    const found = vehicleDb.find(v => safeText(v.plate).replace(/[^A-Z0-9]/gi, '').toUpperCase() === values.vehiclePlate);
    if (!found) return;
    patch({ vehicleModel: values.vehicleModel || safeText(found.model) });
    setExtra(prev => ({ ...prev, companyId: prev.companyId || found.companyId || '', fipeValue: prev.fipeValue || (found.fipeCode ? `FIPE: ${found.fipeCode}` : '') }));
    addNotification('success', 'Veículo encontrado', 'Dados do veículo carregados do sistema.');
  };

  const handleSgaLookup = async () => {
    if (sgaStatus === 'loading') return;
    if (values.vehiclePlate.length < 7) { setErrors(prev => ({ ...prev, vehiclePlate: 'Digite a placa completa para consultar o SGA.' })); return; }
    setSgaStatus('loading');
    try {
      const result = await hinovaService.searchVehicle(values.vehiclePlate);
      if (result?.vehicle) {
        patch({ vehicleModel: result.vehicle.model || values.vehicleModel, clientName: result.client?.name || values.clientName, clientPhone: result.client?.phone || values.clientPhone });
        setExtra(prev => ({ ...prev, fipeValue: result.price || (result.vehicle.fipeCode ? `Código FIPE: ${result.vehicle.fipeCode}` : prev.fipeValue) }));
        addNotification('success', 'SGA', 'Dados do veículo e do cliente importados.');
      } else {
        addNotification('error', 'SGA', 'Veículo não encontrado na base externa. Preencha os dados à mão.');
      }
    } catch (e) {
      addNotification('error', 'Consulta ao SGA', e instanceof Error ? e.message : 'Falha na consulta. Preencha os dados à mão.');
    } finally {
      setSgaStatus('idle');
    }
  };

  const goTo = (target: 1 | 2 | 3 | 4) => {
    setStep(target);
    setSummaryError('');
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  const next = () => {
    if (step === 4) return;
    const stepErrors = validateStep(step as ScheduleRequestStep, effective, ctx);
    if (Object.keys(stepErrors).length > 0) {
      setErrors(prev => ({ ...prev, ...stepErrors }));
      setSummaryError('Corrija os campos destacados para continuar.');
      return;
    }
    goTo((step + 1) as 2 | 3 | 4);
  };

  const submit = async () => {
    if (!user) return;
    const all = validateScheduleRequest(effective, ctx);
    const bad = firstInvalidStep(all);
    if (bad) {
      setErrors(all);
      setSummaryError('Há campos a corrigir antes de enviar.');
      goTo(bad);
      return;
    }
    setIsSaving(true);
    try {
      const pontoFixo = values.place === 'ponto_fixo';
      const common = {
        requesterId, requesterName,
        clientName: values.clientName.trim() || undefined,
        clientPhone: values.clientPhone || undefined,
        vehiclePlate: values.vehiclePlate.toUpperCase(),
        vehicleModel: values.vehicleModel.trim(),
        fipeValue: extra.fipeValue || 'Não informado',
        deviceType: values.deviceType as DeviceType,
        serviceType: values.serviceType as ServiceType,
        companyId: extra.companyId || undefined,
        preferredDate: values.preferredDate,
        preferredTime: values.preferredTime,
        notes: extra.notes || undefined,
        needsInspection: values.needsInspection,
        paymentOnSite: values.paymentOnSite,
        locationAddress: pontoFixo ? 'Ponto Fixo' : values.locationAddress,
        locationLat: pontoFixo ? 0 : extra.locationLat,
        locationLng: pontoFixo ? 0 : extra.locationLng,
        isRemoteLocation: !pontoFixo,
      };

      if (editSchedule) {
        const schedule: Schedule = {
          ...editSchedule, ...common,
          technicianId: pontoFixo ? effective.technicianId : editSchedule.technicianId,
          history: [...editSchedule.history, { action: 'Editou', actionBy: safeText(user.name), timestamp: Date.now(), details: 'Agendamento editado pelo administrador/consultor.' }],
        };
        await storage.saveSchedule(schedule);
        addNotification('success', 'Agendamento editado', 'Edição salva com sucesso.');
        navigate('/schedules');
        return;
      }

      const company = companies.find(c => c.id === extra.companyId);
      const now = new Date();
      const dd = String(now.getDate()).padStart(2, '0');
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const todayPrefix = `OS:${company?.prefix || 'GEN'}/${dd}/${mm}/${String(now.getFullYear()).slice(-2)}-`;
      const all2 = await storage.getSchedules(user.role || '', user.id || '');
      const osNumber = `${todayPrefix}${String(all2.filter(s => s.osNumber?.startsWith(todayPrefix)).length + 1).padStart(4, '0')}`;

      const schedule: Schedule = {
        id: crypto.randomUUID(), ...common,
        status: pontoFixo ? 'Confirmada' : 'Solicitada',
        technicianId: pontoFixo ? effective.technicianId : undefined,
        osNumber, createdAt: Date.now(),
        history: [{ action: 'Solicitou', actionBy: safeText(user.name), timestamp: Date.now(), details: user.id !== requesterId ? `Solicitado por Admin em nome de ${requesterName}` : 'Solicitação criada via portal' }],
      };
      if (pontoFixo) {
        schedule.confirmedDate = values.preferredDate;
        schedule.confirmedTime = values.preferredTime;
        schedule.history.push({ action: 'Confirmou', actionBy: 'Sistema', timestamp: Date.now() + 1000, details: 'Agendamento automático para Ponto Fixo' });
      }
      await storage.saveSchedule(schedule);
      addNotification('success', 'Solicitação enviada', 'Agendamento criado com sucesso.');
      navigate('/schedules');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha ao enviar a solicitação.';
      setSummaryError(message);
      addNotification('error', 'Erro', message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 4) next(); else void submit();
  };

  const today = toLocalISODate(new Date());
  const technicianName = technicians.find(t => t.id === effective.technicianId)?.name;

  const stepper = (
    <nav aria-label="Passos da solicitação" className="mx-auto w-full max-w-3xl">
      <ol className="grid grid-cols-4 gap-2">
        {STEP_LABELS.map((label, index) => {
          const n = index + 1;
          const done = n < step;
          const current = n === step;
          return (
            <li key={label}>
              <button
                type="button"
                disabled={n > step}
                onClick={() => n < step && goTo(n as 1 | 2 | 3)}
                aria-current={current ? 'step' : undefined}
                className={cn('flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-caption transition-colors duration-quick', current ? 'border-accent bg-accent-soft text-fg-1' : done ? 'border-line bg-surface text-fg-1 hover:border-line-strong' : 'border-line bg-surface-2 text-fg-3')}
              >
                <span className={cn('flex h-6 w-6 items-center justify-center rounded-full text-caption tabular-nums', current || done ? 'bg-accent text-fg-on-accent' : 'bg-surface text-fg-3')}>
                  {done ? <Check size={14} aria-hidden /> : n}
                </span>
                <span className="max-w-full truncate">{label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );

  const footer = (
    <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-line bg-surface px-4 py-3 sm:px-8 lg:left-72">
      <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3">
        <Button type="button" variant="ghost" onClick={() => navigate('/schedules')} disabled={isSaving}>Cancelar</Button>
        <div className="flex items-center gap-2">
          {step > 1 && <Button type="button" variant="outline" onClick={() => goTo((step - 1) as 1 | 2 | 3)} disabled={isSaving}><ChevronLeft size={16} aria-hidden />Voltar</Button>}
          {step < 4
            ? <Button type="submit" className="min-w-36">Continuar<ChevronRight size={16} aria-hidden /></Button>
            : <Button type="submit" disabled={isSaving} aria-busy={isSaving || undefined} className="min-w-44">{isSaving ? <Spinner size={16} label={null} /> : <Send size={16} aria-hidden />}{isSaving ? 'Enviando…' : isEditing ? 'Salvar edição' : 'Enviar solicitação'}</Button>}
        </div>
      </div>
    </div>
  );

  return (
    <FormPage
      title={isEditing ? 'Editar solicitação' : 'Nova solicitação'}
      subtitle={isEditing ? 'Altere os dados do agendamento técnico.' : 'Preencha os dados em quatro passos para agendar um serviço técnico.'}
      backLabel="Agendamentos"
      onBack={() => navigate('/schedules')}
      onSubmit={handleSubmit}
      footer={footer}
      columns={false}
    >
      <div className="mx-auto w-full max-w-3xl space-y-6">
        {stepper}
        <h2 ref={headingRef} tabIndex={-1} className="sr-only">Passo {step} de 4: {STEP_LABELS[step - 1]}</h2>
        {summaryError && <Alert tone="danger" title={summaryError} />}
        {canSeeTeam && step === 3 && <TechnicianAvailabilityAlert technicians={technicians} />}

        {step === 1 && (
          <FormSection title="Veículo e cliente" description="Informe a placa para buscar os dados no sistema.">
            {canPickRequester ? (
              <Field label="Solicitante" className="sm:col-span-2" hint="Quem pediu o serviço. Padrão: você.">
                <Combobox
                  value={requesterId}
                  onChange={id => { const u = staff.find(s => s.id === id); setExtra(prev => ({ ...prev, requesterId: id, requesterName: safeText(u?.name) || prev.requesterName })); }}
                  options={staff.map(u => ({ value: u.id, label: safeText(u.name) || safeText(u.email) || u.id }))}
                  placeholder={requesterName || 'Selecione o solicitante'}
                  searchPlaceholder="Buscar pelo nome"
                />
              </Field>
            ) : (
              <Field label="Solicitante" className="sm:col-span-2"><Input value={requesterName} disabled readOnly /></Field>
            )}
            {companies.length > 0 && (
              <Field label="Empresa responsável (regional)" className="sm:col-span-2">
                <Select value={extra.companyId || undefined} onChange={companyId => setExtra(prev => ({ ...prev, companyId }))} placeholder="Selecione a empresa" options={companies.map(c => ({ value: c.id, label: c.name }))} />
              </Field>
            )}
            <Field label="Placa" required error={errors.vehiclePlate} hint="Formato ABC1234 ou ABC1D23.">
              <Input value={values.vehiclePlate} maxLength={7} autoComplete="off" className="font-mono" onChange={e => handlePlateChange(e.target.value)} onBlur={handlePlateBlur} />
            </Field>
            <div className="flex items-start sm:pt-[1.75rem]">
              {sgaAvailable && <Button type="button" variant="outline" onClick={handleSgaLookup} loading={sgaStatus === 'loading'}><Search size={16} aria-hidden />Buscar no SGA</Button>}
            </div>
            <Field label="Modelo do veículo" required error={errors.vehicleModel}>
              <Input value={values.vehicleModel} onChange={e => patch({ vehicleModel: e.target.value })} />
            </Field>
            <Field label="Valor FIPE (R$)">
              <Input value={extra.fipeValue} inputMode="decimal" onChange={e => setExtra(prev => ({ ...prev, fipeValue: e.target.value }))} />
            </Field>
            <Field label="Nome do cliente" required={ctx.requiresClientName} error={errors.clientName} hint={ctx.requiresClientName ? 'Esta empresa não tem integração SGA.' : undefined}>
              <Input value={values.clientName} onChange={e => patch({ clientName: e.target.value })} />
            </Field>
            <Field label="Telefone do cliente" error={errors.clientPhone}>
              <BrazilianPhoneInput className={inputClassName} value={values.clientPhone} onValueChange={clientPhone => patch({ clientPhone })} />
            </Field>
          </FormSection>
        )}

        {step === 2 && (
          <FormSection title="Serviço" description="O que será feito e como será cobrado.">
            <ChoiceField label="Tipo de serviço" error={errors.serviceType} className="sm:col-span-2">
              <SegmentedControl<ServiceType> aria-label="Tipo de serviço" value={values.serviceType} onChange={serviceType => patch({ serviceType })} options={SERVICE_OPTIONS} />
            </ChoiceField>
            <Field label="Tipo de dispositivo" required className="sm:col-span-2">
              <Select value={values.deviceType} onChange={deviceType => patch({ deviceType })} placeholder="Selecione o dispositivo" options={DEVICE_OPTIONS} error={errors.deviceType} />
            </Field>
            <ChoiceField label="Vistoria necessária?" error={errors.needsInspection}>
              <SegmentedControl aria-label="Vistoria necessária" value={triState(values.needsInspection)} onChange={v => patch({ needsInspection: v === 'sim' })} options={YES_NO} />
            </ChoiceField>
            <ChoiceField label="Pagamento no local?" error={errors.paymentOnSite}>
              <SegmentedControl aria-label="Pagamento no local" value={triState(values.paymentOnSite)} onChange={v => patch({ paymentOnSite: v === 'sim' })} options={YES_NO} />
            </ChoiceField>
          </FormSection>
        )}

        {step === 3 && (
          <FormSection title="Data e local" description="Quando e onde o técnico atende.">
            <Field label="Data" required error={errors.preferredDate}>
              <Input type="date" min={isEditing ? undefined : today} value={values.preferredDate} onChange={e => patch({ preferredDate: e.target.value })} />
            </Field>
            <Field label="Horário" required error={errors.preferredTime}>
              <Input type="time" value={values.preferredTime} onChange={e => patch({ preferredTime: e.target.value })} />
            </Field>
            <ChoiceField label="Local de atendimento" error={errors.place} className="sm:col-span-2">
              <SegmentedControl<'volante' | 'ponto_fixo'> aria-label="Local de atendimento" value={values.place ?? undefined} onChange={place => patch({ place, ...(place === 'volante' ? { technicianId: '' } : {}) })} options={[{ value: 'volante', label: 'Volante (endereço do cliente)' }, { value: 'ponto_fixo', label: 'Ponto fixo' }]} />
            </ChoiceField>
            {values.place === 'ponto_fixo' && (
              <Field label="Técnico do ponto fixo" required className="sm:col-span-2" hint={fixedTechnicians.length === 0 ? 'Nenhum técnico ativo com ponto fixo. Cadastre um em Técnicos.' : undefined}>
                <Select value={effective.technicianId || undefined} onChange={technicianId => patch({ technicianId })} placeholder="Selecione o técnico" options={fixedTechnicians.map(t => ({ value: t.id, label: t.name }))} error={errors.technicianId} />
              </Field>
            )}
            {values.place === 'volante' && (
              <div className="space-y-2 sm:col-span-2">
                <span className="text-sm font-medium text-fg-1">Endereço do atendimento<span className="ml-1 text-danger" aria-hidden>*</span></span>
                <LocationPicker
                  onLocationSelect={(locationAddress, lat, lng) => { patch({ locationAddress }); setExtra(prev => ({ ...prev, locationLat: lat, locationLng: lng })); }}
                  initialLat={extra.locationLat || -5.79448}
                  initialLng={extra.locationLng || -35.211}
                  tileProvider="google"
                />
                {values.locationAddress
                  ? <p className="flex items-start gap-2 text-sm text-fg-1"><Check size={16} aria-hidden className="mt-0.5 shrink-0 text-success" />{values.locationAddress}</p>
                  : <p className="text-caption text-fg-2">Busque o endereço ou toque no mapa para escolher o ponto.</p>}
                {errors.locationAddress && <p role="alert" className="text-caption font-medium text-danger">{errors.locationAddress}</p>}
              </div>
            )}
            <Field label="Observações" className="sm:col-span-2" hint="Detalhes úteis para o técnico.">
              <Textarea rows={3} maxLength={500} value={extra.notes} onChange={e => setExtra(prev => ({ ...prev, notes: e.target.value }))} />
            </Field>
          </FormSection>
        )}

        {step === 4 && (
          <div className="space-y-4">
            {([
              { title: 'Veículo e cliente', to: 1 as const, rows: [['Placa', values.vehiclePlate], ['Modelo', values.vehicleModel], ['Cliente', values.clientName || 'Não informado'], ['Telefone', values.clientPhone || 'Não informado']] },
              { title: 'Serviço', to: 2 as const, rows: [['Serviço', values.serviceType], ['Dispositivo', values.deviceType ?? ''], ['Vistoria', values.needsInspection ? 'Sim' : 'Não'], ['Pagamento no local', values.paymentOnSite ? 'Sim' : 'Não']] },
              { title: 'Data e local', to: 3 as const, rows: [['Data', formatBrDate(values.preferredDate)], ['Horário', values.preferredTime], ['Atendimento', values.place === 'ponto_fixo' ? `Ponto fixo${technicianName ? ` (${technicianName})` : ''}` : values.locationAddress || 'Não informado'], ['Observações', extra.notes || 'Nenhuma']] },
            ]).map(section => (
              <section key={section.title} className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-display text-base font-semibold tracking-tight text-fg-1">{section.title}</h3>
                  <Button type="button" variant="ghost" size="sm" onClick={() => goTo(section.to)} aria-label={`Editar ${section.title}`}><Pencil size={14} aria-hidden />Editar</Button>
                </div>
                <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {section.rows.map(([label, value]) => <Detail key={String(label)} label={String(label)} value={value} />)}
                </dl>
              </section>
            ))}
            {values.place === 'ponto_fixo' && <Alert tone="info">Em ponto fixo o agendamento já nasce confirmado, com o técnico escolhido.</Alert>}
          </div>
        )}
      </div>
    </FormPage>
  );
};
