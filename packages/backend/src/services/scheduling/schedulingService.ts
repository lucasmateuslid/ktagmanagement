import { FieldValue, type Query } from 'firebase-admin/firestore';
import {
  FALLBACK_REGION, calculateOperationalAvailability, detectDayConflicts, evaluateCommit, isTerminalStatus, markPastSlotsUnavailable,
  resolveOperationalConfig, resolveOperationalRegion, scheduleDate, validateManagedAssignment, zonedNow,
  type DayConflict, type OperationalAvailabilityResult, type OperationalConfig, type OperationalRegion, type ScheduleBlock,
  type SchedulingSchedule, type SchedulingTechnician, type TechnicianAvailabilityRule, type TechnicianRegionPlan,
} from '@ktag/shared';
import { adminDb } from '../firebaseAdmin.js';
import { postgres } from '../postgres.js';
import { decryptTenantValue } from '../vehicleSearch.js';
import {
  HttpError, clampSalesDays, commitRefusalCode, compactDate, daysInclusive, formatOsNumber, listDates, salesStatus, sanitizeOsPrefix, schedulesForScope,
  techniciansForScope, toScheduleView, toTechnician, type AvailabilityScope,
} from './schedulingRules.js';

const path = (tenantId: string, name: string) => `tenants/${tenantId}/${name}`;

/* ───────────── Carregamento ───────────── */

export interface StaticContext {
  config: OperationalConfig;
  regions: OperationalRegion[];
  technicians: Array<SchedulingTechnician & Record<string, any>>;
  rules: TechnicianAvailabilityRule[];
}

export interface RangeContext extends StaticContext {
  schedules: SchedulingSchedule[];
  plans: TechnicianRegionPlan[];
  blocks: ScheduleBlock[];
}

export async function loadConfig(tenantId: string): Promise<OperationalConfig> {
  const snap = await adminDb.doc(`${path(tenantId, 'schedule_config')}/main`).get();
  return resolveOperationalConfig(snap.exists ? (snap.data() as Partial<OperationalConfig>) : null);
}

const normalizeRegion = (id: string, data: Record<string, any>): OperationalRegion =>
  ({ ...data, id, name: String(data.name || id), priority: Number(data.priority || 0), enabled: data.enabled !== false } as OperationalRegion);
const normalizeRule = (id: string, data: Record<string, any>): TechnicianAvailabilityRule =>
  ({ ...data, id, enabled: data.enabled !== false, breaks: Array.isArray(data.breaks) ? data.breaks : [], allowedWindows: Array.isArray(data.allowedWindows) ? data.allowedWindows : [] } as TechnicianAvailabilityRule);

export async function loadStaticContext(tenantId: string): Promise<StaticContext> {
  const [config, regions, technicians, rules] = await Promise.all([
    loadConfig(tenantId),
    adminDb.collection(path(tenantId, 'schedule_regions')).get(),
    adminDb.collection(path(tenantId, 'technicians')).get(),
    adminDb.collection(path(tenantId, 'technician_availability')).get(),
  ]);
  return {
    config,
    regions: regions.docs.map(doc => normalizeRegion(doc.id, doc.data())),
    technicians: technicians.docs.map(doc => toTechnician(doc.id, doc.data())),
    rules: rules.docs.map(doc => normalizeRule(doc.id, doc.data())),
  };
}

const dateRange = (collection: string, tenantId: string, field: string, from: string, to: string): Query =>
  from === to
    ? adminDb.collection(path(tenantId, collection)).where(field, '==', from)
    : adminDb.collection(path(tenantId, collection)).where(field, '>=', from).where(field, '<=', to);

