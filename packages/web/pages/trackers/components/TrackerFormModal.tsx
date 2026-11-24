import React from 'react';
import { PackagePlus } from 'lucide-react';
import type { ManagedTracker, TrackerModel } from '@ktag/shared';
import type { EquipmentSupplier } from '../../../types';
import { Modal } from '../../../components/ui/modal';

export type AvailableSim = { id: string; iccid: string; phoneNumber?: string; provider?: string };
export type TrackerForm = {
  invertedLockOutput: boolean; modelId: string; imei: string; simCardId: string; password: string;
  minBatteryVoltage: string; maxBatteryVoltage: string; purchaseDate: string; purchaseValue: string;
  supplierId: string; warrantyMonths: string; stockId: string; batch: string; serialNumber: string; notes: string;
};
export const emptyForm = (modelId = ''): TrackerForm => ({ invertedLockOutput: false, modelId, imei: '', simCardId: '', password: '', minBatteryVoltage: '', maxBatteryVoltage: '', purchaseDate: '', purchaseValue: '', supplierId: '', warrantyMonths: '12', stockId: 'ESTOQUE PADRÃO', batch: '', serialNumber: '', notes: '' });
export const fieldClass = 'w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none transition focus:border-primary-500 focus:ring-2 focus:ring-primary-500/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white';

export function TrackerFormModal(props: { open:boolean; onOpenChange:(v:boolean)=>void; title:string; form:TrackerForm; setForm:React.Dispatch<React.SetStateAction<TrackerForm>>; models:TrackerModel[]; simCards:AvailableSim[]; suppliers:EquipmentSupplier[]; saving:boolean; onSave:()=>void; editing?: boolean }) {
  return <Modal open={props.open} onOpenChange={props.onOpenChange} title={props.title} size="xl" className="!bg-white dark:!bg-zinc-950"><div className="space-y-5"><TrackerFields {...props}/><div className="-mx-6 -mb-6 flex flex-col-reverse gap-2 border-t border-zinc-200 bg-zinc-50 px-6 py-4 dark:border-zinc-800 dark:bg-zinc-950/60 sm:flex-row sm:justify-end"><button type="button" onClick={()=>props.onOpenChange(false)} className="rounded-xl px-5 py-3 text-[10px] font-black uppercase tracking-widest text-zinc-500 transition hover:bg-zinc-200 dark:hover:bg-zinc-800">Cancelar</button><button type="button" disabled={props.saving || props.form.imei.length!==15 || !props.form.modelId || !props.form.stockId} onClick={()=>void props.onSave()} className="rounded-xl bg-zinc-900 px-6 py-3 text-[10px] font-black uppercase tracking-widest text-white transition hover:bg-zinc-800 disabled:opacity-40 dark:bg-white dark:text-black dark:hover:bg-zinc-200">{props.saving?'Salvando...':'Salvar equipamento'}</button></div></div></Modal>;
}

