import { isValidCPF, isValidPhone, type ProviderType, type ScheduleBlock, type SchedulingManagedMember, type UnavailabilityKind, type UnavailabilityPeriod } from '@ktag/shared';
import type { Technician } from '../../../types';
import { isISODate } from '../../../utils/scheduleDates';

export const PROVIDER_OPTIONS: Array<{ value: ProviderType; label: string; hint: string }> = [
  { value: 'INTERNAL', label: 'Interno', hint: 'Colaborador da própria empresa.' },
  { value: 'EXTERNAL', label: 'Externo', hint: 'Autônomo ou terceirizado.' },
  { value: 'EQUIPMENT_COMPANY', label: 'Empresa equipadora', hint: 'Empresa parceira que instala os equipamentos.' },
  { value: 'MANAGEMENT_COMPANY', label: 'Gestora', hint: 'Empresa com técnicos próprios, cada um com agenda individual.' },
];

export const providerLabel = (type?: ProviderType): string => PROVIDER_OPTIONS.find(item => item.value === (type || 'INTERNAL'))?.label || 'Interno';

export const LOCATION_OPTIONS: Array<{ value: NonNullable<Technician['serviceLocationType']>; label: string }> = [
  { value: 'Domicílio', label: 'Domicílio' },
  { value: 'Ponto Fixo', label: 'Ponto fixo' },
  { value: 'Ambos', label: 'Ambos' },
];

/** O técnico atende num ponto fixo (sozinho ou além do domicílio). */
export const attendsAtFixedPoint = (tech: Pick<Technician, 'serviceLocationType'>) => tech.serviceLocationType === 'Ponto Fixo' || tech.serviceLocationType === 'Ambos';
export const attendsAtHome = (tech: Pick<Technician, 'serviceLocationType'>) => tech.serviceLocationType !== 'Ponto Fixo';

export const BLOCK_PERIOD_OPTIONS: Array<{ value: UnavailabilityKind; label: string }> = [
  { value: 'FULL_DAY', label: 'Dia inteiro' },
  { value: 'MORNING', label: 'Manhã' },
  { value: 'AFTERNOON', label: 'Tarde' },
  { value: 'CUSTOM', label: 'Horário específico' },
];

export const blockPeriodLabel = (block: Pick<UnavailabilityPeriod, 'period' | 'startTime' | 'endTime'>): string =>
  block.period === 'CUSTOM' ? `${block.startTime || '--:--'} às ${block.endTime || '--:--'}` : BLOCK_PERIOD_OPTIONS.find(item => item.value === block.period)?.label || 'Dia inteiro';

export type TechnicianErrors = Partial<Record<
  'name' | 'email' | 'phone' | 'cpf' | 'dailyCapacity' | 'services' | 'fixedAddress' | 'fixedCoords' | 'fixedName' | 'rates' | 'members' | 'companyName',
  string
>>;

export interface TechnicianFormContext {
  /** Os demais técnicos (para checar e-mail repetido). */
  others?: Technician[];
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateTechnicianForm(draft: Partial<Technician>, ctx: TechnicianFormContext = {}): TechnicianErrors {
  const e: TechnicianErrors = {};
  if (!draft.name?.trim()) e.name = 'Informe o nome do técnico.';
  const email = (draft.email || '').trim().toLowerCase();
  if (!email) e.email = 'Informe o e-mail.';
  else if (!EMAIL.test(email)) e.email = 'E-mail inválido.';
  else if ((ctx.others || []).some(item => item.id !== draft.id && (item.email || '').trim().toLowerCase() === email)) e.email = 'Já existe um técnico com este e-mail.';
  if (!draft.phone?.trim()) e.phone = 'Informe o telefone com DDD.';
  else if (!isValidPhone(draft.phone)) e.phone = 'Informe o DDD e um telefone com 10 ou 11 dígitos.';
  if (draft.cpf && !isValidCPF(draft.cpf)) e.cpf = 'CPF inválido.';
  if (draft.dailyCapacity !== undefined && draft.dailyCapacity !== null && (!Number.isInteger(draft.dailyCapacity) || draft.dailyCapacity < 1 || draft.dailyCapacity > 50)) {
    e.dailyCapacity = 'Informe de 1 a 50 vagas por dia, ou deixe vazio para usar o padrão da empresa.';
  }
  if (!draft.services?.length) e.services = 'Marque ao menos um serviço atendido.';
  if (attendsAtFixedPoint(draft)) {
    const point = draft.fixedServiceLocation;
    if (!point?.name?.trim()) e.fixedName = 'Informe o nome do ponto fixo.';
    if (!point?.address?.trim()) e.fixedAddress = 'Busque e confirme o endereço do ponto fixo.';
    else if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) e.fixedCoords = 'Selecione o endereço no mapa para obter as coordenadas.';
  }
  if (draft.serviceRates && Object.values(draft.serviceRates).some(value => value !== undefined && (!Number.isFinite(value) || value < 0))) {
    e.rates = 'Os valores não podem ser negativos.';
  }
  if (draft.providerType === 'MANAGEMENT_COMPANY') {
    const bad = (draft.managedTechnicians || []).find(member => Object.keys(validateMember(member)).length > 0);
    if (bad) e.members = `Corrija os dados do técnico “${bad.name || 'sem nome'}” da gestora.`;
  }
  return e;
}