/** Serviços cuja data efetiva (confirmada, senão a preferida) cai no período. */
export async function loadSchedulesInRange(tenantId: string, from: string, to: string): Promise<SchedulingSchedule[]> {
  const [confirmed, preferred] = await Promise.all([
    dateRange('schedules', tenantId, 'confirmedDate', from, to).get(),
    dateRange('schedules', tenantId, 'preferredDate', from, to).get(),
  ]);
  const byId = new Map<string, SchedulingSchedule>();
  for (const doc of [...confirmed.docs, ...preferred.docs]) if (!byId.has(doc.id)) byId.set(doc.id, toScheduleView(doc.id, doc.data()));
  return [...byId.values()].filter(item => { const date = scheduleDate(item); return Boolean(date && date >= from && date <= to); });
}

export async function loadRangeContext(tenantId: string, from: string, to: string): Promise<RangeContext> {
  const [base, schedules, plans, blocks] = await Promise.all([
    loadStaticContext(tenantId),
    loadSchedulesInRange(tenantId, from, to),
    dateRange('region_plans', tenantId, 'date', from, to).get(),
    dateRange('schedule_blocks', tenantId, 'date', from, to).get(),
  ]);
  return {
    ...base, schedules,
    plans: plans.docs.map(doc => ({ ...doc.data() } as TechnicianRegionPlan)),
    blocks: blocks.docs.map(doc => ({ ...doc.data(), id: doc.id } as ScheduleBlock)),
  };
}

/* ───────────── Disponibilidade ───────────── */

export interface DayOptions { scope: AvailabilityScope; managerId?: string; durationMinutes?: number; requireRegisteredSchedule?: boolean; now?: number }

export function computeDay(context: RangeContext, date: string, options: DayOptions): { availability: OperationalAvailabilityResult; conflicts: Record<string, DayConflict> } {
  const now = options.now ?? Date.now();
  const scoped = techniciansForScope(context.technicians, options.scope, options.managerId);
  const schedules = schedulesForScope(context.schedules.filter(item => scheduleDate(item) === date), scoped, options.scope);
  let availability = calculateOperationalAvailability({
    date, technicians: scoped, schedules, availabilityRules: context.rules, regions: context.regions, regionPlans: context.plans,
    blocks: context.blocks, config: context.config, durationMinutes: options.durationMinutes, now,
    requireRegisteredSchedule: options.requireRegisteredSchedule,
  });
  const today = zonedNow(now, context.config.timezone);
  if (date === today.date) availability = markPastSlotsUnavailable(availability, today.minute);
  else if (date < today.date) availability = markPastSlotsUnavailable(availability, 24 * 60);
  const conflicts = detectDayConflicts(schedules.filter(item => item.technicianId), { config: context.config });
  return { availability, conflicts: Object.fromEntries(conflicts) };
}

export async function getDayAvailability(tenantId: string, date: string, options: DayOptions) {
  return computeDay(await loadRangeContext(tenantId, date, date), date, options);
}

export async function getAvailabilityRange(tenantId: string, from: string, to: string, options: DayOptions) {
  const context = await loadRangeContext(tenantId, from, to);
  const dates = listDates(from, daysInclusive(from, to));
  return dates.map(date => {
    const { availability } = computeDay(context, date, options);
    return { date, capacity: availability.capacity, periods: availability.periods };
  });
}

export interface SalesInput { date?: string; days?: unknown; durationMinutes?: number; lat?: number; lng?: number }

