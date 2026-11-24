import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { PackagePlus } from 'lucide-react';
import { Alert, Combobox, Field, FormPage, FormSection, Input, PageContainer, SegmentedControl, Select, Skeleton, StickyFormFooter, useToast } from '../../components/ui';
import { storage } from '../../services/storage';
import type { SimCard } from '../../types';
import { BatchDataSection } from '../trackers/components/BatchPanels';
import { mergeBatchOutcomes, remainingBatchText, type BatchOutcome } from '../trackers/utils/batchCommon';
import { CHIP_BATCH_HINT, parseChipBatch, parseChipIccidList } from '../trackers/utils/chipBatch';
import { BATCH_LIMIT } from '../trackers/utils/trackerBatch';
import { parseDecimal } from '../trackers/utils/trackerForm';
import { useChipsData } from './hooks/useChipsData';
import { PROVIDERS } from './utils/chipForm';

type Tab = 'create' | 'edit';
const NONE = '__none__';

/** Cadastro e edição de chips em lote (/assets/chips/batch). */
export function ChipBatchPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const data = useChipsData();
  const [tab, setTab] = React.useState<Tab>('create');
  const [values, setValues] = React.useState({ provider: '', supplierId: '', monthlyCost: '', dataMb: '' });
  const [text, setText] = React.useState('');
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [outcomes, setOutcomes] = React.useState<BatchOutcome[] | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [serverError, setServerError] = React.useState('');
  const editing = tab === 'edit';

  const byIccid = React.useMemo(() => new Map(data.sims.map(sim => [sim.iccid, sim])), [data.sims]);
  const rows = React.useMemo(() => (editing ? parseChipIccidList(text, new Set(byIccid.keys())) : parseChipBatch(text, new Set(byIccid.keys()))), [text, editing, byIccid]);
  const set = (changes: Partial<typeof values>) => { setValues(current => ({ ...current, ...changes })); setErrors({}); };
  const supplierOptions = React.useMemo(() => [{ value: NONE, label: editing ? 'Não alterar' : 'Sem broker' }, ...data.suppliers.filter(item => item.active !== false).map(item => ({ value: item.id, label: item.name }))], [data.suppliers, editing]);
  const back = () => navigate('/assets');
  const chooseSupplier = async (value: string) => {
    if (value === NONE) return set({ supplierId: '' });
    if (data.suppliers.some(item => item.id === value)) return set({ supplierId: value });
    try { set({ supplierId: await data.createSupplier(value) }); } catch { toast.error('Não foi possível criar o broker', 'Tente novamente.'); }
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving) return;
    const next: Record<string, string> = {};
    const cost = parseDecimal(values.monthlyCost);
    if (Number.isNaN(cost)) next.monthlyCost = 'Informe um valor numérico, por exemplo 14,90.';
    if (values.dataMb.trim() && !/^\d+$/.test(values.dataMb.trim())) next.dataMb = 'Informe a franquia em MBytes inteiros.';
    if (!editing) {
      if (!values.provider) next.provider = 'Selecione a operadora.';
      if (cost === undefined) next.monthlyCost = 'Informe o valor mensal.';
    } else if (!values.provider && !values.supplierId && cost === undefined && !values.dataMb.trim()) next.fields = 'Preencha ao menos um campo para alterar.';
    if (!text.trim()) next.text = 'Cole ao menos uma linha.';
    else if (!rows.some(row => row.valid)) next.text = 'Nenhuma linha válida. Corrija os erros indicados na pré-visualização.';
    else if (rows.length > BATCH_LIMIT) next.text = `Máximo de ${BATCH_LIMIT} linhas por envio.`;
    setErrors(next); setServerError('');
    if (Object.keys(next).length) return;

    setIsSaving(true);
    const now = Date.now(); const failures: Array<{ row: number; error: string }> = [];
    try {
      const valid = rows.filter(row => row.valid);
      if (!editing) {
        const items: SimCard[] = valid.map(row => ({
          id: crypto.randomUUID(), iccid: row.iccid, phoneNumber: row.phoneNumber, provider: values.provider as SimCard['provider'], supplierId: values.supplierId || undefined,
          monthlyCost: cost ?? 0, dataMb: values.dataMb.trim() ? Number(values.dataMb) : undefined, status: 'in_stock', stockEnteredAt: now, createdAt: now, updatedAt: now,
        }));
        await storage.saveAssetBatch('sim_cards', items);
      } else {
        for (let index = 0; index < valid.length; index += 1) {
          const sim = byIccid.get(valid[index].iccid);
          try {
            if (!sim) throw new Error('ICCID não cadastrado.');
            await storage.saveSimCard({ ...sim, ...(values.provider ? { provider: values.provider as SimCard['provider'] } : {}), ...(values.supplierId ? { supplierId: values.supplierId } : {}), ...(cost !== undefined ? { monthlyCost: cost } : {}), ...(values.dataMb.trim() ? { dataMb: Number(values.dataMb) } : {}), updatedAt: now });
          } catch (err: any) { failures.push({ row: index + 1, error: err?.message || 'Falha ao salvar.' }); }
        }
      }
      const merged = mergeBatchOutcomes(rows, failures, editing ? 'Atualizado' : 'Cadastrado');
      setOutcomes(merged); setText(remainingBatchText(merged)); void data.reload();
      const done = merged.filter(item => item.ok).length;
      if (merged.every(item => item.ok)) { toast.success(editing ? `${done} chip(s) atualizado(s)` : `${done} chip(s) cadastrado(s)`); back(); }
      else toast.warning(`${done} concluído(s), ${merged.length - done} com falha`, 'As linhas com falha continuam no campo Dados.');
    } catch (err: any) { setServerError(err?.message || 'Não foi possível enviar o lote.'); }
    finally { setIsSaving(false); }
  };

  if (data.loading) return <PageContainer size="full" className="space-y-4"><Skeleton className="h-16 w-full" /><Skeleton className="h-72 w-full" /></PageContainer>;
  return (
    <FormPage columns={false} title="Cadastro em lote de chips" subtitle="Cadastre ou edite vários chips de uma vez a partir de uma planilha." icon={<PackagePlus size={22} aria-hidden />}
      backLabel="Voltar aos chips" onBack={back} onSubmit={onSubmit} footer={<StickyFormFooter onCancel={back} cancelLabel="Voltar" isSaving={isSaving} submitLabel="Salvar" />}>
      {(serverError || data.error) && <Alert tone="danger" title="Não foi possível concluir" onDismiss={() => { setServerError(''); data.setError(''); }}>{serverError || data.error}</Alert>}
      <SegmentedControl<Tab> aria-label="Operação do lote" value={tab} onChange={value => { setTab(value); setOutcomes(null); setErrors({}); setText(''); }} options={[{ value: 'create', label: 'Cadastrar' }, { value: 'edit', label: 'Editar' }]} className="w-fit" />
      <FormSection title="Campos do chip" description={editing ? 'Só os campos preenchidos serão alterados nos chips listados.' : 'Valem para todos os chips do lote.'}>
        {errors.fields && <p role="alert" className="text-sm text-danger sm:col-span-2">{errors.fields}</p>}
        <Field label="Operadora" required={!editing} error={errors.provider}>
          <Select value={values.provider || undefined} onChange={provider => set({ provider })} options={PROVIDERS.map(item => ({ value: item.value as string, label: item.label }))} placeholder={editing ? 'Não alterar' : 'Selecione a operadora'} />
        </Field>
        <Field label="Broker"><Combobox allowCreate value={values.supplierId || NONE} onChange={value => void chooseSupplier(value)} options={supplierOptions} searchPlaceholder="Buscar ou criar broker" placeholder="Sem broker" /></Field>
        <Field label="Valor mensal (R$)" required={!editing} error={errors.monthlyCost}><Input inputMode="decimal" placeholder="0,00" value={values.monthlyCost} onChange={event => set({ monthlyCost: event.target.value })} /></Field>
        <Field label="MBytes" error={errors.dataMb}><Input inputMode="numeric" value={values.dataMb} onChange={event => set({ dataMb: event.target.value })} /></Field>
      </FormSection>
      <BatchDataSection expected={editing ? 'ICCID' : CHIP_BATCH_HINT.expected} example={editing ? CHIP_BATCH_HINT.example.split('\n').map(line => line.split(' ')[0]).join('\n') : CHIP_BATCH_HINT.example}
        note={editing ? 'um ICCID por linha; as demais colunas são ignoradas' : 'cadastra um chip por linha; o número é opcional'} text={text} onText={value => { setText(value); setErrors(current => ({ ...current, text: '' })); }} rows={rows} outcomes={outcomes} disabled={isSaving} />
      {errors.text && <p role="alert" className="text-sm text-danger">{errors.text}</p>}
    </FormPage>
  );
}
