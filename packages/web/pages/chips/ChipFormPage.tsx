import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { SquareStack } from 'lucide-react';
import { Alert, Combobox, Field, FormPage, FormSection, Input, NotFoundState, PageContainer, Select, Skeleton, StickyFormFooter, useToast } from '../../components/ui';
import { BrazilianPhoneInput } from '../../components/ui/brazilian-phone-input';
import { inputClassName } from '../../components/ui/input';
import { storage } from '../../services/storage';
import { chipFromForm, chipToForm, emptyChipForm, PROVIDERS, STATUS_OPTIONS, validateChipForm, type ChipFormErrors, type ChipFormValues } from './utils/chipForm';
import { useChipsData } from './hooks/useChipsData';

const NONE = '__none__';

/** Cadastro e edição de chip em página dedicada (/assets/chips/new e /assets/chips/:id/edit). */
export function ChipFormPage() {
  const { id: routeId } = useParams<{ id: string }>();
  const isEditing = Boolean(routeId);
  const navigate = useNavigate();
  const { toast } = useToast();
  const data = useChipsData();
  const [values, setValues] = React.useState<ChipFormValues>(emptyChipForm());
  const [errors, setErrors] = React.useState<ChipFormErrors>({});
  const [hydrated, setHydrated] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [serverError, setServerError] = React.useState('');
  const existing = React.useMemo(() => data.rows.find(row => row.sim.id === routeId), [data.rows, routeId]);
  const [newId] = React.useState(() => crypto.randomUUID());

  /* eslint-disable react-hooks/set-state-in-effect -- hidrata o formulário uma única vez, quando os dados chegam */
  React.useEffect(() => {
    if (data.loading || hydrated) return;
    if (isEditing) { if (!existing) return; setValues(chipToForm(existing.sim)); }
    setHydrated(true);
  }, [data.loading, hydrated, isEditing, existing]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const patch = (changes: Partial<ChipFormValues>) => {
    setValues(current => ({ ...current, ...changes }));
    setErrors(current => { const touched = Object.keys(changes) as (keyof ChipFormValues)[]; if (!touched.some(key => current[key])) return current; const next = { ...current }; touched.forEach(key => delete next[key]); return next; });
  };
  const back = () => navigate('/assets');
  const supplierOptions = React.useMemo(() => [{ value: NONE, label: 'Sem broker' }, ...data.suppliers.filter(item => item.active !== false).map(item => ({ value: item.id, label: item.name }))], [data.suppliers]);
  const chooseSupplier = async (value: string) => {
    if (value === NONE) return patch({ supplierId: '' });
    if (data.suppliers.some(item => item.id === value)) return patch({ supplierId: value });
    try { patch({ supplierId: await data.createSupplier(value) }); } catch { toast.error('Não foi possível criar o broker', 'Tente novamente.'); }
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving) return;
    const validation = validateChipForm(values, data.sims, routeId);
    setErrors(validation); setServerError('');
    if (Object.keys(validation).length) return;
    setIsSaving(true);
    try {
      await storage.saveSimCard(chipFromForm(values, existing ? existing.sim : { id: newId }));
      toast.success(isEditing ? 'Chip atualizado' : 'Chip cadastrado');
      navigate('/assets');
    } catch (err: any) { setServerError(err?.message || 'Não foi possível salvar o chip.'); }
    finally { setIsSaving(false); }
  };

  if (data.loading) return <PageContainer size="full" className="space-y-4"><Skeleton className="h-16 w-full" /><Skeleton className="h-72 w-full" /></PageContainer>;
  if (isEditing && !existing) return <NotFoundState what="Chip" onBack={back} />;
  const linked = !!existing?.tracker;

  return (
    <FormPage title={isEditing ? 'Editar chip' : 'Cadastrar chip'} subtitle={isEditing ? `ICCID ${existing!.sim.iccid}` : 'Informe o ICCID, a operadora e o valor mensal.'} icon={<SquareStack size={22} aria-hidden />}
      backLabel="Voltar aos chips" onBack={back} onSubmit={onSubmit} footer={<StickyFormFooter onCancel={back} isSaving={isSaving} submitLabel={isEditing ? 'Salvar alterações' : 'Salvar chip'} />}>
      {serverError && <div className="xl:col-span-2"><Alert tone="danger" title="Não foi possível salvar" onDismiss={() => setServerError('')}>{serverError}</Alert></div>}
      <FormSection title="Linha" description="Identificação do chip e da operadora.">
        <Field label="ICCID" required error={errors.iccid} hint="De 18 a 22 dígitos.">
          <Input inputMode="numeric" maxLength={22} className="font-mono" value={values.iccid} onChange={event => patch({ iccid: event.target.value.replace(/\D/g, '') })} />
        </Field>
        <Field label="Número" error={errors.phoneNumber} hint="DDD e número.">
          <BrazilianPhoneInput className={inputClassName} value={values.phoneNumber} onValueChange={phoneNumber => patch({ phoneNumber })} />
        </Field>
        <Field label="Operadora" required error={errors.provider}>
          <Select value={values.provider || undefined} onChange={provider => patch({ provider })} options={PROVIDERS.map(item => ({ value: item.value as string, label: item.label }))} placeholder="Selecione a operadora" />
        </Field>
        <Field label="Broker">
          <Combobox allowCreate value={values.supplierId || NONE} onChange={value => void chooseSupplier(value)} options={supplierOptions} searchPlaceholder="Buscar ou criar broker" placeholder="Sem broker" />
        </Field>
      </FormSection>
      <FormSection title="Plano e situação" description={linked ? `Associado ao equipamento ${existing!.tracker!.imei}. Para desassociar, use a lista de chips.` : 'Valor mensal, franquia de dados e situação do chip.'}>
        <Field label="Valor mensal (R$)" required error={errors.monthlyCost}>
          <Input inputMode="decimal" placeholder="0,00" value={values.monthlyCost} onChange={event => patch({ monthlyCost: event.target.value })} />
        </Field>
        <Field label="MBytes" error={errors.dataMb} hint="Franquia de dados do plano.">
          <Input inputMode="numeric" value={values.dataMb} onChange={event => patch({ dataMb: event.target.value })} />
        </Field>
        <Field label="Status" hint={linked ? 'Definido pela associação com o equipamento.' : undefined}>
          <Select value={linked ? existing!.sim.status : values.status} disabled={linked} onChange={status => patch({ status: status as ChipFormValues['status'] })} options={STATUS_OPTIONS} />
        </Field>
      </FormSection>
    </FormPage>
  );
}