export async function getSalesAvailability(tenantId: string, input: SalesInput) {
  const base = await loadStaticContext(tenantId);
  const now = Date.now();
  const today = zonedNow(now, base.config.timezone).date;
  const first = input.date && input.date > today ? input.date : today;
  const count = clampSalesDays(input.days, base.config);
  const dates = listDates(first, count);
  const context = await loadRangeContext(tenantId, dates[0], dates[dates.length - 1]);
  const hasPoint = input.lat !== undefined && input.lng !== undefined;
  const region = hasPoint ? resolveOperationalRegion(input.lat!, input.lng!, context.regions.length ? context.regions : [FALLBACK_REGION]) : undefined;
  const offered = context.config.windows.filter(window => window.enabled && window.acceptsAppointments);
  let nextAvailable: { date: string; windowCode: string; windowName: string; startTime: string } | null = null;
  const days = dates.map(date => {
    const { availability } = computeDay(context, date, { scope: 'home', durationMinutes: input.durationMinutes, requireRegisteredSchedule: true, now });
    const group = region ? availability.regionCapacity.find(item => item.regionIds.includes(region.id)) : undefined;
    const windows = offered.map(window => {
      if (group) {
        const item = group.windows.find(entry => entry.code === window.code);
        return { code: window.code, name: window.name, startTime: window.startTime, endTime: window.endTime, period: window.period, extra: window.isExtra, available: item?.available ?? 0, status: item?.status ?? 'FULL' };
      }
      const item = availability.windows.find(entry => entry.code === window.code);
      return { code: window.code, name: window.name, startTime: window.startTime, endTime: window.endTime, period: window.period, extra: window.isExtra, available: item?.available ?? 0, status: salesStatus(item?.available ?? 0, item?.conditional ?? 0) };
    });
    const free = windows.find(window => window.available > 0);
    if (free && !nextAvailable) nextAvailable = { date, windowCode: free.code, windowName: free.name, startTime: free.startTime };
    return { date, available: Boolean(free), capacity: availability.capacity, windows };
  });
  return {
    timezone: context.config.timezone,
    region: region ? { id: region.id, name: region.name, groupName: region.groupName } : undefined,
    days, nextAvailable,
  };
}

/* ───────────── Pessoas e permissões ───────────── */

export interface Actor { uid: string; name: string; role: string; isAdmin: boolean; canOverride: boolean }

export async function memberProfile(tenantId: string, uid: string): Promise<{ name: string; role: string; status: string } | null> {
  let data: Record<string, any> | null;
  if (process.env.AUTHZ_STORE === 'postgres') {
    const result = await postgres().query<{ payload: Record<string, any> }>('SELECT payload FROM tenant_users WHERE tenant_id = $1 AND uid = $2', [tenantId, uid]);
    data = result.rows[0]?.payload || null;
  } else {
    const snap = await adminDb.doc(`${path(tenantId, 'users')}/${uid}`).get();
    data = snap.exists ? snap.data() || {} : null;
  }
  if (!data) return null;
  // O nome do membro é guardado cifrado por empresa (como em clientes e veículos).
  const name = decryptTenantValue(tenantId, data.name) || decryptTenantValue(tenantId, data.displayName) || String(data.email || '') || 'Usuário';
  return { name, role: String(data.role || ''), status: String(data.status || '') };
}

export async function resolveActor(tenantId: string, user: { uid: string; role: string; globalAdmin: boolean }, canOverride: boolean): Promise<Actor> {
  let name = 'Usuário';
  try { name = (await memberProfile(tenantId, user.uid))?.name || name; } catch { /* o nome é opcional */ }
  return { uid: user.uid, name, role: user.role, isAdmin: user.globalAdmin || user.role === 'admin', canOverride: user.globalAdmin || user.role === 'admin' || canOverride };
}

/* ───────────── Reserva atômica ───────────── */

export interface CommitRequest {
  technicianId: string;
  managedTechnicianId?: string;
  resourceId: string;
  date: string;
  time: string;
  durationMinutes?: number;
  overrideReason?: string;
  confirmConditional: boolean;
}

const OPEN_FOR_CONFIRMATION = new Set(['Solicitada', 'Em análise', 'Em orçamento', 'Autorizada']);
const formatBrDate = (date: string) => date.split('-').reverse().join('/');
const historyEvent = (action: string, actor: Actor, status: string, details: string, now: number) => ({ action, actionBy: actor.name, timestamp: now, statusSnapshot: status, details });

