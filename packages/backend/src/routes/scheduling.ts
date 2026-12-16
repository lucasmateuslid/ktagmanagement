import { Router, type NextFunction, type Request, type Response } from 'express';
import { requireAuth, requireInternalUser } from '../middleware/auth.js';
import {
  assignSchedule, claimSchedule, commitSchedule, getAvailabilityRange, getDayAvailability, getSalesAvailability, nextOsNumber, resolveActor,
} from '../services/scheduling/schedulingService.js';
import {
  HttpError, daysInclusive, isSafeId, parseDateParam, parseDuration, parseResource, parseScope,
} from '../services/scheduling/schedulingRules.js';

export const schedulingRouter = Router();
schedulingRouter.use(requireAuth, requireInternalUser);

const tenantOf = (req: Request): string => {
  const value = String(req.tenantId || '');
  if (!value || value === 'admin' || value === '__apex__') throw new HttpError(400, 'Empresa inválida.', 'INVALID_TENANT');
  return value;
};

// ── Permissões ────────────────────────────────────────────────────────────────
// Cargos de sistema seguem o padrão por papel; cargos customizados, a lista de permissões.
const READ_ROLES = ['admin', 'admin_tecnico', 'moderator', 'user', 'technician'];
const OPERATOR_ROLES = ['admin', 'admin_tecnico', 'moderator', 'user'];

/** `true` se o usuário tem QUALQUER uma das permissões (admin global sempre passa). */
export function hasPermission(req: Request, permissions: string[], fallbackRoles: string[]): boolean {
  const user = req.authUser;
  if (!user) return false;
  if (user.globalAdmin) return true;
  if (user.permissions) return permissions.some(item => user.permissions!.includes(item));
  return fallbackRoles.includes(user.role);
}

const guard = (permissions: string[], fallbackRoles: string[], message: string) => (req: Request, res: Response, next: NextFunction) =>
  hasPermission(req, permissions, fallbackRoles) ? next() : res.status(403).json({ ok: false, error: message });

const canConsult = guard(['ROUTE_SCHEDULES', 'ROUTE_SCHEDULE_NEW', 'ROUTE_CALENDAR'], READ_ROLES, 'Sem permissão para consultar a agenda.');
const canOperate = guard(['ROUTE_SCHEDULES'], OPERATOR_ROLES, 'Sem permissão para operar a agenda.');
const canCreateOs = guard(['ROUTE_SCHEDULES', 'ROUTE_SCHEDULE_NEW'], OPERATOR_ROLES, 'Sem permissão para gerar o número da OS.');
const canOverrideConflict = (req: Request) => req.authUser?.role === 'admin' || hasPermission(req, ['ACTION_OPERATIONAL_CONFLICT_OVERRIDE'], ['admin']);

const route = (handler: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response) => {
  handler(req, res).catch(error => {
    if (error instanceof HttpError) {
      return res.status(error.status).json({ ok: false, error: error.message, ...(error.code ? { code: error.code } : {}), ...error.extra });
    }
    console.error('scheduling.error', { tenantId: req.tenantId, path: req.path, message: error instanceof Error ? error.message : String(error) });
    res.status(500).json({ ok: false, error: 'Não foi possível concluir a operação de agenda.' });
  });
};

const body = (req: Request): Record<string, unknown> => {
  const value = req.body;
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'Corpo da requisição inválido.', 'INVALID_BODY');
  return value as Record<string, unknown>;
};
const queryText = (req: Request, name: string): string | undefined => {
  const value = req.query[name];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new HttpError(400, `Parâmetro "${name}" inválido.`, 'INVALID_QUERY');
  return value;
};
const scheduleIdOf = (req: Request): string => {
  const id = String(req.params.id || '');
  if (!isSafeId(id)) throw new HttpError(400, 'Identificador de agendamento inválido.', 'INVALID_SCHEDULE_ID');
  return id;
};
const managerIdOf = (req: Request): string | undefined => {
  const value = queryText(req, 'managerId');
  if (!value) return undefined;
  if (!isSafeId(value)) throw new HttpError(400, 'Gestora inválida.', 'INVALID_TECHNICIAN');
  return value;
};

// ── Disponibilidade ───────────────────────────────────────────────────────────

schedulingRouter.get('/availability', canConsult, route(async (req, res) => {
  const date = parseDateParam(queryText(req, 'date'));
  const data = await getDayAvailability(tenantOf(req), date, {
    scope: parseScope(queryText(req, 'scope')), managerId: managerIdOf(req), durationMinutes: parseDuration(queryText(req, 'durationMinutes')),
  });
  res.set('Cache-Control', 'no-store').json({ ok: true, data });
}));

