import { DEFAULT_OPERATIONAL_CONFIG, FALLBACK_REGION } from './config';
import { managedResourceId, operationalResources, scheduleResourceId } from './managed';
import { canonicalScheduleStatus, occupiesCapacity, POOL_HOLD_STATUSES } from './status';
import { addDaysISO, dayOfWeek, minutesToTime, timeToMinutes } from './time';
import type {
  AvailableInterval, OperationalAvailabilityResult, OperationalConfig, OperationalRegion, OperationalRisk, OperationalSlot,
  PeriodCapacity, RegionCapacity, RegionStatus, ResourceAvailability, ScheduleBlock, SchedulingSchedule, SchedulingTechnician,
  TechnicianAvailabilityRule, TechnicianRegionPlan, UnavailabilityPeriod, WindowCapacity,
} from './types';

/* ───────────── Datas e duração do serviço ───────────── */

export const scheduleDate = (schedule: Pick<SchedulingSchedule, 'confirmedDate' | 'preferredDate'>) => schedule.confirmedDate || schedule.preferredDate;
export const scheduleTime = (schedule: Pick<SchedulingSchedule, 'confirmedTime' | 'preferredTime'>) => schedule.confirmedTime || schedule.preferredTime || '00:00';
export const scheduleDuration = (schedule: Pick<SchedulingSchedule, 'estimatedServiceDurationMinutes'>, config: OperationalConfig = DEFAULT_OPERATIONAL_CONFIG) =>
  Math.max(1, Number(schedule.estimatedServiceDurationMinutes || config.defaultServiceDurationMinutes));

export function windowForMinute(minute: number, config: OperationalConfig = DEFAULT_OPERATIONAL_CONFIG) {
  return config.windows.find(window => window.enabled && minute >= timeToMinutes(window.startTime) && minute < timeToMinutes(window.endTime));
}

/** Completa início/fim e janela de um serviço a partir de data, hora e duração. */
export function normalizeOperationalSchedule<S extends SchedulingSchedule>(schedule: S, config: OperationalConfig = DEFAULT_OPERATIONAL_CONFIG): S {
  const date = scheduleDate(schedule);
  const time = scheduleTime(schedule);
  const duration = scheduleDuration(schedule, config);
  if (!date || !time) return { ...schedule, estimatedServiceDurationMinutes: duration };
  const endTotal = timeToMinutes(time) + duration;
  const endDate = addDaysISO(date, Math.floor(endTotal / 1440));
  return {
    ...schedule,
    estimatedServiceDurationMinutes: duration,
    scheduledStart: schedule.scheduledStart || `${date}T${time}:00`,
    scheduledEnd: schedule.scheduledEnd || `${endDate}T${minutesToTime(endTotal % 1440)}:00`,
    operationalWindowCode: schedule.operationalWindowCode || windowForMinute(timeToMinutes(time), config)?.code,
  };
}

/* ───────────── Regiões ───────────── */

export function pointInPolygon(lat: number, lng: number, polygon: Array<{ lat: number; lng: number }> = []): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lng, yi = polygon[i].lat, xj = polygon[j].lng, yj = polygon[j].lat;
    const intersects = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / ((yj - yi) || Number.EPSILON) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Região de um ponto: a de maior prioridade cujo polígono o contém; senão a de queda. */
export function resolveOperationalRegion(lat: number, lng: number, regions: OperationalRegion[]): OperationalRegion | undefined {
  return [...regions]
    .filter(region => region.enabled && !region.fallback && pointInPolygon(lat, lng, region.polygon))
    .sort((a, b) => b.priority - a.priority)[0] || regions.find(region => region.enabled && region.fallback);
}

/* ───────────── Intervalos e conflito ───────────── */

export type Interval = { start: number; end: number };

export function subtractIntervals(source: Interval[], blocks: Interval[]): Interval[] {
  return blocks.reduce((remaining, block) => remaining.flatMap(interval => {
    if (block.end <= interval.start || block.start >= interval.end) return [interval];
    return [
      ...(block.start > interval.start ? [{ start: interval.start, end: Math.min(block.start, interval.end) }] : []),
      ...(block.end < interval.end ? [{ start: Math.max(block.end, interval.start), end: interval.end }] : []),
    ];
  }), source).filter(interval => interval.end > interval.start);
}