export async function commitSchedule(tenantId: string, scheduleId: string, request: CommitRequest, actor: Actor) {
  const scheduleRef = adminDb.doc(`${path(tenantId, 'schedules')}/${scheduleId}`);
  const technicianSnap = await adminDb.doc(`${path(tenantId, 'technicians')}/${request.technicianId}`).get();
  if (!technicianSnap.exists) throw new HttpError(404, 'Técnico não encontrado.', 'TECHNICIAN_NOT_FOUND');
  const technician = toTechnician(technicianSnap.id, technicianSnap.data() || {});
  let memberName: string | undefined;
  if (request.managedTechnicianId) {
    try { validateManagedAssignment({ technicianId: technician.id, managedTechnicianId: request.managedTechnicianId }, technician); }
    catch { throw new HttpError(422, 'O membro informado não pertence a esta gestora ou está inativo.', 'MANAGED_TECHNICIAN_NOT_ELIGIBLE'); }
    memberName = technician.managedTechnicians?.find(item => item.id === request.managedTechnicianId)?.name;
  }
  const config = await loadConfig(tenantId);
  const owners = [...new Set([request.resourceId, request.technicianId])];
  const [regionDocs, ruleDocs, planDocs, blockDocs] = await Promise.all([
    adminDb.collection(path(tenantId, 'schedule_regions')).get(),
    adminDb.collection(path(tenantId, 'technician_availability')).where('technicianId', 'in', owners).get(),
    adminDb.collection(path(tenantId, 'region_plans')).where('date', '==', request.date).get(),
    adminDb.collection(path(tenantId, 'schedule_blocks')).where('date', '==', request.date).get(),
  ]);
  const regions = regionDocs.docs.map(doc => normalizeRegion(doc.id, doc.data()));
  const rules = ruleDocs.docs.map(doc => normalizeRule(doc.id, doc.data()));
  const plans = planDocs.docs.map(doc => ({ ...doc.data() } as TechnicianRegionPlan));
  const blocks = blockDocs.docs.map(doc => ({ ...doc.data(), id: doc.id } as ScheduleBlock));
  const lockRef = adminDb.doc(`${path(tenantId, 'schedule_day_locks')}/${request.date}_${request.resourceId}`);

  return adminDb.runTransaction(async tx => {
    const [scheduleSnap, lockSnap, confirmedSnap, preferredSnap] = await Promise.all([
      tx.get(scheduleRef), tx.get(lockRef),
      tx.get(adminDb.collection(path(tenantId, 'schedules')).where('confirmedDate', '==', request.date).where('technicianId', '==', request.technicianId)),
      tx.get(adminDb.collection(path(tenantId, 'schedules')).where('preferredDate', '==', request.date).where('technicianId', '==', request.technicianId)),
    ]);
    if (!scheduleSnap.exists) throw new HttpError(404, 'Agendamento não encontrado.', 'SCHEDULE_NOT_FOUND');
    const current = scheduleSnap.data() || {};
    const currentView = toScheduleView(scheduleSnap.id, current);
    if (isTerminalStatus(currentView)) throw new HttpError(409, 'Este agendamento já foi encerrado e não pode ser reagendado.', 'SCHEDULE_CLOSED');

    const sameDay = new Map<string, SchedulingSchedule>();
    for (const doc of [...confirmedSnap.docs, ...preferredSnap.docs]) if (!sameDay.has(doc.id)) sameDay.set(doc.id, toScheduleView(doc.id, doc.data()));
    const lat = Number(current.locationLat), lng = Number(current.locationLng);
    const point = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0) ? { lat, lng } : null;
    const region = point ? resolveOperationalRegion(point.lat, point.lng, regions.length ? regions : [FALLBACK_REGION]) : undefined;
    const now = Date.now();
    const decision = evaluateCommit({
      schedule: currentView, resourceId: request.resourceId, date: request.date, time: request.time, durationMinutes: request.durationMinutes,
      technicians: [technician], schedules: [...sameDay.values()], rules, regions, plans, blocks, config, now, regionId: region?.id,
    });

    if (decision.needsOverride) {
      if (!request.overrideReason) {
        throw new HttpError(409, `Reserva inviável: ${decision.reasons.join('; ')}.`, commitRefusalCode(decision), { risk: decision.risk, reasons: decision.reasons, canOverride: actor.canOverride });
      }
      if (!actor.canOverride) throw new HttpError(403, 'Você não tem permissão para sobrescrever conflitos da agenda.', 'OVERRIDE_FORBIDDEN');
    }
    if (decision.needsConditionalConfirm && !request.confirmConditional) {
      throw new HttpError(409, `Vaga condicional: ${decision.reasons.join('; ')}. Confirme para prosseguir.`, 'CONDITIONAL_CONFIRM_REQUIRED', { risk: decision.risk, reasons: decision.reasons });
    }

    const duration = request.durationMinutes ?? Number(current.estimatedServiceDurationMinutes || config.defaultServiceDurationMinutes);
    const rescheduled = Boolean(current.confirmedDate);
    const nextStatus = OPEN_FOR_CONFIRMATION.has(currentView.status) ? 'Confirmada' : currentView.status;
    const version = Math.max(0, Number(current.version || 0)) + 1;
    const operationalValidation = {
      ...(current.operationalValidation || {}), risk: decision.risk, reasons: decision.reasons, validatedAt: now, validatedBy: actor.uid,
      ...(decision.needsOverride ? { overridden: true, overrideReason: request.overrideReason, overriddenBy: actor.uid } : {}),
    };
    const scheduledStart = `${request.date}T${decision.startTime}:00`;
    const scheduledEnd = `${request.date}T${decision.endTime}:00`;
    const details = [
      `${formatBrDate(request.date)} ${request.time} com ${memberName ? `${memberName} (${technician.name})` : technician.name}`,
      decision.reasons.length ? `Alertas: ${decision.reasons.join('; ')}` : '',
      decision.needsOverride ? `Conflito sobrescrito: ${request.overrideReason}` : '',
    ].filter(Boolean).join(' — ');
    tx.update(scheduleRef, {
      technicianId: request.technicianId,
      managedTechnicianId: request.managedTechnicianId ?? FieldValue.delete(),
      managedTechnicianName: memberName ?? FieldValue.delete(),
      confirmedDate: request.date, confirmedTime: request.time, estimatedServiceDurationMinutes: duration,
      scheduledStart, scheduledEnd,
      operationalWindowCode: decision.windowCode ?? FieldValue.delete(),
      ...(region ? { regionId: region.id } : {}),
      ...(current.firstConfirmedAt ? {} : { firstConfirmedAt: now }),
      operationalValidation, status: nextStatus, version, updatedAt: now, updatedBy: actor.uid,
      history: [...(Array.isArray(current.history) ? current.history : []), historyEvent(rescheduled ? 'Reagendado' : 'Agendamento confirmado', actor, nextStatus, details, now)],
    });
    // A trava é lida e escrita na mesma transação: confirmações concorrentes do mesmo recurso/dia se serializam.
    tx.set(lockRef, { version: Math.max(0, Number(lockSnap.get('version') || 0)) + 1, updatedAt: now, lastScheduleId: scheduleId }, { merge: true });
    return {
      scheduleId, status: nextStatus, version, risk: decision.risk, reasons: decision.reasons, windowCode: decision.windowCode,
      confirmedDate: request.date, confirmedTime: request.time, scheduledStart, scheduledEnd, regionId: region?.id,
    };
  });
}