function TrackerFields({ form, setForm, models, simCards, suppliers, batchMode=false, editing=false }: { form:TrackerForm; setForm:React.Dispatch<React.SetStateAction<TrackerForm>>; models:TrackerModel[]; simCards:AvailableSim[]; suppliers:EquipmentSupplier[]; batchMode?:boolean; editing?: boolean; [key:string]:any }) {
  const set = (key:keyof TrackerForm, value:any) => setForm(previous=>({...previous,[key]:value}));
  return <div className="grid gap-4 md:grid-cols-2">
    <label className="flex items-center gap-3 rounded-xl border border-line p-3 text-sm font-bold"><input type="checkbox" checked={form.invertedLockOutput} onChange={e=>set('invertedLockOutput',e.target.checked)} className="h-4 w-4 accent-primary-500"/> Saída de bloqueio invertida</label>
    <L label="Modelo *"><select className={fieldClass} value={form.modelId} onChange={e=>set('modelId',e.target.value)}><option value="">Selecione</option>{models.map(m=><option key={m.id} value={m.id}>{m.manufacturer} — {m.name} ({m.protocol})</option>)}</select></L>
    {!batchMode && <L label="IMEI *"><input className={`${fieldClass} disabled:cursor-not-allowed disabled:opacity-60`} disabled={editing} inputMode="numeric" maxLength={15} value={form.imei} onChange={e=>set('imei',e.target.value.replace(/\D/g,''))}/></L>}
    {!batchMode && <L label="Chip"><select className={fieldClass} value={form.simCardId} onChange={e=>set('simCardId',e.target.value)}><option value="">Sem chip</option>{form.simCardId && !simCards.some(s => s.id === form.simCardId) && <option value={form.simCardId}>Chip atual — {form.simCardId}</option>}{simCards.map(s=><option key={s.id} value={s.id}>{s.phoneNumber || 'Sem número'} — {s.iccid} ({s.provider || 'operadora'})</option>)}</select></L>}
    <L label="Senha"><input className={fieldClass} type="password" maxLength={80} value={form.password} onChange={e=>set('password',e.target.value)}/></L>
    <L label="Número de série"><input className={fieldClass} maxLength={80} value={form.serialNumber} onChange={e=>set('serialNumber',e.target.value)}/></L>
    <L label="Voltagem mínima da bateria"><input className={fieldClass} type="number" step="0.01" min="0" value={form.minBatteryVoltage} onChange={e=>set('minBatteryVoltage',e.target.value)}/></L>
    <L label="Voltagem máxima da bateria"><input className={fieldClass} type="number" step="0.01" min="0" value={form.maxBatteryVoltage} onChange={e=>set('maxBatteryVoltage',e.target.value)}/></L>
    <L label="Data da compra"><input className={fieldClass} type="date" value={form.purchaseDate} onChange={e=>set('purchaseDate',e.target.value)}/></L>
    <L label="Valor"><input className={fieldClass} type="number" step="0.01" min="0" value={form.purchaseValue} onChange={e=>set('purchaseValue',e.target.value)}/></L>
    <L label="Fornecedor"><select className={fieldClass} value={form.supplierId} onChange={e=>set('supplierId',e.target.value)}><option value="">Sem fornecedor</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></L>
    <L label="Garantia (meses)"><input className={fieldClass} type="number" min="0" value={form.warrantyMonths} onChange={e=>set('warrantyMonths',e.target.value)}/></L>
    <L label="Estoque *"><input className={fieldClass} maxLength={80} value={form.stockId} onChange={e=>set('stockId',e.target.value)}/></L>
    <L label="Lote"><input className={fieldClass} maxLength={80} value={form.batch} onChange={e=>set('batch',e.target.value)}/></L>
    <label className="md:col-span-2"><span className="mb-1.5 block text-xs font-black uppercase text-fg-2">Obs</span><textarea maxLength={500} className={`${fieldClass} min-h-24`} value={form.notes} onChange={e=>set('notes',e.target.value)}/></label>
  </div>;
}
const L=({label,children}:{label:string;children:React.ReactNode})=><label><span className="mb-1.5 block text-xs font-black uppercase text-fg-2">{label}</span>{children}</label>;

export function TrackerBatchModal(props: { open: boolean; onOpenChange: (open: boolean) => void; form: TrackerForm; setForm: React.Dispatch<React.SetStateAction<TrackerForm>>; models: TrackerModel[]; suppliers: EquipmentSupplier[]; saving: boolean; batchImeis: string; setBatchImeis: (value: string) => void; batchResult: string; onSave: () => void }) {
  const { open, onOpenChange, form, setForm, models, suppliers, saving, batchImeis, setBatchImeis, batchResult, onSave } = props;
  const setBatchOpen = onOpenChange;
  const saveBatch = onSave;
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Cadastro em lote de rastreadores" size="xl" className="!bg-white dark:!bg-zinc-950">
      <div className="space-y-5"><div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-700 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-300">Um IMEI por linha. Modelo, estoque, fornecedor, garantia, lote e demais parâmetros abaixo serão aplicados ao lote. Chips não são vinculados automaticamente.</div><textarea className={`${fieldClass} min-h-36 font-mono`} placeholder={'860000000000001\n860000000000002'} value={batchImeis} onChange={e=>setBatchImeis(e.target.value)}/><TrackerFields form={form} setForm={setForm} models={models} simCards={[]} suppliers={suppliers} batchMode/>{batchResult && <div className="rounded-xl bg-zinc-100 p-3 text-sm dark:bg-zinc-800">{batchResult}</div>}<div className="-mx-6 -mb-6 flex flex-col-reverse gap-2 border-t border-zinc-200 bg-zinc-50 px-6 py-4 dark:border-zinc-800 dark:bg-zinc-950/60 sm:flex-row sm:justify-end"><button type="button" onClick={()=>setBatchOpen(false)} className="rounded-xl px-5 py-3 text-[10px] font-black uppercase tracking-widest text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800">Cancelar</button><button type="button" disabled={saving || !form.modelId || !form.stockId} onClick={()=>void saveBatch()} className="flex items-center justify-center gap-2 rounded-xl bg-zinc-900 px-6 py-3 text-[10px] font-black uppercase tracking-widest text-white disabled:opacity-40 dark:bg-white dark:text-black"><PackagePlus size={15}/>{saving?'Importando...':'Cadastrar lote'}</button></div></div>
    </Modal>
  );
}