export function schedulesOverlapForResource(appointment: SchedulingSchedule, other: SchedulingSchedule, config: OperationalConfig = DEFAULT_OPERATIONAL_CONFIG): boolean {
  return appointment.id !== other.id
    && scheduleResourceId(appointment) === scheduleResourceId(other)
    && scheduleDate(appointment) === scheduleDate(other)
    && occupiesCapacity(other)
    && timeToMinutes(scheduleTime(appointment)) < timeToMinutes(scheduleTime(other)) + scheduleDuration(other, config)
    && timeToMinutes(scheduleTime(appointment)) + scheduleDuration(appointment, config) > timeToMinutes(scheduleTime(other));
}

export function operationalRecommendationRisk(input: {
  overlap: boolean; working: boolean; hasInterval: boolean; allowedRegion: boolean;
  slackMinutes: number; attentionSlackMinutes: number; conditional?: boolean;
}): OperationalRisk {
  if (input.overlap) return 'UNFEASIBLE';
  if (input.conditional) return 'CONDITIONAL';
  if (!input.working || !input.hasInterval || !input.allowedRegion || input.slackMinutes < input.attentionSlackMinutes) return 'ATTENTION';
  return 'VIABLE';
}

/* ───────────── Escala e bloqueios do recurso ───────────── */

export interface AvailabilityOptions {
  /** Só conta quem tem escala cadastrada para o dia; sem regra, não há expediente padrão. */
  requireRegisteredSchedule?: boolean;
  /** Bloqueios da coleção de agenda (somam-se aos do próprio técnico). */
  blocks?: ScheduleBlock[];
}

/** Bloqueios de um recurso numa data: os do técnico, os dias inteiros legados e os da coleção. */
export function blocksForResource(technician: SchedulingTechnician, date: string, extra: ScheduleBlock[] = []): UnavailabilityPeriod[] {
  const own = technician.unavailabilityPeriods || [];
  const legacy = (technician.unavailableDates || []).map(day => ({ id: `legacy-${day}`, date: day, period: 'FULL_DAY' as const }));
  const stored = extra.filter(block => block.technicianId === technician.id || (technician.managerId !== undefined && block.technicianId === technician.managerId));
  return [...own, ...legacy, ...stored].filter(block => block.date === date);
}

export interface ResolvedAvailability extends TechnicianAvailabilityRule {
  /** Motivos dos bloqueios do dia, para exibir quando o recurso está fora. */
  blocked?: UnavailabilityPeriod[];
}

export function resolveTechnicianAvailability(
  technician: SchedulingTechnician, date: string, rules: TechnicianAvailabilityRule[],
  config: OperationalConfig = DEFAULT_OPERATIONAL_CONFIG, options: AvailabilityOptions = {},
): ResolvedAvailability | null {
  const dateBlocks = blocksForResource(technician, date, options.blocks);
  if (!technician.active || dateBlocks.some(item => item.period === 'FULL_DAY')) return null;
  const day = dayOfWeek(date);
  const own = rules.filter(rule => rule.technicianId === technician.id);
  const matching = own.filter(rule => rule.enabled);
  const rule = matching.find(item => item.scope === 'DATE' && item.date === date)
    || matching.find(item => item.scope === 'WEEKLY' && item.dayOfWeek === day);
  // Quem já tem escala semanal só trabalha nos dias habilitados: dia desmarcado não volta ao expediente padrão.
  if (!rule && (options.requireRegisteredSchedule || own.some(item => item.scope === 'WEEKLY'))) return null;
  const baseRule: TechnicianAvailabilityRule = rule || {
    id: `default-${technician.id}-${day}`, technicianId: technician.id, scope: 'WEEKLY', dayOfWeek: day,
    startTime: config.defaultWorkdayStart, endTime: config.defaultWorkdayEnd, enabled: true, breaks: [],
    allowedWindows: config.windows.filter(window => window.acceptsAppointments && !window.isExtra).map(window => window.code),
    preferredRegionIds: technician.preferredRegionIds || [],
  };
  const blockedPeriods = new Set(dateBlocks.filter(item => item.period === 'MORNING' || item.period === 'AFTERNOON').map(item => item.period));
  const blockedWindows = new Set(config.windows.filter(window => blockedPeriods.has(window.period as 'MORNING' | 'AFTERNOON')).map(window => window.code));
  const customBreaks = dateBlocks
    .filter(item => item.period === 'CUSTOM' && item.startTime && item.endTime)
    .map(item => ({ startTime: item.startTime!, endTime: item.endTime!, name: item.reason }));
  return {
    ...baseRule,
    breaks: [...(baseRule.breaks || []), ...customBreaks],
    allowedWindows: (baseRule.allowedWindows || []).filter(code => !blockedWindows.has(code)),
    blocked: dateBlocks,
  };
}

