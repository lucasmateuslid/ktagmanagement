import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Satellite } from 'lucide-react';
import { Alert, Checkbox, Combobox, Field, FormPage, FormSection, Input, NotFoundState, PageContainer, Skeleton, StickyFormFooter, Textarea, useToast, type ComboboxOption } from '../../components/ui';
import { jsonInit, trackersApi } from './hooks/trackersApi';
import { useTrackerFormData } from './hooks/useTrackerFormData';
import { emptyTrackerForm, toTrackerPayload, trackerToForm, validateTrackerForm, DEFAULT_STOCK, type TrackerFormErrors, type TrackerFormValues } from './utils/trackerForm';

const NONE = '__none__';
type AvailableSim = { id: string; iccid: string; phoneNumber?: string };
const chipLabel = (sim: AvailableSim) => `${sim.phoneNumber || 'Sem número'} [${sim.iccid}]`;

/** Cadastro e edição de equipamento rastreador em página dedicada (/trackers/new e /trackers/:id/edit). */
export function TrackerFormPage() {
  const { id: routeId } = useParams<{ id: string }>();
  const isEditing = Boolean(routeId);
  const navigate = useNavigate();
  const { toast } = useToast();
  const data = useTrackerFormData();
  const [available, setAvailable] = React.useState<AvailableSim[]>([]);
  const [values, setValues] = React.useState<TrackerFormValues>(emptyTrackerForm());
  const [errors, setErrors] = React.useState<TrackerFormErrors>({});
  const [hydrated, setHydrated] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [serverError, setServerError] = React.useState('');

  const existing = React.useMemo(() => data.trackers.find(item => item.id === routeId), [data.trackers, routeId]);

  React.useEffect(() => {
    trackersApi<AvailableSim[]>('/api/trackers/available-sim-cards').then(setAvailable).catch(() => undefined);
  }, []);

  /* eslint-disable react-hooks/set-state-in-effect -- hidrata o formulário uma única vez, quando os dados chegam */
  React.useEffect(() => {
    if (data.loading || hydrated) return;
    if (isEditing) { if (!existing) return; setValues(trackerToForm(existing)); }
    else setValues(emptyTrackerForm(data.models[0]?.id ?? ''));
    setHydrated(true);
  }, [data.loading, hydrated, isEditing, existing, data.models]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const patch = (changes: Partial<TrackerFormValues>) => {
    setValues(current => ({ ...current, ...changes }));
    setErrors(current => {
      const touched = Object.keys(changes) as (keyof TrackerFormValues)[];
      if (!touched.some(key => current[key])) return current;
      const next = { ...current }; touched.forEach(key => delete next[key]); return next;
    });
  };
  const back = () => navigate('/trackers');

  const modelOptions = React.useMemo<ComboboxOption[]>(() => data.models.map(model => ({ value: model.id, label: `${model.manufacturer} ${model.name}`, description: model.protocol })), [data.models]);
  const chipOptions = React.useMemo<ComboboxOption[]>(() => {
    const own = existing?.simCardId ? data.sims.find(sim => sim.id === existing.simCardId) : undefined;
    const list = [...(own && !available.some(sim => sim.id === own.id) ? [{ id: own.id, iccid: own.iccid, phoneNumber: own.phoneNumber }] : []), ...available];
    return [{ value: NONE, label: 'Sem chip' }, ...list.map(sim => ({ value: sim.id, label: chipLabel(sim) }))];
  }, [available, data.sims, existing]);
  const supplierOptions = React.useMemo<ComboboxOption[]>(() => [{ value: NONE, label: 'Sem fornecedor' }, ...data.suppliers.filter(item => item.active !== false).map(item => ({ value: item.id, label: item.name }))], [data.suppliers]);
  const brandOptions = React.useMemo<ComboboxOption[]>(() => [...new Set([...data.models.map(model => model.manufacturer), ...data.trackers.map(item => item.brand || '')].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')).map(brand => ({ value: brand, label: brand })), [data.models, data.trackers]);
  const stockOptions = React.useMemo<ComboboxOption[]>(() => [...new Set([DEFAULT_STOCK, ...data.trackers.map(item => item.stockId || '')].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')).map(stock => ({ value: stock, label: stock })), [data.trackers]);

  const chooseSupplier = async (value: string) => {
    if (value === NONE) return patch({ supplierId: '' });
    if (data.suppliers.some(item => item.id === value)) return patch({ supplierId: value });
    try { patch({ supplierId: await data.createSupplier(value) }); } catch { toast.error('Não foi possível criar o fornecedor', 'Tente novamente.'); }
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving) return;
    const validation = validateTrackerForm(values, { editing: isEditing });
    setErrors(validation); setServerError('');
    if (Object.keys(validation).length) return;
    setIsSaving(true);
    try {
      await trackersApi(isEditing ? `/api/trackers/${encodeURIComponent(routeId!)}` : '/api/trackers', jsonInit(isEditing ? 'PATCH' : 'POST', toTrackerPayload(values, { editing: isEditing })));
      toast.success(isEditing ? 'Equipamento atualizado' : 'Equipamento cadastrado');
      navigate('/trackers');
    } catch (err: any) {
      const message = err?.message || 'Não foi possível salvar o equipamento.';
      if (/IMEI/.test(message)) setErrors(current => ({ ...current, imei: message })); else setServerError(message);
    } finally { setIsSaving(false); }
  };

  if (data.loading) return <PageContainer size="full" className="space-y-4"><Skeleton className="h-16 w-full" /><Skeleton className="h-72 w-full" /></PageContainer>;
  if (data.error && !data.trackers.length) return <PageContainer size="5xl"><Alert tone="danger" title="Não foi possível carregar">{data.error}</Alert></PageContainer>;
  if (isEditing && !existing) return <NotFoundState what="Equipamento" onBack={back} />;

  return (
    <FormPage
      title={isEditing ? 'Editar equipamento' : 'Cadastrar equipamento'}
      subtitle={isEditing ? `${existing!.manufacturer} ${existing!.modelName} · IMEI ${existing!.imei}` : 'Informe o modelo e o IMEI. Os demais campos podem ser completados depois.'}
      icon={<Satellite size={22} aria-hidden />} backLabel="Voltar aos equipamentos" onBack={back} onSubmit={onSubmit}
      footer={<StickyFormFooter onCancel={back} isSaving={isSaving} submitLabel={isEditing ? 'Salvar alterações' : 'Salvar equipamento'} />}
    >
      {serverError && <div className="xl:col-span-2"><Alert tone="danger" title="Não foi possível salvar" onDismiss={() => setServerError('')}>{serverError}</Alert></div>}
      <FormSection title="Identificação" description="Modelo, IMEI e chip do equipamento.">
        <Field label="Modelo" required error={errors.modelId}>
          <Combobox value={values.modelId} onChange={modelId => patch({ modelId })} options={modelOptions} searchPlaceholder="Buscar modelo" placeholder="Selecione o modelo" />
        </Field>
        <Field label="IMEI" required error={errors.imei} hint={isEditing ? 'O IMEI não pode ser alterado.' : '15 dígitos.'}>
          <Input value={values.imei} inputMode="numeric" maxLength={15} disabled={isEditing} className="font-mono" onChange={event => patch({ imei: event.target.value.replace(/\D/g, '') })} />
        </Field>
        <Field label="Chip" error={errors.simCardId}>
          <Combobox value={values.simCardId || NONE} onChange={value => patch({ simCardId: value === NONE ? '' : value })} options={chipOptions} searchPlaceholder="Buscar por número ou ICCID" placeholder="Sem chip" />
        </Field>
        <Field label="Marca" hint="Escolha uma marca ou digite para criar." error={errors.brand}>
          <Combobox allowCreate value={values.brand} onChange={brand => patch({ brand })} options={brandOptions} searchPlaceholder="Buscar ou criar marca" placeholder="Selecione ou crie" />
        </Field>
        <Field label="Número de série" error={errors.serialNumber}>
          <Input value={values.serialNumber} maxLength={80} onChange={event => patch({ serialNumber: event.target.value })} />
        </Field>
        <Field label="Senha" hint={isEditing ? (existing?.hasPassword ? 'Há uma senha cadastrada. Deixe em branco para mantê-la.' : 'Nenhuma senha cadastrada.') : 'Opcional.'} error={errors.password}>
          <Input type="password" autoComplete="new-password" maxLength={80} value={values.password} onChange={event => patch({ password: event.target.value })} />
        </Field>
      </FormSection>

      <FormSection title="Compra e estoque" description="Origem e localização do equipamento.">
        <Field label="Fornecedor" error={errors.supplierId}>
          <Combobox allowCreate value={values.supplierId || NONE} onChange={value => void chooseSupplier(value)} options={supplierOptions} searchPlaceholder="Buscar ou criar fornecedor" placeholder="Sem fornecedor" />
        </Field>
        <Field label="Data da compra" error={errors.purchaseDate}>
          <Input type="date" value={values.purchaseDate} onChange={event => patch({ purchaseDate: event.target.value })} />
        </Field>
        <Field label="Valor (R$)" error={errors.purchaseValue}>
          <Input inputMode="decimal" placeholder="0,00" value={values.purchaseValue} onChange={event => patch({ purchaseValue: event.target.value })} />
        </Field>
        <Field label="Garantia (meses)" error={errors.warrantyMonths}>
          <Input inputMode="numeric" value={values.warrantyMonths} onChange={event => patch({ warrantyMonths: event.target.value })} />
        </Field>
        <Field label="Estoque" required error={errors.stockId}>
          <Combobox allowCreate value={values.stockId} onChange={stockId => patch({ stockId })} options={stockOptions} searchPlaceholder="Buscar ou criar estoque" placeholder="Selecione ou crie" />
        </Field>
        <Field label="Lote" error={errors.batch}>
          <Input value={values.batch} maxLength={80} onChange={event => patch({ batch: event.target.value })} />
        </Field>
      </FormSection>

      <FormSection title="Bateria e bloqueio" description="Faixa de voltagem esperada e comportamento da saída de bloqueio." className="xl:col-span-2">
        <Field label="Voltagem mínima da bateria (V)" error={errors.minBatteryVoltage}>
          <Input inputMode="decimal" value={values.minBatteryVoltage} onChange={event => patch({ minBatteryVoltage: event.target.value })} />
        </Field>
        <Field label="Voltagem máxima da bateria (V)" error={errors.maxBatteryVoltage}>
          <Input inputMode="decimal" value={values.maxBatteryVoltage} onChange={event => patch({ maxBatteryVoltage: event.target.value })} />
        </Field>
        <div className="sm:col-span-2">
          <Checkbox checked={values.invertedLockOutput} onChange={invertedLockOutput => patch({ invertedLockOutput })}>Saída de bloqueio invertida</Checkbox>
        </div>
        <Field label="Observações" className="sm:col-span-2" error={errors.notes}>
          <Textarea maxLength={500} value={values.notes} onChange={event => patch({ notes: event.target.value })} />
        </Field>
      </FormSection>
    </FormPage>
  );
}