/* ───────────── Responsável ───────────── */

export async function claimSchedule(tenantId: string, scheduleId: string, actor: Actor) {
  const ref = adminDb.doc(`${path(tenantId, 'schedules')}/${scheduleId}`);
  return adminDb.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpError(404, 'Agendamento não encontrado.', 'SCHEDULE_NOT_FOUND');
    const current = snap.data() || {};
    const view = toScheduleView(snap.id, current);
    if (isTerminalStatus(view)) throw new HttpError(409, 'Este agendamento já foi encerrado.', 'SCHEDULE_CLOSED');
    const owner = current.claimedById ? String(current.claimedById) : '';
    if (owner === actor.uid) return { scheduleId, status: view.status, responsibleAdmin: actor.uid, responsibleName: actor.name, alreadyClaimed: true };
    if (owner && !actor.isAdmin) {
      throw new HttpError(409, `Esta solicitação já foi assumida por ${current.claimedByName || 'outro usuário'}.`, 'ALREADY_CLAIMED', { claimedByName: current.claimedByName || null });
    }
    const now = Date.now();
    const status = current.status === 'Solicitada' ? 'Em análise' : view.status;
    tx.update(ref, {
      claimedAt: now, claimedById: actor.uid, claimedByName: actor.name, responsibleAdmin: actor.uid, responsibleName: actor.name,
      ...(current.analysisStartedAt ? {} : { analysisStartedAt: now }),
      status, version: Math.max(0, Number(current.version || 0)) + 1, updatedAt: now, updatedBy: actor.uid,
      history: [...(Array.isArray(current.history) ? current.history : []), historyEvent('Assumiu', actor, status, owner ? `Reassumido de ${current.claimedByName || owner}` : 'Solicitação assumida', now)],
    });
    return { scheduleId, status, responsibleAdmin: actor.uid, responsibleName: actor.name, alreadyClaimed: false };
  });
}