export type MemberErrors = Partial<Record<'name' | 'phone' | 'dailyCapacity', string>>;

export function validateMember(member: SchedulingManagedMember): MemberErrors {
  const e: MemberErrors = {};
  if (!member.name.trim()) e.name = 'Informe o nome do técnico.';
  if (member.phone?.trim() && !isValidPhone(member.phone)) e.phone = 'Informe o DDD e um telefone válido.';
  if (member.dailyCapacity !== undefined && (!Number.isInteger(member.dailyCapacity) || member.dailyCapacity < 1 || member.dailyCapacity > 20)) e.dailyCapacity = 'Capacidade de 1 a 20 vagas.';
  return e;
}

export interface BlockDraft { date: string; period: UnavailabilityKind; reason: string; startTime: string; endTime: string }
export const emptyBlockDraft = (): BlockDraft => ({ date: '', period: 'FULL_DAY', reason: '', startTime: '08:00', endTime: '09:00' });

export type BlockErrors = Partial<Record<'date' | 'reason' | 'time', string>>;

export function validateBlockDraft(draft: BlockDraft, today?: string): BlockErrors {
  const e: BlockErrors = {};
  if (!draft.date) e.date = 'Informe a data.';
  else if (!isISODate(draft.date)) e.date = 'Data inválida.';
  else if (today && draft.date < today) e.date = 'A data não pode estar no passado.';
  if (!draft.reason.trim()) e.reason = 'Informe o motivo.';
  if (draft.period === 'CUSTOM' && (!draft.startTime || !draft.endTime || draft.endTime <= draft.startTime)) e.time = 'O horário final deve ser depois do inicial.';
  return e;
}

export function blockFromDraft(draft: BlockDraft, id: string): UnavailabilityPeriod {
  return {
    id, date: draft.date, period: draft.period, reason: draft.reason.trim(),
    ...(draft.period === 'CUSTOM' ? { startTime: draft.startTime, endTime: draft.endTime } : {}),
  };
}

/** Dias inteiros do campo legado `unavailableDates` como bloqueios novos (com motivo padrão). */
export function legacyDatesToBlocks(dates: string[], makeId: (date: string) => string): UnavailabilityPeriod[] {
  return dates.filter(isISODate).map(date => ({ id: makeId(date), date, period: 'FULL_DAY' as const, reason: 'Convertido do cadastro antigo' }));
}

export const sortBlocks = <T extends { date: string; startTime?: string }>(blocks: T[]): T[] =>
  [...blocks].sort((a, b) => a.date.localeCompare(b.date) || (a.startTime || '').localeCompare(b.startTime || ''));

/** Bloqueios de hoje em diante (o histórico não precisa aparecer na ficha). */
export const futureBlocks = <T extends { date: string }>(blocks: T[], today: string): T[] => blocks.filter(block => block.date >= today);

export interface BlockDiff { toSave: ScheduleBlock[]; toDelete: string[] }

/** Diferença entre os bloqueios guardados e os editados: o que gravar e o que apagar. */
export function diffBlocks(stored: ScheduleBlock[], edited: ScheduleBlock[]): BlockDiff {
  const before = new Map(stored.map(block => [block.id, JSON.stringify(block)]));
  const after = new Set(edited.map(block => block.id));
  return {
    toSave: edited.filter(block => before.get(block.id) !== JSON.stringify(block)),
    toDelete: stored.filter(block => !after.has(block.id)).map(block => block.id),
  };
}

export const toggleInList = <T,>(list: T[], value: T): T[] => (list.includes(value) ? list.filter(item => item !== value) : [...list, value]);

export const TECHNICIAN_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#64748b'];
export const SERVICE_OPTIONS = ['Rastreador', 'Tag', 'Rastreador + Tag'] as const;

export const newTechnicianDraft = (): Partial<Technician> => ({
  active: true,
  color: TECHNICIAN_COLORS[0],
  providerType: 'INTERNAL',
  serviceLocationType: 'Domicílio',
  serviceRates: { installation: 0, maintenance: 0, removal: 0, inspection: 0 },
  unavailableDates: [],
  services: [...SERVICE_OPTIONS],
  allowedRegionIds: [],
  managedTechnicians: [],
});
