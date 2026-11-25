import {
  calculateOperationalAvailability, detectDayConflicts, managedResource, managedResourceId, markPastSlotsUnavailable, occupiesCapacity,
  scheduleDuration, scheduleResourceId, scheduleTime, timeToMinutes, zonedNow,
  type DayConflict, type OperationalAvailabilityResult, type OperationalConfig, type OperationalRegion, type OperationalWindow,
  type ResourceAvailability, type ScheduleBlock, type SchedulingTechnician, type TechnicianAvailabilityRule, type TechnicianRegionPlan,
} from '@ktag/shared';
import type { Schedule, Technician } from '../../types';
import { scheduleInScope, technicianInScope, type ScopeSpec } from './scope';

export const UNASSIGNED_ID = '__unassigned__';

/** Dados em tempo real que alimentam o motor (configuração, regiões, escalas, planos e bloqueios). */
export interface PlanningContext {
  config: OperationalConfig;
  regions: OperationalRegion[];
  rules: TechnicianAvailabilityRule[];
  plans: TechnicianRegionPlan[];
  blocks: ScheduleBlock[];
}

export interface CalendarData {
  technicians: Technician[];
  schedules: Schedule[];
  context: PlanningContext;
  spec: ScopeSpec;
  nowMs: number;
}

export const dateOf = (schedule: Pick<Schedule, 'confirmedDate' | 'preferredDate'>) => schedule.confirmedDate || schedule.preferredDate || '';

const sortByTime = (list: Schedule[]) => [...list].sort((a, b) => scheduleTime(a).localeCompare(scheduleTime(b)));

/** Serviços do dia no escopo (cancelados e não realizados liberam a vaga e saem da agenda). */
export function eventsForDate(data: Pick<CalendarData, 'schedules' | 'technicians' | 'spec'>, date: string, applyMemberFilter = true): Schedule[] {
  return sortByTime(data.schedules.filter(schedule => dateOf(schedule) === date && occupiesCapacity(schedule) && scheduleInScope(schedule, data.technicians, data.spec, applyMemberFilter)));
}

/** Técnicos que entram no cálculo do escopo (na gestora, só a gestora escolhida: o motor expande os membros). */
export function scopedTechnicians(data: Pick<CalendarData, 'technicians' | 'spec'>): Technician[] {
  const { kind } = data.spec;
  if (kind === 'managed') return data.technicians.filter(item => item.id === data.spec.managerId);
  return data.technicians.filter(item => technicianInScope(item, kind));
}

/** Disponibilidade do dia; vagas que já passaram (hoje) ou o dia inteiro (passado) viram "indisponível". */
export function availabilityForDay(data: CalendarData, date: string): OperationalAvailabilityResult<Schedule> {
  const { config, regions, rules, plans, blocks } = data.context;
  const raw = calculateOperationalAvailability<Schedule>({
    date,
    technicians: scopedTechnicians(data),
    schedules: eventsForDate(data, date, false),
    availabilityRules: rules,
    regions: regions.filter(region => region.enabled),
    regionPlans: plans,
    blocks,
    config,
    now: data.nowMs,
  });
  const today = zonedNow(data.nowMs, config.timezone);
  if (date < today.date) return markPastSlotsUnavailable(raw, Infinity);
  if (date === today.date) return markPastSlotsUnavailable(raw, today.minute);
  return raw;
}

export interface DayColumn {
  id: string;
  name: string;
  color?: string;
  resource?: SchedulingTechnician;
  unassigned?: boolean;
  availability?: ResourceAvailability;
}

export interface Timeline { startMinute: number; endMinute: number; startTime: string; endTime: string; totalMinutes: number }

const hhmm = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

/** Janelas ligadas, na ordem do dia. */
export const enabledWindows = (config: OperationalConfig): OperationalWindow[] =>
  config.windows.filter(window => window.enabled).sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