schedulingRouter.get('/availability-range', canConsult, route(async (req, res) => {
  const from = parseDateParam(queryText(req, 'from'), 'from');
  const to = parseDateParam(queryText(req, 'to'), 'to');
  const span = daysInclusive(from, to);
  if (span < 1) throw new HttpError(400, 'O período é inválido: "to" deve ser igual ou posterior a "from".', 'INVALID_RANGE');
  if (span > 31) throw new HttpError(400, 'O período máximo é de 31 dias.', 'RANGE_TOO_LARGE');
  const data = await getAvailabilityRange(tenantOf(req), from, to, {
    scope: parseScope(queryText(req, 'scope')), managerId: managerIdOf(req), durationMinutes: parseDuration(queryText(req, 'durationMinutes')),
  });
  res.set('Cache-Control', 'no-store').json({ ok: true, data });
}));

schedulingRouter.post('/sales-availability', canConsult, route(async (req, res) => {
  const input = body(req);
  const date = input.date === undefined || input.date === null || input.date === '' ? undefined : parseDateParam(input.date);
  const hasLat = input.lat !== undefined && input.lat !== null && input.lat !== '';
  const hasLng = input.lng !== undefined && input.lng !== null && input.lng !== '';
  if (hasLat !== hasLng) throw new HttpError(400, 'Informe latitude e longitude juntas.', 'INVALID_COORDINATES');
  let lat: number | undefined, lng: number | undefined;
  if (hasLat) {
    lat = Number(input.lat); lng = Number(input.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new HttpError(400, 'Coordenadas inválidas.', 'INVALID_COORDINATES');
  }
  const data = await getSalesAvailability(tenantOf(req), { date, days: input.days, durationMinutes: parseDuration(input.durationMinutes), lat, lng });
  res.set('Cache-Control', 'no-store').json({ ok: true, data });
}));

// ── Reserva, responsável e número da OS ──────────────────────────────────────

schedulingRouter.post('/schedules/:id/commit', canOperate, route(async (req, res) => {
  const scheduleId = scheduleIdOf(req);
  const input = body(req);
  const resource = parseResource(input.technicianId, input.managedTechnicianId);
  const date = parseDateParam(input.date);
  if (typeof input.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) throw new HttpError(400, 'Horário inválido: use HH:mm.', 'INVALID_TIME');
  let overrideReason: string | undefined;
  if (input.override !== undefined && input.override !== null) {
    const reason = typeof input.override === 'object' ? (input.override as Record<string, unknown>).reason : undefined;
    if (typeof reason !== 'string' || reason.trim().length < 5) throw new HttpError(400, 'Informe o motivo da sobrescrita (mínimo de 5 caracteres).', 'OVERRIDE_REASON_REQUIRED');
    if (reason.trim().length > 500) throw new HttpError(400, 'O motivo da sobrescrita deve ter no máximo 500 caracteres.', 'OVERRIDE_REASON_REQUIRED');
    overrideReason = reason.trim();
  }
  if (input.confirmConditional !== undefined && typeof input.confirmConditional !== 'boolean') throw new HttpError(400, 'Confirmação condicional inválida.', 'INVALID_BODY');
  const tenantId = tenantOf(req);
  const actor = await resolveActor(tenantId, req.authUser!, canOverrideConflict(req));
  const result = await commitSchedule(tenantId, scheduleId, {
    technicianId: resource.technicianId, managedTechnicianId: resource.managedTechnicianId, resourceId: resource.resourceId,
    date, time: input.time, durationMinutes: parseDuration(input.durationMinutes), overrideReason, confirmConditional: input.confirmConditional === true,
  }, actor);
  res.json({ ok: true, data: result });
}));

schedulingRouter.post('/schedules/:id/claim', canOperate, route(async (req, res) => {
  const scheduleId = scheduleIdOf(req);
  const tenantId = tenantOf(req);
  const actor = await resolveActor(tenantId, req.authUser!, canOverrideConflict(req));
  res.json({ ok: true, data: await claimSchedule(tenantId, scheduleId, actor) });
}));

schedulingRouter.post('/schedules/:id/assignment', canOperate, route(async (req, res) => {
  const scheduleId = scheduleIdOf(req);
  const target = body(req).responsibleAdmin;
  if (!isSafeId(target)) throw new HttpError(400, 'Responsável inválido.', 'INVALID_ASSIGNEE');
  const tenantId = tenantOf(req);
  const actor = await resolveActor(tenantId, req.authUser!, canOverrideConflict(req));
  res.json({ ok: true, data: await assignSchedule(tenantId, scheduleId, target, actor) });
}));

schedulingRouter.get('/next-os-number', canCreateOs, route(async (req, res) => {
  const companyId = queryText(req, 'companyId');
  if (companyId !== undefined && companyId !== '' && !isSafeId(companyId)) throw new HttpError(400, 'Empresa do serviço inválida.', 'INVALID_COMPANY');
  // O número sempre usa a data de hoje no fuso da empresa; qualquer `date` enviado é ignorado.
  res.set('Cache-Control', 'no-store').json({ ok: true, data: await nextOsNumber(tenantOf(req), companyId || undefined) });
}));
