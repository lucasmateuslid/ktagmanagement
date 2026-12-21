/**
 * Guardião 360: tipos e regras puras compartilhadas entre API e web.
 *
 * O Guardião acompanha há quanto tempo cada equipamento (K-TAG ou rastreador) está sem comunicar
 * e guarda a ficha de tratativa de cada veículo. A fonte do "tempo sem comunicar" é a última
 * posição do equipamento; a ficha vive no PostgreSQL (migration 003).
 */

/** Abaixo disso o equipamento ainda é considerado em dia; a partir daí o veículo precisa de ficha. */
export const GUARDIAN_OFFLINE_FLOOR_HOURS = 36;
/** Faixas de alerta padrão, em dias sem comunicar: 3 a 6, 7 a 14 e 15 ou mais. */
export const DEFAULT_GUARDIAN_THRESHOLDS = [3, 7, 15];

export const GUARDIAN_STATUSES = ['pending', 'contacting', 'awaiting_client', 'scheduled', 'no_contact', 'resolved'] as const;
export type GuardianTreatmentStatus = (typeof GUARDIAN_STATUSES)[number];

export const GUARDIAN_CAUSES = ['equipment', 'chip_operator', 'client', 'installation', 'vehicle_stopped', 'other'] as const;
export type GuardianCause = (typeof GUARDIAN_CAUSES)[number];

export const GUARDIAN_CONTACT_RESULTS = ['not_tried', 'no_answer', 'answered'] as const;
export type GuardianContactResult = (typeof GUARDIAN_CONTACT_RESULTS)[number];

/** O que já foi feito neste veículo: aparece na fila, na ficha e na exportação. */
export interface GuardianActions {
  smsSent: boolean;
  maintenanceDone: boolean;
  contact: GuardianContactResult;
}

export const EMPTY_GUARDIAN_ACTIONS: GuardianActions = { smsSent: false, maintenanceDone: false, contact: 'not_tried' };

export const GUARDIAN_EVENT_TYPES = [
  'created', 'note', 'status_changed', 'claimed', 'assigned', 'cause_set', 'actions_updated',
  'contact_updated', 'reconnected', 'review_confirmed', 'resolved', 'reopened',
] as const;
export type GuardianEventType = (typeof GUARDIAN_EVENT_TYPES)[number];

export const GUARDIAN_STATUS_LABEL: Record<GuardianTreatmentStatus, string> = {
  pending: 'Pendente',
  contacting: 'Em contato',
  awaiting_client: 'Aguardando cliente',
  scheduled: 'Agendado',
  no_contact: 'Sem contato',
  resolved: 'Resolvido',
};

export const GUARDIAN_CAUSE_LABEL: Record<GuardianCause, string> = {
  equipment: 'Equipamento',
  chip_operator: 'Chip ou operadora',
  client: 'Cliente',
  installation: 'Instalação',
  vehicle_stopped: 'Veículo parado',
  other: 'Outro',
};

export const GUARDIAN_CONTACT_LABEL: Record<GuardianContactResult, string> = {
  not_tried: 'Não tentou contato',
  no_answer: 'Não atendeu',
  answered: 'Atendeu',
};

export const GUARDIAN_EVENT_LABEL: Record<GuardianEventType, string> = {
  created: 'Ficha aberta',
  note: 'Anotação',
  status_changed: 'Situação alterada',
  claimed: 'Assumiu a tratativa',
  assigned: 'Responsável alterado',
  cause_set: 'Causa provável registrada',
  actions_updated: 'Ações realizadas atualizadas',
  contact_updated: 'Contato atualizado',
  reconnected: 'Equipamento voltou a comunicar',
  review_confirmed: 'Reconexão confirmada',
  resolved: 'Tratativa resolvida',
  reopened: 'Tratativa reaberta',
};

export interface GuardianTreatment {
  id: string;
  vehicleId: string;
  vehiclePlate: string;
  vehicleModel: string | null;
  tagId: string | null;
  trackerId: string | null;
  clientId: string | null;
  clientName: string | null;
  companyId: string | null;
  companyName: string | null;
  status: GuardianTreatmentStatus;
  cause: GuardianCause | null;
  actions: GuardianActions;
  contactPhone: string | null;
  notes: string;
  assignedTo: string | null;
  assignedToName: string | null;
  /** Última comunicação conhecida quando a ficha foi aberta; nulo = nunca comunicou. */
  outageSince: number | null;
  openedAt: number;
  resolvedAt: number | null;
  createdBy: string | null;
  createdByName: string | null;
  updatedAt: number;
}

export interface GuardianTreatmentEvent {
  id: string;
  treatmentId: string;
  type: GuardianEventType;
  actorId: string | null;
  actorName: string | null;
  data: Record<string, unknown>;
  createdAt: number;
}

export interface GuardianSettings {
  /** Limites das faixas de alerta, em dias, crescentes. */
  thresholdsDays: number[];
}

/** Inteiros positivos, sem repetição e em ordem. Zero marcaria a frota inteira como desconectada. */
export function normalizeGuardianThresholds(values: unknown): number[] {
  const list = Array.isArray(values) ? values : [];
  const clean = list.map(Number).filter(value => Number.isInteger(value) && value > 0 && value <= 365);
  const unique = [...new Set(clean)].sort((a, b) => a - b);
  return unique.length ? unique.slice(0, 6) : [...DEFAULT_GUARDIAN_THRESHOLDS];
}

export const isGuardianStatus = (value: unknown): value is GuardianTreatmentStatus => GUARDIAN_STATUSES.includes(value as GuardianTreatmentStatus);
export const isGuardianCause = (value: unknown): value is GuardianCause => GUARDIAN_CAUSES.includes(value as GuardianCause);
export const isGuardianContactResult = (value: unknown): value is GuardianContactResult => GUARDIAN_CONTACT_RESULTS.includes(value as GuardianContactResult);

/** Normaliza o objeto de ações vindo de fora (API ou banco), completando o que faltar. */
export function normalizeGuardianActions(value: unknown): GuardianActions {
  const source = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof GuardianActions, unknown>>;
  return {
    smsSent: source.smsSent === true,
    maintenanceDone: source.maintenanceDone === true,
    contact: isGuardianContactResult(source.contact) ? source.contact : 'not_tried',
  };
}

/** Roubos e furtos por mês (Centro de Segurança), usado pelo card do dashboard. Cancelados não contam. */
export interface TheftSummary {
  months: Array<{ month: string; theft: number; robbery: number }>;
  total: number;
  /** Ocorrências ainda abertas (sem recuperação nem perda definida), em qualquer data. */
  open: number;
}