/** Linha do tempo das janelas ligadas, ampliada para caber serviços fora delas. */
export function buildTimeline(config: OperationalConfig, events: Schedule[]): Timeline {
  const windows = enabledWindows(config);
  let start = windows.length ? timeToMinutes(windows[0].startTime) : timeToMinutes(config.defaultWorkdayStart);
  let end = windows.length ? Math.max(...windows.map(window => timeToMinutes(window.endTime))) : timeToMinutes(config.defaultWorkdayEnd);
  for (const event of events) {
    const eventStart = timeToMinutes(scheduleTime(event));
    start = Math.min(start, Math.floor(eventStart / 60) * 60);
    end = Math.max(end, Math.ceil((eventStart + scheduleDuration(event, config)) / 60) * 60);
  }
  end = Math.min(1440, Math.max(end, start + 60));
  return { startMinute: start, endMinute: end, startTime: hhmm(start), endTime: hhmm(Math.min(end, 1439)), totalMinutes: end - start };
}

export const eventColumnId = (event: Schedule, managed: boolean): string => {
  if (managed) return event.managedTechnicianId ? scheduleResourceId(event) : UNASSIGNED_ID;
  return event.technicianId || event.fixedPointId || UNASSIGNED_ID;
};

export interface DayModel {
  date: string;
  availability: OperationalAvailabilityResult<Schedule>;
  events: Schedule[];
  conflicts: Map<string, DayConflict>;
  unfeasible: Array<{ event: Schedule; conflict: DayConflict }>;
  columns: DayColumn[];
  timeline: Timeline;
  windows: OperationalWindow[];
  /** Janelas que aceitam agendamento (viram cartão e chip de região). */
  bookableWindows: OperationalWindow[];
}

export function buildDayModel(data: CalendarData, date: string, options: { onlyColumnsWithEvents?: boolean } = {}): DayModel {
  const managed = data.spec.kind === 'managed';
  const { config } = data.context;
  const availability = availabilityForDay(data, date);
  const allEvents = eventsForDate(data, date, false);
  const events = managed && data.spec.memberId ? allEvents.filter(event => event.managedTechnicianId === data.spec.memberId) : allEvents;
  const conflicts = detectDayConflicts(allEvents, { config, travelMinutes: (_previous, current) => current.operationalValidation?.previousTravelMinutes });
  const unfeasible = events.flatMap(event => { const conflict = conflicts.get(event.id); return conflict?.risk === 'UNFEASIBLE' ? [{ event, conflict }] : []; });
  const timeline = buildTimeline(config, events);

  const manager = managed ? data.technicians.find(item => item.id === data.spec.managerId) : undefined;
  const memberResources = manager ? (manager.managedTechnicians || []).map(member => managedResource(manager, member)) : [];
  const resources: SchedulingTechnician[] = managed
    ? memberResources.filter(item => !data.spec.memberId || item.id === managedResourceId(manager!.id, data.spec.memberId))
    : scopedTechnicians(data).filter(item => item.active);
  const colorOf = (id: string, managerId?: string) => data.technicians.find(item => item.id === (managerId || id))?.color;
  const rows = managed ? availability.managedTechnicians : availability.technicians;
  const visibleResources = options.onlyColumnsWithEvents ? resources.filter(item => events.some(event => eventColumnId(event, managed) === item.id)) : resources;

  const columns: DayColumn[] = visibleResources.map(resource => ({
    id: resource.id, name: resource.name, color: colorOf(resource.id, resource.managerId), resource, availability: rows.find(row => row.technicianId === resource.id),
  }));
  if (managed) {
    // Membro removido depois de atender: a agenda dele continua visível como histórico.
    const known = new Set(memberResources.map(item => item.id));
    const seen = new Set<string>();
    for (const event of events) {
      if (!event.managedTechnicianId) continue;
      const id = scheduleResourceId(event);
      if (known.has(id) || seen.has(id)) continue;
      seen.add(id);
      columns.push({ id, name: `${event.managedTechnicianName || 'Técnico removido'} (histórico)`, color: manager?.color });
    }
  }
  if (!options.onlyColumnsWithEvents && events.some(event => eventColumnId(event, managed) === UNASSIGNED_ID)) {
    columns.push({ id: UNASSIGNED_ID, name: managed ? 'Sem técnico definido' : 'Aguardando técnico', color: '#a1a1aa', unassigned: true });
  }

  const windows = enabledWindows(config);
  return { date, availability, events, conflicts, unfeasible, columns, timeline, windows, bookableWindows: windows.filter(window => window.acceptsAppointments && !window.isBreak) };
}
