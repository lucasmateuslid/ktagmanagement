/**
 * Agenda operacional por empresa (tenant). Tipos estruturais e mínimos: o `Schedule` e o `Technician`
 * do web são atribuíveis a estes, então o motor serve ao navegador e ao backend sem acoplamento.
 * Origem: motor do projeto Lock, generalizado (janelas, regiões, fuso e prazos vêm da configuração).
 */

export type WindowPeriod = 'MORNING' | 'AFTERNOON' | 'NIGHT' | 'INTERVAL';

export interface OperationalWindow {
  /** Código curto exibido na grade (M1, T2, EN1…). Livre por empresa. */
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  /** Aceita agendamentos (false para almoço/transição). */
  acceptsAppointments: boolean;
  /** Intervalo fixo (almoço): bloqueia o expediente de todos. */
  isBreak: boolean;
  /** Janela extra (noturna): fora do expediente padrão. */
  isExtra: boolean;
  enabled: boolean;
  period: WindowPeriod;
}

export interface OperationalConfig {
  /** IANA, ex.: America/Sao_Paulo. Toda conversão data+hora → instante usa este fuso. */
  timezone: string;
  defaultServiceDurationMinutes: number;
  /** Tamanho da vaga oferecida (min). */
  slotMinutes: number;
  defaultDailyCapacity: number;
  /** Expediente padrão de quem não tem escala cadastrada. */
  defaultWorkdayStart: string;
  defaultWorkdayEnd: string;
  /** Prazos da fila (minutos). */
  claimDeadlineMinutes: number;
  confirmationDeadlineMinutes: number;
  deadlineWarningMinutes: number;
  preReservationTtlMinutes: number;
  /** Folga mínima entre serviços consecutivos antes de virar "atenção" (min). */
  attentionSlackMinutes: number;
  nextAvailabilityDays: number;
  /** Corte de decisão do dia (HH:mm); só marca auditoria. */
  decisionCutoffTime: string;
  mapCenter?: { lat: number; lng: number };
  windows: OperationalWindow[];
}

export interface OperationalRegion {
  id: string;
  code?: string;
  name: string;
  /** Regiões com o mesmo grupo aparecem juntas na grade ("Zona Sul / Parnamirim"). */
  groupName?: string;
  color?: string;
  priority: number;
  enabled: boolean;
  /** Região de queda quando o ponto não cai em nenhum polígono. */
  fallback?: boolean;
  polygon?: Array<{ lat: number; lng: number }>;
}

export type UnavailabilityKind = 'MORNING' | 'AFTERNOON' | 'FULL_DAY' | 'CUSTOM';

export interface UnavailabilityPeriod {
  id: string;
  date: string;
  period: UnavailabilityKind;
  reason?: string;
  startTime?: string;
  endTime?: string;
}

/** Bloqueio de agenda de um recurso (técnico, ou membro de gestora = `manager:{gestora}:{membro}`). */
export interface ScheduleBlock extends UnavailabilityPeriod {
  technicianId: string;
}

export interface AvailabilityBreak { startTime: string; endTime: string; name?: string }

/** Escala do técnico: semanal (dia da semana) ou por data. */
export interface TechnicianAvailabilityRule {
  id: string;
  technicianId: string;
  scope: 'WEEKLY' | 'DATE';
  dayOfWeek?: number;
  date?: string;
  startTime: string;
  endTime: string;
  enabled: boolean;
  breaks: AvailabilityBreak[];
  allowedWindows: string[];
  preferredRegionIds?: string[];
}

export interface TechnicianRegionPlan {
  technicianId: string;
  date: string;
  windowCode: string;
  regionId: string;
  status: 'CONDITIONAL' | 'CONFIRMED' | 'RETURN';
}

export type ProviderType = 'INTERNAL' | 'EXTERNAL' | 'EQUIPMENT_COMPANY' | 'MANAGEMENT_COMPANY';

