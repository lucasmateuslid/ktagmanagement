import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { PackagePlus } from 'lucide-react';
import { Alert, Combobox, Field, FormPage, FormSection, Input, PageContainer, SegmentedControl, Select, Skeleton, StickyFormFooter, useToast, type ComboboxOption } from '../../components/ui';
import { PROVIDERS } from '../chips/utils/chipForm';
import { BatchDataSection } from './components/BatchPanels';
import { jsonInit, trackersApi } from './hooks/trackersApi';
import { useTrackerFormData } from './hooks/useTrackerFormData';
import { mergeBatchOutcomes, remainingBatchText, type BatchOutcome } from './utils/batchCommon';
import { BATCH_LIMIT, parseImeiList, parseTrackerBatch, toBatchItems, TRACKER_BATCH_HINT, type TrackerBatchFormat } from './utils/trackerBatch';
import { parseDecimal, DEFAULT_STOCK } from './utils/trackerForm';

type Tab = 'create' | 'edit';
type ChipMode = 'none' | 'create' | 'link';
type EquipmentValues = { modelId: string; supplierId: string; purchaseDate: string; warrantyMonths: string; stockId: string; batch: string; brand: string };
type ChipValues = { provider: string; supplierId: string; monthlyCost: string; dataMb: string };
const NONE = '__none__';
const FORMAT: Record<ChipMode, TrackerBatchFormat> = { none: 'imei', link: 'imei_iccid', create: 'imei_iccid_phone' };

