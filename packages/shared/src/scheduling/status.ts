import type { SchedulingSchedule } from './types';

/**
 * Status canônicos da agenda (os mesmos do Lock). O app guarda os rótulos em português
 * (`Solicitada`, `Confirmada`…); aqui eles são normalizados para o motor.
 */
export type CanonicalStatus =
  | 'PRE_RESERVA' | 'AGUARDANDO_DOCUMENTO' | 'AGUARDANDO_CONFIRMACAO_OPERACIONAL' | 'EM_ORCAMENTO'
  | 'AGENDADO' | 'EM_DESLOCAMENTO' | 'NO_LOCAL' | 'EM_ATENDIMENTO' | 'AGUARDANDO_VINCULO'
  | 'CONCLUIDO' | 'CANCELADO' | 'NAO_REALIZADO';

const LABEL_TO_CANONICAL: Record<string, CanonicalStatus> = {
  'Solicitada': 'AGUARDANDO_CONFIRMACAO_OPERACIONAL',
  'Em análise': 'AGUARDANDO_CONFIRMACAO_OPERACIONAL',
  'Em orçamento': 'EM_ORCAMENTO',
  'Autorizada': 'AGENDADO',
  'Confirmada': 'AGENDADO',
  'Reagendada': 'AGENDADO',
  'Técnico no local': 'NO_LOCAL',
  'Cliente no local': 'NO_LOCAL',
  'Em andamento': 'EM_ATENDIMENTO',
  'Cancelada': 'CANCELADO',
  'Concluída': 'CONCLUIDO',
  'Frustrada': 'NAO_REALIZADO',
  'Aguardando Vínculo': 'AGUARDANDO_VINCULO',
  // Rótulos do Lock (legados) e canônicos recebidos como estão.
  'ABERTA': 'AGUARDANDO_CONFIRMACAO_OPERACIONAL',
  'AGENDADA': 'AGENDADO',
  'EM EXECUÇÃO': 'EM_ATENDIMENTO',
  'CONCLUÍDA': 'CONCLUIDO',
  'VALIDADA': 'CONCLUIDO',
  'AGUARDANDO VÍNCULO': 'AGUARDANDO_VINCULO',
  'EM DESLOCAMENTO': 'EM_DESLOCAMENTO',
  'NO LOCAL': 'NO_LOCAL',
};

const CANONICAL = new Set<string>([
  'PRE_RESERVA', 'AGUARDANDO_DOCUMENTO', 'AGUARDANDO_CONFIRMACAO_OPERACIONAL', 'EM_ORCAMENTO', 'AGENDADO',
  'EM_DESLOCAMENTO', 'NO_LOCAL', 'EM_ATENDIMENTO', 'AGUARDANDO_VINCULO', 'CONCLUIDO', 'CANCELADO', 'NAO_REALIZADO',
]);

export function canonicalStatus(status: string | undefined): CanonicalStatus {
  if (!status) return 'AGUARDANDO_CONFIRMACAO_OPERACIONAL';
  if (CANONICAL.has(status)) return status as CanonicalStatus;
  return LABEL_TO_CANONICAL[status] ?? 'AGUARDANDO_CONFIRMACAO_OPERACIONAL';
}

export const canonicalScheduleStatus = (schedule: Pick<SchedulingSchedule, 'status'>): CanonicalStatus => canonicalStatus(schedule.status);

/** Serviços cancelados ou não realizados liberam a vaga. */
export const occupiesCapacity = (schedule: Pick<SchedulingSchedule, 'status'>): boolean =>
  !['CANCELADO', 'NAO_REALIZADO'].includes(canonicalScheduleStatus(schedule));

export const isTerminalStatus = (schedule: Pick<SchedulingSchedule, 'status'>): boolean =>
  ['CANCELADO', 'NAO_REALIZADO', 'CONCLUIDO'].includes(canonicalScheduleStatus(schedule));

/** Solicitações sem técnico nestes status seguram uma vaga da janela até serem atribuídas. */
export const POOL_HOLD_STATUSES: ReadonlySet<CanonicalStatus> = new Set<CanonicalStatus>([
  'PRE_RESERVA', 'AGUARDANDO_DOCUMENTO', 'AGUARDANDO_CONFIRMACAO_OPERACIONAL', 'EM_ORCAMENTO',
]);