export interface SchedulingManagedMember {
  id: string;
  name: string;
  phone?: string;
  active?: boolean;
  dailyCapacity?: number;
  unavailableDates?: string[];
  unavailabilityPeriods?: UnavailabilityPeriod[];
}

export interface SchedulingTechnician {
  id: string;
  name: string;
  active: boolean;
  phone?: string;
  companyName?: string;
  providerType?: ProviderType;
  dailyCapacity?: number;
  /** Legado: dias inteiros sem atender (sem motivo). Lido como bloqueio FULL_DAY. */
  unavailableDates?: string[];
  unavailabilityPeriods?: UnavailabilityPeriod[];
  allowedRegionIds?: string[];
  preferredRegionIds?: string[];
  managedTechnicians?: SchedulingManagedMember[];
  /** Preenchido nos recursos derivados de uma gestora. */
  managerId?: string;
}

export interface SchedulingHistoryEvent {
  action: string;
  actionBy?: string;
  timestamp: number;
  statusSnapshot?: string;
}

export interface SchedulingSchedule {
  id: string;
  status: string;
  technicianId?: string;
  managedTechnicianId?: string;
  confirmedDate?: string;
  confirmedTime?: string;
  preferredDate?: string;
  preferredTime?: string;
  estimatedServiceDurationMinutes?: number;
  scheduledStart?: string;
  scheduledEnd?: string;
  operationalWindowCode?: string;
  /** true = domicílio (volante); false = ponto fixo. */
  isRemoteLocation?: boolean;
  preReservationExpiresAt?: number;
  operationalValidation?: { previousTravelMinutes?: number };
  createdAt?: number;
  submittedAt?: number;
  claimedAt?: number;
  claimedById?: string;
  analysisStartedAt?: number;
  firstConfirmedAt?: number;
  completedAt?: number;
  requestFlow?: string;
  history?: SchedulingHistoryEvent[];
}

export type OperationalRisk = 'VIABLE' | 'ATTENTION' | 'UNFEASIBLE' | 'CONDITIONAL';
export type SlotStatus = 'FREE' | 'BOOKED' | 'HELD' | 'BLOCKED' | 'PAST';

export interface OperationalSlot {
  windowCode: string;
  start: string;
  end: string;
  status: SlotStatus;
  risk?: OperationalRisk;
}

export interface AvailableInterval { start: string; end: string; windowCode: string; risk: OperationalRisk }

export interface ResourceAvailability {
  technicianId: string;
  technicianName: string;
  working: boolean;
  serviceCount: number;
  remainingCapacity: number;
  availableIntervals: AvailableInterval[];
  slots?: OperationalSlot[];
  conflicts: string[];
  managerId?: string;
  managedTechnicianId?: string;
}

export interface WindowCapacity {
  code: string;
  total: number;
  occupied: number;
  available: number;
  conditional: number;
  held: number;
}

export type RegionStatus = 'AVAILABLE' | 'LOW' | 'FULL' | 'CONDITIONAL';

export interface RegionCapacity {
  /** Id da primeira região do grupo (compatibilidade). */
  regionId: string;
  regionIds: string[];
  /** `groupName` quando existe, senão o nome da região. */
  regionName: string;
  windows: Array<{ code: string; available: number; status: RegionStatus }>;
}

export interface PeriodCapacity { total: number; occupied: number; available: number }

export interface OperationalAvailabilityResult<S extends SchedulingSchedule = SchedulingSchedule> {
  date: string;
  config: OperationalConfig;
  technicians: ResourceAvailability[];
  managedTechnicians: ResourceAvailability[];
  schedules: S[];
  regions: OperationalRegion[];
  capacity: { total: number; occupied: number; available: number; atRisk: number };
  periods: { MORNING: PeriodCapacity; AFTERNOON: PeriodCapacity; NIGHT: PeriodCapacity };
  windows: WindowCapacity[];
  regionCapacity: RegionCapacity[];
}