/** Cadastro e edição de equipamentos em lote (/trackers/batch). */
export function TrackerBatchPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const data = useTrackerFormData();
  const [tab, setTab] = React.useState<Tab>('create');
  const [chipMode, setChipMode] = React.useState<ChipMode>('none');
  const [equipment, setEquipment] = React.useState<EquipmentValues>({ modelId: '', supplierId: '', purchaseDate: '', warrantyMonths: '12', stockId: DEFAULT_STOCK, batch: '', brand: '' });
  const [chip, setChip] = React.useState<ChipValues>({ provider: '', supplierId: '', monthlyCost: '', dataMb: '' });
  const [text, setText] = React.useState('');
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [outcomes, setOutcomes] = React.useState<BatchOutcome[] | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [serverError, setServerError] = React.useState('');
  const editing = tab === 'edit';

  const existingImeis = React.useMemo(() => new Set(data.trackers.map(item => item.imei)), [data.trackers]);
  const simByIccid = React.useMemo(() => new Map(data.sims.map(sim => [sim.iccid, sim])), [data.sims]);
  const format = FORMAT[chipMode];

  const rows = React.useMemo(() => {
    if (editing) return parseImeiList(text, existingImeis);
    const parsed = parseTrackerBatch(text, format, { imeis: existingImeis, iccids: chipMode === 'create' ? new Set(data.sims.map(sim => sim.iccid)) : undefined });
    if (chipMode !== 'link') return parsed;
    return parsed.map(row => {
      if (!row.valid || !row.iccid) return row;
      const sim = simByIccid.get(row.iccid);
      if (!sim) return { ...row, valid: false, error: 'Chip não cadastrado.' };
      if (sim.trackerId) return { ...row, valid: false, error: 'Chip já associado a outro equipamento.' };
      return row;
    });
  }, [text, editing, format, chipMode, existingImeis, simByIccid, data.sims]);

  const setEq = (changes: Partial<EquipmentValues>) => { setEquipment(current => ({ ...current, ...changes })); setErrors({}); };
  const setChipValues = (changes: Partial<ChipValues>) => { setChip(current => ({ ...current, ...changes })); setErrors({}); };

  const modelOptions = React.useMemo<ComboboxOption[]>(() => [...(editing ? [{ value: NONE, label: 'Não alterar' }] : []), ...data.models.map(model => ({ value: model.id, label: `${model.manufacturer} ${model.name}`, description: model.protocol }))], [data.models, editing]);
  const supplierOptions = React.useMemo<ComboboxOption[]>(() => [{ value: NONE, label: editing ? 'Não alterar' : 'Sem fornecedor' }, ...data.suppliers.filter(item => item.active !== false).map(item => ({ value: item.id, label: item.name }))], [data.suppliers, editing]);
  const brandOptions = React.useMemo<ComboboxOption[]>(() => [...new Set([...data.models.map(model => model.manufacturer), ...data.trackers.map(item => item.brand || '')].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')).map(brand => ({ value: brand, label: brand })), [data.models, data.trackers]);
  const stockOptions = React.useMemo<ComboboxOption[]>(() => [...new Set([DEFAULT_STOCK, ...data.trackers.map(item => item.stockId || '')].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')).map(stock => ({ value: stock, label: stock })), [data.trackers]);
  const providerOptions = PROVIDERS.map(item => ({ value: item.value as string, label: item.label }));

  const pickSupplier = async (value: string, apply: (id: string) => void) => {
    if (value === NONE) return apply('');
    if (data.suppliers.some(item => item.id === value)) return apply(value);
    try { apply(await data.createSupplier(value)); } catch { toast.error('Não foi possível criar o fornecedor', 'Tente novamente.'); }
  };

  const back = () => navigate('/trackers');
  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving) return;
    const next: Record<string, string> = {};
    if (!editing) {
      if (!equipment.modelId) next.modelId = 'Selecione o modelo.';
      if (!equipment.stockId.trim()) next.stockId = 'Informe o estoque.';
      if (chipMode === 'create') {
        if (!chip.provider) next.provider = 'Selecione a operadora.';
        const cost = parseDecimal(chip.monthlyCost);
        if (cost === undefined || Number.isNaN(cost)) next.monthlyCost = 'Informe o valor mensal do chip.';
        if (chip.dataMb.trim() && !/^\d+$/.test(chip.dataMb.trim())) next.dataMb = 'Informe a franquia em MBytes inteiros.';
      }
    } else if (!(equipment.modelId || equipment.supplierId || equipment.purchaseDate || equipment.warrantyMonths.trim() || equipment.stockId.trim() || equipment.batch.trim() || equipment.brand.trim())) {
      next.fields = 'Preencha ao menos um campo para alterar.';
    }
    if (equipment.warrantyMonths.trim() && !/^\d+$/.test(equipment.warrantyMonths.trim())) next.warrantyMonths = 'Informe a garantia em meses inteiros.';
    if (!text.trim()) next.text = 'Cole ao menos uma linha.';
    else if (!rows.some(row => row.valid)) next.text = 'Nenhuma linha válida. Corrija os erros indicados na pré-visualização.';
    else if (rows.length > BATCH_LIMIT) next.text = `Máximo de ${BATCH_LIMIT} linhas por envio.`;
    setErrors(next); setServerError('');
    if (Object.keys(next).length) return;

    setIsSaving(true);
    try {
      let serverErrors: Array<{ row: number; error: string }>; let okCount: number;
      if (editing) {
        const result = await trackersApi<{ updated: number; errors: Array<{ row: number; error: string }> }>('/api/trackers/batch-update', jsonInit('POST', { imeis: rows.filter(row => row.valid).map(row => row.imei), changes: { ...equipment, modelId: equipment.modelId === NONE ? '' : equipment.modelId } }));
        serverErrors = result.errors; okCount = result.updated;
      } else {
        const result = await trackersApi<{ created: number; errors: Array<{ row: number; error: string }> }>('/api/trackers/batch', jsonInit('POST', {
          defaults: { ...equipment, warrantyMonths: equipment.warrantyMonths.trim() },
          items: toBatchItems(rows, format),
          ...(chipMode === 'none' ? {} : { chip: { mode: chipMode, ...(chipMode === 'create' ? { provider: chip.provider, supplierId: chip.supplierId, monthlyCost: parseDecimal(chip.monthlyCost) ?? 0, dataMb: chip.dataMb.trim() } : {}) } }),
        }));
        serverErrors = result.errors; okCount = result.created;
      }
      const merged = mergeBatchOutcomes(rows, serverErrors, editing ? 'Atualizado' : 'Cadastrado');
      setOutcomes(merged); setText(remainingBatchText(merged));
      void data.reload();
      if (merged.every(item => item.ok)) { toast.success(editing ? `${okCount} equipamento(s) atualizado(s)` : `${okCount} equipamento(s) cadastrado(s)`); back(); }
      else toast.warning(`${okCount} concluído(s), ${merged.filter(item => !item.ok).length} com falha`, 'As linhas com falha continuam no campo Dados.');
    } catch (err: any) { setServerError(err?.message || 'Não foi possível enviar o lote.'); }
    finally { setIsSaving(false); }
  };

  if (data.loading) return <PageContainer size="full" className="space-y-4"><Skeleton className="h-16 w-full" /><Skeleton className="h-72 w-full" /></PageContainer>;
  const hint = editing ? { expected: 'IMEI', example: TRACKER_BATCH_HINT.imei.example } : TRACKER_BATCH_HINT[format];

  return (
    <FormPage columns={false} title="Cadastro em lote de equipamentos" subtitle="Cadastre ou edite vários equipamentos de uma vez a partir de uma planilha." icon={<PackagePlus size={22} aria-hidden />}
      backLabel="Voltar aos equipamentos" onBack={back} onSubmit={onSubmit}
      footer={<StickyFormFooter onCancel={back} cancelLabel="Voltar" isSaving={isSaving} submitLabel="Salvar" />}>
      {(serverError || data.error) && <Alert tone="danger" title="Não foi possível concluir" onDismiss={() => { setServerError(''); data.setError(''); }}>{serverError || data.error}</Alert>}
      <SegmentedControl<Tab> aria-label="Operação do lote" value={tab} onChange={value => { setTab(value); setOutcomes(null); setErrors({}); setText(''); setEquipment(current => ({ ...current, modelId: '', stockId: value === 'create' ? DEFAULT_STOCK : '', warrantyMonths: value === 'create' ? '12' : '' })); }}
        options={[{ value: 'create', label: 'Cadastrar' }, { value: 'edit', label: 'Editar' }]} className="w-fit" />

      {!editing && (
        <FormSection title="Chip" description="Escolha como tratar o chip de cada linha.">
          <div className="sm:col-span-2">
            <SegmentedControl<ChipMode> aria-label="Chip no lote" value={chipMode} onChange={value => { setChipMode(value); setOutcomes(null); }}
              options={[{ value: 'none', label: 'Sem chip' }, { value: 'create', label: 'Cadastrar chip junto' }, { value: 'link', label: 'Usar chip existente' }]} />
            <p className="mt-2 text-caption text-fg-2">{chipMode === 'none' ? 'Somente os equipamentos serão cadastrados.' : chipMode === 'create' ? 'Cada linha cadastra o equipamento e um chip novo, já associados.' : 'Cada linha associa ao equipamento um chip já cadastrado, pelo ICCID.'}</p>
          </div>
        </FormSection>
      )}

      <FormSection title="Campos do equipamento" description={editing ? 'Só os campos preenchidos serão alterados nos equipamentos listados.' : 'Valem para todas as linhas do lote.'}>
        {errors.fields && <p role="alert" className="text-sm text-danger sm:col-span-2">{errors.fields}</p>}
        <Field label="Modelo" required={!editing} error={errors.modelId}>
          <Combobox value={equipment.modelId || (editing ? NONE : '')} onChange={value => setEq({ modelId: value === NONE ? '' : value })} options={modelOptions} searchPlaceholder="Buscar modelo" placeholder="Selecione o modelo" />
        </Field>
        <Field label="Fornecedor">
          <Combobox allowCreate value={equipment.supplierId || NONE} onChange={value => void pickSupplier(value, id => setEq({ supplierId: id }))} options={supplierOptions} searchPlaceholder="Buscar ou criar fornecedor" placeholder="Sem fornecedor" />
        </Field>
        <Field label="Data da compra"><Input type="date" value={equipment.purchaseDate} onChange={event => setEq({ purchaseDate: event.target.value })} /></Field>
        <Field label="Garantia (meses)" error={errors.warrantyMonths}><Input inputMode="numeric" value={equipment.warrantyMonths} onChange={event => setEq({ warrantyMonths: event.target.value })} /></Field>
        <Field label="Estoque" required={!editing} error={errors.stockId}>
          <Combobox allowCreate value={equipment.stockId} onChange={stockId => setEq({ stockId })} options={stockOptions} searchPlaceholder="Buscar ou criar estoque" placeholder={editing ? 'Não alterar' : 'Selecione ou crie'} />
        </Field>
        <Field label="Lote"><Input value={equipment.batch} maxLength={80} onChange={event => setEq({ batch: event.target.value })} /></Field>
        <Field label="Marca" hint="Escolha uma marca ou digite para criar.">
          <Combobox allowCreate value={equipment.brand} onChange={brand => setEq({ brand })} options={brandOptions} searchPlaceholder="Buscar ou criar marca" placeholder={editing ? 'Não alterar' : 'Selecione ou crie'} />
        </Field>
      </FormSection>

      {!editing && chipMode === 'create' && (
        <FormSection title="Campos do chip" description="Valem para todos os chips criados neste lote.">
          <Field label="Operadora" required error={errors.provider}><Select value={chip.provider || undefined} onChange={provider => setChipValues({ provider })} options={providerOptions} placeholder="Selecione a operadora" /></Field>
          <Field label="Broker">
            <Combobox allowCreate value={chip.supplierId || NONE} onChange={value => void pickSupplier(value, id => setChipValues({ supplierId: id }))} options={supplierOptions} searchPlaceholder="Buscar ou criar broker" placeholder="Sem broker" />
          </Field>
          <Field label="Valor mensal (R$)" required error={errors.monthlyCost}><Input inputMode="decimal" placeholder="0,00" value={chip.monthlyCost} onChange={event => setChipValues({ monthlyCost: event.target.value })} /></Field>
          <Field label="MBytes" error={errors.dataMb}><Input inputMode="numeric" value={chip.dataMb} onChange={event => setChipValues({ dataMb: event.target.value })} /></Field>
        </FormSection>
      )}

      <BatchDataSection expected={hint.expected} example={hint.example} text={text} onText={value => { setText(value); setErrors(current => ({ ...current, text: '' })); }} rows={rows} outcomes={outcomes} disabled={isSaving}
        note={editing ? 'um IMEI por linha; as demais colunas são ignoradas' : chipMode === 'create' ? 'cadastra equipamento e chip juntos' : chipMode === 'link' ? 'associa o chip já cadastrado ao equipamento' : undefined} />
      {errors.text && <p role="alert" className="text-sm text-danger">{errors.text}</p>}
    </FormPage>
  );
}
