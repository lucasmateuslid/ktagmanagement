import { isValidIccid, isValidPhone, normalizeIccid, normalizePhone } from '@ktag/shared';
import type { InventoryLifecycleStatus, SimCard } from '../../../types';
import { parseDecimal } from '../../trackers/utils/trackerForm';

export type ChipFormValues = { iccid: string; phoneNumber: string; provider: string; supplierId: string; monthlyCost: string; dataMb: string; status: InventoryLifecycleStatus };
export type ChipFormErrors = Partial<Record<keyof ChipFormValues, string>>;

export const PROVIDERS: Array<{ value: SimCard['provider']; label: string }> = [
  { value: 'smartsim', label: 'SmartSim' }, { value: 'allcom', label: 'Allcom' }, { value: 'algar', label: 'Algar' },
  { value: 'arqia', label: 'Arqia' }, { value: 'arya', label: 'Arya' }, { value: 'smartgps', label: 'SmartGPS' }, { value: 'other', label: 'Outra operadora' },
];
export const STATUS_LABEL: Record<InventoryLifecycleStatus, string> = {
  in_stock: 'Em estoque', reserved: 'Reservado', installed: 'Instalado', maintenance: 'Manutenção', returned: 'Devolvido', retired: 'Baixado',
};
export const STATUS_OPTIONS = (Object.keys(STATUS_LABEL) as InventoryLifecycleStatus[]).map(value => ({ value, label: STATUS_LABEL[value] }));
/** Cadastros antigos podem trazer `in_use`; tratamos como instalado. */
export const normalizeChipStatus = (status: string): InventoryLifecycleStatus => (status === 'in_use' ? 'installed' : (status in STATUS_LABEL ? status : 'in_stock') as InventoryLifecycleStatus);
export const statusLabel = (status: string) => STATUS_LABEL[normalizeChipStatus(status)];
export const providerLabel = (provider?: string) => PROVIDERS.find(item => item.value === provider)?.label ?? (provider || '');

export const emptyChipForm = (): ChipFormValues => ({ iccid: '', phoneNumber: '', provider: '', supplierId: '', monthlyCost: '', dataMb: '', status: 'in_stock' });
export const chipToForm = (sim: SimCard): ChipFormValues => ({
  iccid: sim.iccid, phoneNumber: sim.phoneNumber || '', provider: sim.provider, supplierId: sim.supplierId || '',
  monthlyCost: sim.monthlyCost != null ? String(sim.monthlyCost).replace('.', ',') : '', dataMb: sim.dataMb != null ? String(sim.dataMb) : '', status: normalizeChipStatus(sim.status),
});

/** Valida o chip; `others` = demais chips (para impedir ICCID duplicado). */
export function validateChipForm(values: ChipFormValues, others: Array<Pick<SimCard, 'id' | 'iccid'>>, currentId?: string): ChipFormErrors {
  const errors: ChipFormErrors = {};
  const iccid = normalizeIccid(values.iccid);
  if (!iccid) errors.iccid = 'Informe o ICCID.';
  else if (!isValidIccid(iccid)) errors.iccid = 'O ICCID deve ter de 18 a 22 dígitos.';
  else if (others.some(other => other.id !== currentId && normalizeIccid(other.iccid) === iccid)) errors.iccid = 'Já existe um chip com este ICCID.';
  if (values.phoneNumber.trim() && !isValidPhone(values.phoneNumber)) errors.phoneNumber = 'Informe o DDD e 10 ou 11 dígitos.';
  if (!values.provider) errors.provider = 'Selecione a operadora.';
  const cost = parseDecimal(values.monthlyCost);
  if (cost === undefined) errors.monthlyCost = 'Informe o valor mensal.';
  else if (Number.isNaN(cost)) errors.monthlyCost = 'Informe um valor numérico, por exemplo 14,90.';
  if (values.dataMb.trim() && !/^\d+$/.test(values.dataMb.trim())) errors.dataMb = 'Informe a franquia em MBytes inteiros.';
  return errors;
}

/** Monta o SimCard a salvar, preservando os vínculos (trackerId etc.) do registro existente. */
export function chipFromForm(values: ChipFormValues, base: Partial<SimCard> & { id: string }, now = Date.now()): SimCard {
  return {
    stockEnteredAt: now, createdAt: now, ...base,
    id: base.id, iccid: normalizeIccid(values.iccid), phoneNumber: values.phoneNumber.trim() ? normalizePhone(values.phoneNumber) : undefined,
    provider: values.provider as SimCard['provider'], supplierId: values.supplierId || undefined,
    monthlyCost: parseDecimal(values.monthlyCost) ?? 0, dataMb: values.dataMb.trim() ? Number(values.dataMb) : undefined,
    status: base.trackerId ? normalizeChipStatus(base.status ?? 'reserved') : values.status, updatedAt: now,
  } as SimCard;
}
