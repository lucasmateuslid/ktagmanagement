import type { SecurityVehicleLookup, SecurityIncidentType } from '@ktag/shared';
import type { NewIncidentInput } from '../../services/securityApi';
import { toTimestamp } from './incidentUtils';

export interface IncidentFormValues {
  plate: string;
  manualModel: string;
  type: SecurityIncidentType;
  date: string;
  time: string;
  policeReport: string;
  notes: string;
  /** Valor em centavos (CurrencyInput). */
  valueCents: number;
  valueTouched: boolean;
  location: { lat: number; lon: number; address: string } | null;
}

export type IncidentFormErrors = Partial<Record<'plate' | 'model' | 'date' | 'value' | 'location' | 'openIncident', string>>;

/** Valor inicial do formulário: o sugerido (SGA > cadastro) vale até o operador digitar outro. */
export const suggestedValueCents = (lookup: SecurityVehicleLookup | null): number =>
  lookup?.value ? Math.round(lookup.value.amount * 100) : 0;

export const lookupModel = (lookup: SecurityVehicleLookup | null): string =>
  lookup?.vehicle?.model || lookup?.sga?.model || '';

/** Local padrão do mapa: última posição conhecida do veículo no cadastro. */
export const defaultLocation = (lookup: SecurityVehicleLookup | null): IncidentFormValues['location'] => {
  const position = lookup?.vehicle?.lastPosition;
  return position ? { lat: position.lat, lon: position.lon, address: position.address || '' } : null;
};

export function validateIncidentForm(values: IncidentFormValues, lookup: SecurityVehicleLookup | null, now = Date.now()): IncidentFormErrors {
  const errors: IncidentFormErrors = {};
  if (values.plate.length !== 7) errors.plate = 'Informe uma placa com 7 caracteres.';
  else if (lookup?.openIncident) errors.openIncident = 'Já existe uma ocorrência aberta para esta placa.';
  if (!lookupModel(lookup) && !values.manualModel.trim()) errors.model = 'Informe o modelo do veículo.';
  if (!values.date) errors.date = 'Informe a data da ocorrência.';
  else if (toTimestamp(values.date, values.time, now) > now + 60_000) errors.date = 'A data não pode estar no futuro.';
  if (values.valueCents <= 0) errors.value = 'Informe o valor do sinistro.';
  if (!values.location) errors.location = 'Selecione o local da ocorrência no mapa.';
  return errors;
}

export function buildIncidentPayload(values: IncidentFormValues, lookup: SecurityVehicleLookup | null, now = Date.now()): NewIncidentInput {
  const sgaOnly = !lookup?.vehicle && Boolean(lookup?.sga);
  const valueSource = lookup?.value && !values.valueTouched
    ? lookup.value.source
    : 'manual';
  return {
    vehicleId: lookup?.vehicle?.id ?? null,
    vehiclePlate: values.plate,
    vehicleModel: lookupModel(lookup) || values.manualModel.trim(),
    clientName: lookup?.vehicle?.clientName || lookup?.sga?.clientName || undefined,
    type: values.type,
    timestamp: toTimestamp(values.date, values.time, now),
    location: { lat: values.location!.lat, lon: values.location!.lon, address: values.location!.address || undefined },
    policeReport: values.policeReport.trim() || undefined,
    notes: values.notes.trim() || undefined,
    stolenValue: values.valueCents / 100,
    valueSource,
    source: sgaOnly ? 'sga' : lookup?.vehicle ? 'ktag' : 'manual',
  };
}
