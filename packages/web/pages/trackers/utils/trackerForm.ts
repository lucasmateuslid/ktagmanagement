import { normalizeEquipmentIdentifier, type ManagedTracker } from '@ktag/shared';

export type TrackerFormValues = {
  modelId: string; imei: string; simCardId: string; password: string; brand: string;
  supplierId: string; purchaseDate: string; purchaseValue: string; warrantyMonths: string;
  stockId: string; batch: string; serialNumber: string; minBatteryVoltage: string; maxBatteryVoltage: string;
  notes: string; invertedLockOutput: boolean;
};
export type TrackerFormErrors = Partial<Record<keyof TrackerFormValues, string>>;

export const DEFAULT_STOCK = 'Estoque padrão';
export const emptyTrackerForm = (modelId = ''): TrackerFormValues => ({
  modelId, imei: '', simCardId: '', password: '', brand: '', supplierId: '', purchaseDate: '', purchaseValue: '', warrantyMonths: '12',
  stockId: DEFAULT_STOCK, batch: '', serialNumber: '', minBatteryVoltage: '', maxBatteryVoltage: '', notes: '', invertedLockOutput: false,
});

/** A senha nunca vem do servidor: na edição o campo começa vazio (vazio = manter). */
export const trackerToForm = (tracker: ManagedTracker): TrackerFormValues => ({
  modelId: tracker.modelId, imei: tracker.imei, simCardId: tracker.simCardId || '', password: '', brand: tracker.brand || '',
  supplierId: tracker.supplierId || '', purchaseDate: tracker.purchaseDate || '', purchaseValue: tracker.purchaseValue?.toString() ?? '',
  warrantyMonths: tracker.warrantyMonths?.toString() ?? '', stockId: tracker.stockId || '', batch: tracker.batch || '', serialNumber: tracker.serialNumber || '',
  minBatteryVoltage: tracker.minBatteryVoltage?.toString() ?? '', maxBatteryVoltage: tracker.maxBatteryVoltage?.toString() ?? '',
  notes: tracker.notes || '', invertedLockOutput: tracker.invertedLockOutput === true,
});

/** "12,5" e "12.5" valem; vazio = undefined; texto inválido = NaN. */
export function parseDecimal(value: string): number | undefined {
  const text = value.trim().replace(',', '.');
  if (!text) return undefined;
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : Number.NaN;
}

/** Valida o formulário de equipamento; mapa campo -> mensagem (vazio = válido). */
export function validateTrackerForm(values: TrackerFormValues, options: { editing: boolean }): TrackerFormErrors {
  const errors: TrackerFormErrors = {};
  if (!values.modelId) errors.modelId = 'Selecione o modelo.';
  if (!options.editing) {
    try { normalizeEquipmentIdentifier('imei', values.imei.trim()); } catch (error) { errors.imei = error instanceof Error ? error.message : 'IMEI inválido.'; }
  }
  if (!values.stockId.trim()) errors.stockId = 'Informe o estoque.';

  const min = parseDecimal(values.minBatteryVoltage); const max = parseDecimal(values.maxBatteryVoltage);
  if (Number.isNaN(min)) errors.minBatteryVoltage = 'Use um número, por exemplo 9,5.';
  if (Number.isNaN(max)) errors.maxBatteryVoltage = 'Use um número, por exemplo 30.';
  if (min !== undefined && max !== undefined && !Number.isNaN(min) && !Number.isNaN(max) && min > max) errors.minBatteryVoltage = 'A voltagem mínima não pode ser maior que a máxima.';

  if (Number.isNaN(parseDecimal(values.purchaseValue))) errors.purchaseValue = 'Informe um valor numérico, por exemplo 189,90.';
  const warranty = values.warrantyMonths.trim();
  if (warranty && !/^\d+$/.test(warranty)) errors.warrantyMonths = 'Informe a garantia em meses inteiros.';
  if (values.purchaseDate && !/^\d{4}-\d{2}-\d{2}$/.test(values.purchaseDate)) errors.purchaseDate = 'Data inválida.';
  return errors;
}

/** Corpo de POST/PATCH /api/trackers. IMEI só na criação; senha só quando preenchida. */
export function toTrackerPayload(values: TrackerFormValues, options: { editing: boolean }) {
  return {
    ...(options.editing ? {} : { imei: values.imei.trim() }),
    modelId: values.modelId, simCardId: values.simCardId, brand: values.brand.trim(), supplierId: values.supplierId,
    purchaseDate: values.purchaseDate, purchaseValue: parseDecimal(values.purchaseValue) ?? '', warrantyMonths: values.warrantyMonths.trim(),
    stockId: values.stockId.trim(), batch: values.batch.trim(), serialNumber: values.serialNumber.trim(),
    minBatteryVoltage: parseDecimal(values.minBatteryVoltage) ?? '', maxBatteryVoltage: parseDecimal(values.maxBatteryVoltage) ?? '',
    notes: values.notes.trim(), invertedLockOutput: values.invertedLockOutput,
    ...(values.password.trim() ? { password: values.password.trim() } : {}),
  };
}
