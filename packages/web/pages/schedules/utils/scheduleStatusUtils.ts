import { canonicalStatus, type CanonicalStatus } from '@ktag/shared';
import type { Schedule } from '../../../types';

/**
 * Status efetivo da OS para a Central. Segue o motor (`canonicalStatus`), com uma exceção do app:
 * "Autorizada" ainda é solicitação em andamento (orçamento aprovado, falta confirmar a agenda).
 */
export const effectiveStatus = (schedule: Pick<Schedule, 'status'>): CanonicalStatus =>
  schedule.status === 'Autorizada' ? 'EM_ORCAMENTO' : canonicalStatus(schedule.status);

export const TERMINAL_CANONICAL: CanonicalStatus[] = ['CONCLUIDO', 'CANCELADO', 'NAO_REALIZADO'];
export const isTerminalSchedule = (schedule: Pick<Schedule, 'status'>): boolean => TERMINAL_CANONICAL.includes(effectiveStatus(schedule));

const CANONICAL_LABEL: Record<CanonicalStatus, string> = {
  PRE_RESERVA: 'PRÉ-RESERVA',
  AGUARDANDO_DOCUMENTO: 'AGUARDANDO DOCUMENTO',
  AGUARDANDO_CONFIRMACAO_OPERACIONAL: 'AGUARDANDO CONFIRMAÇÃO OPERACIONAL',
  EM_ORCAMENTO: 'EM ORÇAMENTO',
  AGENDADO: 'AGENDADO',
  EM_DESLOCAMENTO: 'EM DESLOCAMENTO',
  NO_LOCAL: 'NO LOCAL',
  EM_ATENDIMENTO: 'EM ATENDIMENTO',
  AGUARDANDO_VINCULO: 'AGUARDANDO VÍNCULO',
  CONCLUIDO: 'CONCLUÍDO',
  CANCELADO: 'CANCELADO',
  NAO_REALIZADO: 'NÃO REALIZADO',
};

/** Rótulos do app que o status canônico esconderia (o motor junta vários em um só). */
const APP_LABEL: Record<string, string> = {
  'Em análise': 'EM ANÁLISE',
  Autorizada: 'AUTORIZADA',
  Reagendada: 'REAGENDADO',
  'Técnico no local': 'TÉCNICO NO LOCAL',
  'Cliente no local': 'CLIENTE NO LOCAL',
};

/** Texto da pílula de status, em caixa-alta (ex.: "AGUARDANDO CONFIRMAÇÃO OPERACIONAL"). */
export const statusPillLabel = (status: string): string => APP_LABEL[status] ?? CANONICAL_LABEL[canonicalStatus(status)];

export interface StatusStyle {
  /** Cor da borda esquerda do cartão. */
  color: string;
  /** Classes da pílula (fundo + texto). */
  badge: string;
}

const NEUTRAL: StatusStyle = { color: '#a1a1aa', badge: 'bg-surface-2 text-fg-2' };

const STYLE: Record<CanonicalStatus, StatusStyle> = {
  PRE_RESERVA: { color: '#a855f7', badge: 'bg-purple-500/10 text-purple-700 dark:text-purple-300' },
  AGUARDANDO_DOCUMENTO: { color: '#f97316', badge: 'bg-orange-500/10 text-orange-700 dark:text-orange-300' },
  AGUARDANDO_CONFIRMACAO_OPERACIONAL: { color: '#eab308', badge: 'bg-yellow-500/15 text-yellow-700 dark:text-yellow-300' },
  EM_ORCAMENTO: NEUTRAL,
  AGENDADO: { color: '#06b6d4', badge: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300' },
  EM_DESLOCAMENTO: { color: '#8b5cf6', badge: 'bg-violet-500/10 text-violet-700 dark:text-violet-300' },
  NO_LOCAL: { color: '#3b82f6', badge: 'bg-blue-500/10 text-blue-700 dark:text-blue-300' },
  EM_ATENDIMENTO: { color: '#3b82f6', badge: 'bg-blue-500/10 text-blue-700 dark:text-blue-300' },
  AGUARDANDO_VINCULO: { color: '#6366f1', badge: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300' },
  CONCLUIDO: { color: '#10b981', badge: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
  CANCELADO: { color: '#ef4444', badge: 'bg-red-500/10 text-red-700 dark:text-red-300' },
  NAO_REALIZADO: { color: '#f97316', badge: 'bg-orange-500/10 text-orange-700 dark:text-orange-300' },
};

const APP_STYLE: Record<string, StatusStyle> = {
  Autorizada: { color: '#14b8a6', badge: 'bg-teal-500/10 text-teal-700 dark:text-teal-300' },
  Reagendada: { color: '#0ea5e9', badge: 'bg-sky-500/10 text-sky-700 dark:text-sky-300' },
};

export const getStatusStyle = (status: string): StatusStyle => APP_STYLE[status] ?? STYLE[canonicalStatus(status)] ?? NEUTRAL;
