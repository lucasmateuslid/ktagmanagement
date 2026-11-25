import { blocksForResource, calculateOperationalAvailability, resolveTechnicianAvailability, scheduleDate, scheduleDuration, scheduleTime, windowForMinute } from './availability';
import { CONFLICT_REASON_OVERLAP, CONFLICT_REASON_TIGHT, CONFLICT_REASON_TRAVEL } from './conflicts';
import { operationalResources, scheduleResourceId } from './managed';
import { occupiesCapacity } from './status';
import { minutesToTime, timeToMinutes, zonedTimeToMs } from './time';
import type {
  OperationalConfig, OperationalRegion, OperationalRisk, ScheduleBlock, SchedulingSchedule, SchedulingTechnician,
  TechnicianAvailabilityRule, TechnicianRegionPlan,
} from './types';

/** Motivos fixos: o servidor decide o código do erro (vaga tomada x exige sobrescrita) a partir deles. */
export const COMMIT_REASON_NO_SLOT = 'Sem vaga na janela';
export const COMMIT_REASON_CAPACITY = 'Capacidade diária do recurso esgotada';
export const COMMIT_REASON_NO_WINDOW = 'Horário fora das janelas operacionais';
export const COMMIT_REASON_RESOURCE_MISSING = 'Recurso não encontrado';
export const COMMIT_REASON_PAST = 'Horário já passou';
export const COMMIT_REASON_CROSS_MIDNIGHT = 'O serviço ultrapassa o fim do dia';

export interface CommitInput {
  /** Serviço que está sendo (re)agendado. Ele mesmo nunca conta na ocupação. */
  schedule: SchedulingSchedule;
  /** Técnico, ou `manager:{gestora}:{membro}`. */
  resourceId: string;
  date: string;
  time: string;
  durationMinutes?: number;
  technicians: SchedulingTechnician[];
  /** Serviços do dia (e, no mínimo, do recurso). Podem incluir outros dias: são filtrados. */
  schedules: SchedulingSchedule[];
  rules: TechnicianAvailabilityRule[];
  regions: OperationalRegion[];
  plans: TechnicianRegionPlan[];
  blocks: ScheduleBlock[];
  config: OperationalConfig;
  now: number;
  /** Região do endereço do serviço (opcional): habilita a checagem de área e de plano. */
  regionId?: string;
}

export interface CommitDecision {
  /** false = inviável (precisa de sobrescrita para gravar). ATENÇÃO e CONDICIONAL ficam `ok`. */
  ok: boolean;
  risk: OperationalRisk;
  reasons: string[];
  windowCode?: string;
  startTime: string;
  endTime: string;
  needsOverride: boolean;
  needsConditionalConfirm: boolean;
}

const SEVERITY: Record<OperationalRisk, number> = { VIABLE: 0, ATTENTION: 1, CONDITIONAL: 2, UNFEASIBLE: 3 };

/** Ids de regiões que o motor trata como a mesma (mesmo `groupName`, ou o próprio nome). */
function regionGroup(regionId: string, regions: OperationalRegion[]): Set<string> {
  const region = regions.find(item => item.id === regionId);
  if (!region) return new Set([regionId]);
  const key = region.groupName || region.name;
  return new Set(regions.filter(item => (item.groupName || item.name) === key).map(item => item.id));
}

/**
 * Decide, sem tocar em banco, se um serviço pode ser gravado em um recurso/data/hora.
 * A ordem de gravidade segue o motor: INVIÁVEL > CONDICIONAL > ATENÇÃO > VIÁVEL.
 */