/* ───────────── Cálculo do dia ───────────── */

export interface AvailabilityInput<S extends SchedulingSchedule = SchedulingSchedule> {
  date: string;
  technicians: SchedulingTechnician[];
  schedules: S[];
  availabilityRules?: TechnicianAvailabilityRule[];
  regions?: OperationalRegion[];
  regionPlans?: TechnicianRegionPlan[];
  blocks?: ScheduleBlock[];
  config?: OperationalConfig;
  durationMinutes?: number;
  now?: number;
  requireRegisteredSchedule?: boolean;
}

const regionStatus = (available: number, conditional: boolean): RegionStatus =>
  conditional ? 'CONDITIONAL' : available <= 0 ? 'FULL' : available === 1 ? 'LOW' : 'AVAILABLE';

export function calculateOperationalAvailability<S extends SchedulingSchedule>(input: AvailabilityInput<S>): OperationalAvailabilityResult<S> {
  const config = input.config || DEFAULT_OPERATIONAL_CONFIG;
  const regions = input.regions?.length ? input.regions : [FALLBACK_REGION];
  const duration = Math.max(1, input.durationMinutes || config.slotMinutes || config.defaultServiceDurationMinutes);
  const nowMs = input.now ?? Date.now();
  const schedules = input.schedules
    .filter(item => scheduleDate(item) === input.date && occupiesCapacity(item))
    .map(item => normalizeOperationalSchedule(item, config));
  const resources = operationalResources(input.technicians);
  const resourceRules = input.availabilityRules || [];
  const rules = [...resourceRules];
  const plans = [...(input.regionPlans || [])];
  // Membros herdam a escala e o plano de região da gestora enquanto não tiverem os seus.
  for (const manager of input.technicians.filter(item => item.providerType === 'MANAGEMENT_COMPANY')) {
    for (const member of manager.managedTechnicians || []) {
      const id = managedResourceId(manager.id, member.id);
      if (!rules.some(rule => rule.technicianId === id)) rules.push(...resourceRules.filter(rule => rule.technicianId === manager.id).map(rule => ({ ...rule, technicianId: id })));
      if (!plans.some(plan => plan.technicianId === id)) plans.push(...(input.regionPlans || []).filter(plan => plan.technicianId === manager.id).map(plan => ({ ...plan, technicianId: id })));
    }
  }
  const windowTotals = new Map<string, WindowCapacity>(config.windows.map(window => [window.code, { code: window.code, total: 0, occupied: 0, available: 0, conditional: 0, held: 0 }]));
  const technicians: ResourceAvailability[] = resources.filter(item => item.active).map(technician => {
    const rule = resolveTechnicianAvailability(technician, input.date, rules, config, { requireRegisteredSchedule: input.requireRegisteredSchedule, blocks: input.blocks });
    const assigned = schedules.filter(item => scheduleResourceId(item) === technician.id);
    if (!rule) {
      const reason = blocksForResource(technician, input.date, input.blocks).find(item => item.period === 'FULL_DAY')?.reason;
      return { technicianId: technician.id, technicianName: technician.name, working: false, serviceCount: assigned.length, remainingCapacity: 0, availableIntervals: [], conflicts: [reason || 'Fora da escala'] };
    }
    const start = timeToMinutes(rule.startTime), end = timeToMinutes(rule.endTime);
    const dailyCapacity = Math.max(1, Number(technician.dailyCapacity || config.defaultDailyCapacity));
    let remainingDailyCapacity = Math.max(0, dailyCapacity - assigned.length);
    const hardBlocks: Interval[] = [
      ...rule.breaks.map(item => ({ start: timeToMinutes(item.startTime), end: timeToMinutes(item.endTime) })),
      ...config.windows.filter(item => item.enabled && item.isBreak).map(item => ({ start: timeToMinutes(item.startTime), end: timeToMinutes(item.endTime) })),
      ...assigned.flatMap(item => {
        const serviceStart = timeToMinutes(scheduleTime(item));
        const travel = Math.max(0, Number(item.operationalValidation?.previousTravelMinutes || 0));
        return [
          ...(travel ? [{ start: serviceStart - travel, end: serviceStart }] : []),
          { start: serviceStart, end: serviceStart + scheduleDuration(item, config) },
        ];
      }),
    ];
    let free = subtractIntervals([{ start, end }], hardBlocks);
    const availableIntervals: AvailableInterval[] = [];
    const slots: OperationalSlot[] = [];
    // Uma vaga por técnico × janela, sempre dentro da janela e sem sobrepor a vaga anterior.
    for (const window of config.windows.filter(item => item.enabled && item.acceptsAppointments)) {
      const bucket = windowTotals.get(window.code)!;
      const ws = timeToMinutes(window.startTime), we = timeToMinutes(window.endTime);
      const allowed = rule.allowedWindows.includes(window.code);
      const inWindow = assigned.filter(item => windowForMinute(timeToMinutes(scheduleTime(item)), config)?.code === window.code);
      const held = inWindow.filter(item => canonicalScheduleStatus(item) === 'PRE_RESERVA').length;
      if (allowed) { bucket.occupied += inWindow.length; bucket.total += inWindow.length; bucket.held += held; }
      let slotStart: number | null = null;
      if (allowed && remainingDailyCapacity > 0) {
        const windowEnd = Math.max(we, ws + duration);
        for (const interval of free) {
          const candidateStart = Math.max(interval.start, ws);
          if (candidateStart + duration <= Math.min(interval.end, windowEnd)) { slotStart = candidateStart; break; }
        }
      }
      if (slotStart !== null) {
        const plan = plans.find(item => item.technicianId === technician.id && item.date === input.date && item.windowCode === window.code);
        const risk: OperationalRisk = plan?.status === 'CONDITIONAL' ? 'CONDITIONAL' : 'VIABLE';
        bucket.total += 1; bucket.available += 1;
        if (risk === 'CONDITIONAL') bucket.conditional += 1;
        availableIntervals.push({ start: minutesToTime(slotStart), end: minutesToTime(slotStart + duration), windowCode: window.code, risk });
        slots.push({ windowCode: window.code, start: minutesToTime(slotStart), end: minutesToTime(slotStart + duration), status: 'FREE', risk });
        free = subtractIntervals(free, [{ start: slotStart, end: slotStart + duration }]);
        remainingDailyCapacity -= 1;
      } else {
        slots.push({ windowCode: window.code, start: window.startTime, end: minutesToTime(ws + duration), status: inWindow.length ? (held === inWindow.length ? 'HELD' : 'BOOKED') : 'BLOCKED' });
      }
    }
    return { technicianId: technician.id, technicianName: technician.name, working: true, serviceCount: assigned.length, remainingCapacity: availableIntervals.length, availableIntervals, slots, conflicts: [] };
  });

  // Solicitações do consultor ainda sem técnico seguram uma vaga da janela até serem atribuídas.
  const poolHolds = schedules.filter(item => !item.technicianId && !item.managedTechnicianId && item.isRemoteLocation !== false
    && POOL_HOLD_STATUSES.has(canonicalScheduleStatus(item))
    && !(canonicalScheduleStatus(item) === 'PRE_RESERVA' && Number(item.preReservationExpiresAt || 0) > 0 && Number(item.preReservationExpiresAt) <= nowMs));
  for (const hold of poolHolds) {
    const bucket = windowTotals.get(windowForMinute(timeToMinutes(scheduleTime(hold)), config)?.code || '');
    if (!bucket) continue;
    if (bucket.available > 0) { bucket.available -= 1; bucket.conditional = Math.min(bucket.conditional, bucket.available); } else bucket.total += 1;
    bucket.occupied += 1; bucket.held += 1;
  }
  const windows = [...windowTotals.values()];

  // Visão por gestora: serviços sem membro definido abatem o orçamento da equipe, nunca a agenda de um membro qualquer.
  const managedTechnicians: ResourceAvailability[] = [];
  const providerTechnicians = input.technicians.filter(item => item.active).map(manager => {
    if (manager.providerType !== 'MANAGEMENT_COMPANY' || !manager.managedTechnicians?.length) return technicians.find(item => item.technicianId === manager.id);
    const members = manager.managedTechnicians.flatMap(member => {
      const availability = technicians.find(item => item.technicianId === managedResourceId(manager.id, member.id));
      if (!availability) return [];
      managedTechnicians.push({ ...availability, managerId: manager.id, managedTechnicianId: member.id });
      return [availability];
    });
    const memberIds = new Set(members.map(item => item.technicianId));
    const pending = schedules.filter(item => item.technicianId === manager.id && !memberIds.has(scheduleResourceId(item)));
    const teamSlots = new Map(config.windows.map(window => [window.code, members.reduce((sum, item) => sum + item.availableIntervals.filter(interval => interval.windowCode === window.code).length, 0)]));
    for (const service of pending) {
      const bucket = windowTotals.get(windowForMinute(timeToMinutes(scheduleTime(service)), config)?.code || '');
      const deductionCode = bucket && (teamSlots.get(bucket.code) || 0) > 0 ? bucket.code : [...teamSlots].find(([, count]) => count > 0)?.[0];
      if (deductionCode) {
        const deduction = windowTotals.get(deductionCode)!;
        teamSlots.set(deductionCode, teamSlots.get(deductionCode)! - 1);
        deduction.available -= 1; deduction.total -= 1; deduction.conditional = Math.min(deduction.conditional, deduction.available);
      }
      if (bucket) { bucket.occupied += 1; bucket.total += 1; }
    }
    const summary: ResourceAvailability = {
      technicianId: manager.id, technicianName: manager.companyName || manager.name,
      working: members.some(item => item.working), serviceCount: schedules.filter(item => item.technicianId === manager.id).length,
      remainingCapacity: Math.max(0, members.reduce((sum, item) => sum + item.remainingCapacity, 0) - pending.length),
      availableIntervals: members.flatMap(item => item.availableIntervals), conflicts: members.flatMap(item => item.conflicts),
    };
    return summary;
  }).filter((item): item is ResourceAvailability => Boolean(item));

  const periodBase = (): PeriodCapacity => ({ total: 0, occupied: 0, available: 0 });
  const periods = { MORNING: periodBase(), AFTERNOON: periodBase(), NIGHT: periodBase() };
  for (const item of windows) {
    const period = config.windows.find(window => window.code === item.code)?.period;
    if (period && period !== 'INTERVAL') {
      periods[period].total += item.total; periods[period].occupied += item.occupied; periods[period].available += item.available;
    }
  }

  // Regiões do mesmo grupo viram um só cartão; o recurso conta se atende QUALQUER região do grupo.
  const groups = new Map<string, OperationalRegion[]>();
  for (const region of regions.filter(item => item.enabled)) {
    const key = region.groupName || region.name;
    groups.set(key, [...(groups.get(key) || []), region]);
  }
  const regionCapacity: RegionCapacity[] = [...groups].map(([regionName, members]) => {
    const ids = new Set(members.map(item => item.id));
    return {
      regionId: members[0].id, regionIds: members.map(item => item.id), regionName,
      windows: windows.map(window => {
        let available = 0, conditional = false;
        technicians.forEach(techAvailability => {
          const technician = resources.find(item => item.id === techAvailability.technicianId);
          const plan = plans.find(item => item.technicianId === techAvailability.technicianId && item.date === input.date && item.windowCode === window.code);
          const allowedRegions = technician?.allowedRegionIds || [];
          const compatible = plan ? ids.has(plan.regionId) && plan.status !== 'RETURN' : !allowedRegions.length || allowedRegions.some(id => ids.has(id));
          if (!compatible) return;
          const count = techAvailability.availableIntervals.filter(interval => interval.windowCode === window.code).length;
          available += count;
          if (count && plan?.status === 'CONDITIONAL') conditional = true;
        });
        available = Math.min(available, window.available);
        return { code: window.code, available, status: regionStatus(available, conditional) };
      }),
    };
  });

  return {
    date: input.date, config, technicians: providerTechnicians, managedTechnicians, schedules, regions,
    capacity: {
      total: windows.reduce((sum, item) => sum + item.total, 0),
      occupied: windows.reduce((sum, item) => sum + item.occupied, 0),
      available: windows.reduce((sum, item) => sum + item.available, 0),
      atRisk: windows.reduce((sum, item) => sum + item.conditional, 0),
    },
    periods, windows, regionCapacity,
  };
}