export async function assignSchedule(tenantId: string, scheduleId: string, targetUid: string, actor: Actor) {
  const target = await memberProfile(tenantId, targetUid);
  if (!target || target.status !== 'approved' || !target.role || target.role === 'client') {
    throw new HttpError(422, 'O destino precisa ser um membro interno aprovado desta empresa.', 'INVALID_ASSIGNEE');
  }
  const ref = adminDb.doc(`${path(tenantId, 'schedules')}/${scheduleId}`);
  return adminDb.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpError(404, 'Agendamento não encontrado.', 'SCHEDULE_NOT_FOUND');
    const current = snap.data() || {};
    const view = toScheduleView(snap.id, current);
    if (isTerminalStatus(view)) throw new HttpError(409, 'Este agendamento já foi encerrado.', 'SCHEDULE_CLOSED');
    const responsible = String(current.responsibleAdmin || current.claimedById || '');
    if (!actor.isAdmin && responsible !== actor.uid) throw new HttpError(403, 'Somente o responsável atual ou um administrador pode transferir.', 'NOT_RESPONSIBLE');
    if (responsible === targetUid) return { scheduleId, responsibleAdmin: targetUid, responsibleName: target.name, unchanged: true };
    const now = Date.now();
    tx.update(ref, {
      responsibleAdmin: targetUid, responsibleName: target.name, claimedById: targetUid, claimedByName: target.name,
      version: Math.max(0, Number(current.version || 0)) + 1, updatedAt: now, updatedBy: actor.uid,
      history: [...(Array.isArray(current.history) ? current.history : []), historyEvent('Responsável transferido', actor, view.status, `De ${current.responsibleName || 'sem responsável'} para ${target.name}`, now)],
    });
    return { scheduleId, responsibleAdmin: targetUid, responsibleName: target.name, unchanged: false };
  });
}

/* ───────────── Número da OS ───────────── */

export async function nextOsNumber(tenantId: string, companyId?: string, nowMs = Date.now()) {
  const config = await loadConfig(tenantId);
  let prefix = 'GEN';
  if (companyId) {
    const company = await adminDb.doc(`${path(tenantId, 'companies')}/${companyId}`).get();
    if (!company.exists) throw new HttpError(404, 'Empresa do serviço não encontrada.', 'COMPANY_NOT_FOUND');
    prefix = sanitizeOsPrefix(company.get('prefix'));
  }
  const today = zonedNow(nowMs, config.timezone).date;
  const counterRef = adminDb.doc(`${path(tenantId, 'schedule_counters')}/${prefix}_${compactDate(today)}`);
  const sequence = await adminDb.runTransaction(async tx => {
    const snap = await tx.get(counterRef);
    const value = Math.max(0, Number(snap.get('value') || 0)) + 1;
    tx.set(counterRef, { value, updatedAt: nowMs }, { merge: true });
    return value;
  });
  return { osNumber: formatOsNumber(prefix, today, sequence), prefix, sequence, date: today };
}
