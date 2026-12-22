/** Equipamento do veículo como a equipe o vê na ficha: rastreador, chip e K-TAG. */
export interface EquipmentSim { iccid?: string; phoneNumber?: string; provider?: string }
export interface VehicleEquipment {
  imei?: string; serialNumber?: string; manufacturer?: string; modelName?: string;
  integrationStatus?: 'pending' | 'registered' | 'error'; blockingDisabled?: boolean; sim?: EquipmentSim | null;
}
export interface EquipmentRow { id: string; label: string; value: string | null; missing?: string; mono?: boolean }

const PROVIDERS: Record<string, string> = { smartsim: 'SmartSim', allcom: 'Allcom', algar: 'Algar', arqia: 'Arqia', arya: 'Arya', smartgps: 'SmartGPS', other: 'Outra' };
const INTEGRATION: Record<string, string> = { registered: 'Integrado ao servidor', pending: 'Integração pendente', error: 'Erro na integração' };

/** Linhas da seção "Equipamento". O que não existe aparece como lacuna com o motivo, nunca some. */
export function buildEquipmentRows(equipment: VehicleEquipment | null | undefined): EquipmentRow[] {
  if (!equipment) return [];
  const model = [equipment.manufacturer, equipment.modelName].filter(Boolean).join(' ');
  const sim = equipment.sim;
  const rows: EquipmentRow[] = [
    { id: 'imei', label: 'IMEI do rastreador', value: equipment.imei || null, mono: true, missing: 'Não informado' },
    { id: 'model', label: 'Modelo', value: model || null, missing: 'Não informado' },
  ];
  if (equipment.serialNumber) rows.push({ id: 'serial', label: 'Número de série', value: equipment.serialNumber, mono: true });
  rows.push(
    { id: 'msisdn', label: 'Linha do chip (MSISDN)', value: sim?.phoneNumber || null, mono: true, missing: sim ? 'O chip não tem número cadastrado' : 'Nenhum chip vinculado' },
    { id: 'iccid', label: 'ICCID do chip', value: sim?.iccid || null, mono: true, missing: sim ? 'Não informado' : 'Nenhum chip vinculado' },
  );
  if (sim?.provider) rows.push({ id: 'provider', label: 'Operadora', value: PROVIDERS[sim.provider] || sim.provider });
  if (equipment.integrationStatus) rows.push({ id: 'integration', label: 'Integração', value: INTEGRATION[equipment.integrationStatus] || equipment.integrationStatus });
  if (equipment.blockingDisabled) rows.push({ id: 'blocking', label: 'Bloqueio', value: 'Desativado neste equipamento' });
  return rows;
}