export function evaluateCommit(input: CommitInput): CommitDecision {
  const { schedule, resourceId, date, time, config } = input;
  const duration = Math.max(1, Math.round(input.durationMinutes ?? scheduleDuration(schedule, config)));
  const start = timeToMinutes(time);
  const end = start + duration;
  const reasons: string[] = [];
  let risk: OperationalRisk = 'VIABLE';
  const raise = (next: OperationalRisk, reason: string) => {
    if (!reasons.includes(reason)) reasons.push(reason);
    if (SEVERITY[next] > SEVERITY[risk]) risk = next;
  };
  const window = windowForMinute(start, config);
  const base = { startTime: minutesToTime(start), endTime: minutesToTime(end), windowCode: window?.code };
  const finish = (): CommitDecision => ({
    ok: risk !== 'UNFEASIBLE', risk, reasons, ...base,
    needsOverride: risk === 'UNFEASIBLE', needsConditionalConfirm: risk === 'CONDITIONAL',
  });

  const expanded = operationalResources(input.technicians);
  // Gestora sem membro escolhido é um recurso de equipe (a própria gestora).
  const resource = expanded.find(item => item.id === resourceId) || input.technicians.find(item => item.id === resourceId);
  if (!resource) { raise('UNFEASIBLE', COMMIT_REASON_RESOURCE_MISSING); return finish(); }
  if (end >= 1440) raise('UNFEASIBLE', COMMIT_REASON_CROSS_MIDNIGHT);
  if (zonedTimeToMs(date, time, config.timezone) < input.now) raise('ATTENTION', COMMIT_REASON_PAST);

  const others = input.schedules.filter(item => item.id !== schedule.id
    && scheduleResourceId(item) === resourceId && scheduleDate(item) === date && occupiesCapacity(item));

  // Sobreposição direta e deslocamento que o serviço seguinte exige antes de começar.
  for (const other of others) {
    const otherStart = timeToMinutes(scheduleTime(other));
    const otherEnd = otherStart + scheduleDuration(other, config);
    if (start < otherEnd && end > otherStart) { raise('UNFEASIBLE', CONFLICT_REASON_OVERLAP); continue; }
    const travel = Math.max(0, Number(other.operationalValidation?.previousTravelMinutes || 0));
    if (travel && end <= otherStart && end > otherStart - travel) raise('UNFEASIBLE', CONFLICT_REASON_TRAVEL);
  }

  // Folga em relação ao serviço anterior (só quando o deslocamento do próprio serviço é conhecido).
  const ownTravel = Math.max(0, Number(schedule.operationalValidation?.previousTravelMinutes || 0));
  if (ownTravel) {
    const previousEnd = Math.max(-1, ...others.map(item => timeToMinutes(scheduleTime(item)) + scheduleDuration(item, config)).filter(value => value <= start));
    if (previousEnd >= 0) {
      const slack = start - previousEnd - ownTravel;
      if (slack < 0) raise('UNFEASIBLE', CONFLICT_REASON_TRAVEL);
      else if (slack < config.attentionSlackMinutes) raise('ATTENTION', CONFLICT_REASON_TIGHT);
    }
  }

  if (!window) { raise('UNFEASIBLE', COMMIT_REASON_NO_WINDOW); return finish(); }
  if (!window.acceptsAppointments) raise('UNFEASIBLE', `A janela ${window.name} não aceita agendamentos`);

  // Escala e bloqueios do recurso (membros herdam a escala e o plano da gestora).
  const ownRules = input.rules.filter(rule => rule.technicianId === resource.id);
  const rules = ownRules.length || !resource.managerId
    ? input.rules
    : [...input.rules, ...input.rules.filter(rule => rule.technicianId === resource.managerId).map(rule => ({ ...rule, technicianId: resource.id }))];
  const rule = resolveTechnicianAvailability(resource, date, rules, config, { blocks: input.blocks });
  if (!resource.active) raise('ATTENTION', 'Recurso inativo');
  if (!rule) {
    if (resource.active) {
      const fullDay = blocksForResource(resource, date, input.blocks).find(block => block.period === 'FULL_DAY');
      raise('ATTENTION', fullDay ? `Bloqueio de dia inteiro${fullDay.reason ? `: ${fullDay.reason}` : ''}` : 'Recurso fora da escala neste dia');
    }
  } else {
    if (start < timeToMinutes(rule.startTime) || end > timeToMinutes(rule.endTime)) raise('ATTENTION', 'Fora do horário de trabalho do recurso');
    for (const item of rule.breaks) {
      if (start < timeToMinutes(item.endTime) && end > timeToMinutes(item.startTime)) raise('ATTENTION', `Horário bloqueado${item.name ? `: ${item.name}` : ''}`);
    }
    const periodBlock = (rule.blocked || []).find(block => (block.period === 'MORNING' || block.period === 'AFTERNOON') && block.period === window.period);
    if (periodBlock) raise('ATTENTION', `Período bloqueado${periodBlock.reason ? `: ${periodBlock.reason}` : ''}`);
    else if (!rule.allowedWindows.includes(window.code)) raise('ATTENTION', `Janela ${window.name} fora da escala do recurso`);
  }

  // Vaga: o motor oferece uma vaga por recurso × janela; se ela cobre o horário, está confirmado.
  let covered = false;
  if (expanded.some(item => item.id === resourceId) && resource.active) {
    const availability = calculateOperationalAvailability({
      date, technicians: input.technicians, schedules: input.schedules.filter(item => item.id !== schedule.id),
      availabilityRules: input.rules, regions: input.regions, regionPlans: input.plans, blocks: input.blocks,
      config, durationMinutes: duration, now: input.now,
    });
    const own = [...availability.managedTechnicians, ...availability.technicians].find(item => item.technicianId === resourceId);
    covered = Boolean(own?.availableIntervals.some(interval => timeToMinutes(interval.start) <= start && end <= timeToMinutes(interval.end)));
  }
  if (!covered && window.acceptsAppointments) {
    const windowEnd = Math.max(timeToMinutes(window.endTime), timeToMinutes(window.startTime) + duration);
    const capacity = Math.max(1, Number(resource.dailyCapacity || config.defaultDailyCapacity));
    if (end > windowEnd) raise('UNFEASIBLE', COMMIT_REASON_NO_SLOT);
    else if (others.length >= capacity) raise('UNFEASIBLE', COMMIT_REASON_CAPACITY);
  }

  // Plano de região do dia (CONDICIONAL pede confirmação; região diferente do plano vira atenção).
  const planOwner = (id: string) => input.plans.find(plan => plan.technicianId === id && plan.date === date && plan.windowCode === window.code);
  const plan = planOwner(resource.id) || (resource.managerId ? planOwner(resource.managerId) : undefined);
  if (plan?.status === 'CONDITIONAL') raise('CONDITIONAL', 'Vaga condicional pelo plano de regiões do dia');
  if (input.regionId) {
    const compatible = regionGroup(input.regionId, input.regions);
    if (plan) {
      if (plan.status === 'RETURN' || !compatible.has(plan.regionId)) raise('ATTENTION', 'Região diferente do plano do recurso neste período');
    } else if (resource.allowedRegionIds?.length && !resource.allowedRegionIds.some(id => compatible.has(id))) {
      raise('ATTENTION', 'Região fora da área de atendimento do recurso');
    }
  }
  return finish();
}