/** Vagas cujo início já passou deixam de ser oferecidas e viram `PAST` na grade. */
export function markPastSlotsUnavailable<S extends SchedulingSchedule>(availability: OperationalAvailabilityResult<S>, nowMinute: number): OperationalAvailabilityResult<S> {
  const removed = new Map<string, number>();
  const clean = (item: ResourceAvailability, count: boolean): ResourceAvailability => {
    const past = item.availableIntervals.filter(interval => timeToMinutes(interval.start) < nowMinute);
    if (!past.length) return item;
    if (count) past.forEach(interval => removed.set(interval.windowCode, (removed.get(interval.windowCode) || 0) + 1));
    return {
      ...item,
      availableIntervals: item.availableIntervals.filter(interval => timeToMinutes(interval.start) >= nowMinute),
      slots: item.slots?.map(slot => slot.status === 'FREE' && timeToMinutes(slot.start) < nowMinute ? { ...slot, status: 'PAST' as const } : slot),
      remainingCapacity: Math.max(0, item.remainingCapacity - past.length),
    };
  };
  const technicians = availability.technicians.map(item => clean(item, !availability.managedTechnicians.length));
  const managedTechnicians = availability.managedTechnicians.map(item => clean(item, true));
  if (!removed.size) return availability;
  const windows = availability.windows.map(window => {
    const count = removed.get(window.code) || 0;
    const available = Math.max(0, window.available - count);
    return { ...window, available, total: Math.max(window.occupied, window.total - count), conditional: Math.min(window.conditional, available) };
  });
  const periods = { MORNING: { ...availability.periods.MORNING }, AFTERNOON: { ...availability.periods.AFTERNOON }, NIGHT: { ...availability.periods.NIGHT } };
  for (const [code, count] of removed) {
    const period = availability.config.windows.find(window => window.code === code)?.period;
    if (period && period !== 'INTERVAL') {
      periods[period].available = Math.max(0, periods[period].available - count);
      periods[period].total = Math.max(periods[period].occupied, periods[period].total - count);
    }
  }
  return {
    ...availability, technicians, managedTechnicians, windows, periods,
    capacity: {
      ...availability.capacity,
      total: windows.reduce((sum, item) => sum + item.total, 0),
      available: windows.reduce((sum, item) => sum + item.available, 0),
      atRisk: windows.reduce((sum, item) => sum + item.conditional, 0),
    },
    regionCapacity: availability.regionCapacity.map(region => ({
      ...region,
      windows: region.windows.map(item => {
        const window = windows.find(entry => entry.code === item.code);
        const available = Math.min(item.available, window?.available ?? item.available);
        return { ...item, available, status: regionStatus(available, item.status === 'CONDITIONAL' && available > 0) };
      }),
    })),
  };
}

/** Posição e altura de um bloco na linha do tempo. */
export function timelineGeometry(startTime: string, durationMinutes: number, timelineStart: string, pixelsPerMinute: number) {
  return { top: (timeToMinutes(startTime) - timeToMinutes(timelineStart)) * pixelsPerMinute, height: Math.max(1, durationMinutes * pixelsPerMinute) };
}
