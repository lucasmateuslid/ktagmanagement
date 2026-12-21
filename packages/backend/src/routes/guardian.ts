import { Router, type NextFunction, type Request, type Response } from 'express';
import { isGuardianCause, isGuardianStatus, normalizeGuardianThresholds, type GuardianActions } from '@ktag/shared';
import { requireAuth, requireInternalUser } from '../middleware/auth.js';
import { adminDb } from '../services/firebaseAdmin.js';
import { decryptTenantValue } from '../services/vehicleSearch.js';
import { legacyFleet } from '../services/security/legacyFleet.js';
import {
  OpenTreatmentExistsError, TreatmentNotFoundError, TreatmentValidationError, guardianRepository, type UpdateTreatmentInput,
} from '../repositories/guardianRepository.js';

/**
 * Guardião 360: fichas de tratativa dos veículos sem comunicar (PostgreSQL, por tenant).
 * O "tempo sem comunicar" é calculado no navegador a partir da última posição do equipamento;
 * aqui o servidor só guarda o que a equipe registra e valida que o veículo é do tenant.
 */
export const guardianRouter = Router();
guardianRouter.use(requireAuth, requireInternalUser);

class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) { super(message); }
}

const tenantOf = (req: Request): string => {
  const value = String(req.tenantId || '');
  if (!value || value === 'admin' || value === '__apex__') throw new HttpError(400, 'Empresa inválida.');
  return value;
};

// Cargos de sistema usam o padrão por papel; cargos customizados usam a lista de permissões.
const ROLE_DEFAULTS: Record<string, string[]> = {
  ROUTE_GUARDIAN: ['admin', 'moderator'],
  ACTION_GUARDIAN_MANAGE: ['admin', 'moderator'],
};
const can = (req: Request, permission: string, alsoAccepts: string[] = []): boolean => {
  const user = req.authUser;
  if (!user) return false;
  if (user.globalAdmin) return true;
  if (user.permissions) return [permission, ...alsoAccepts].some(item => user.permissions!.includes(item));
  return (ROLE_DEFAULTS[permission] || []).includes(user.role);
};
const guard = (permission: string, alsoAccepts: string[] = []) => (req: Request, res: Response, next: NextFunction) =>
  can(req, permission, alsoAccepts) ? next() : res.status(403).json({ ok: false, error: 'Permissão insuficiente para o Guardião 360.' });
const canView = guard('ROUTE_GUARDIAN');
const canManage = guard('ACTION_GUARDIAN_MANAGE', ['ROUTE_GUARDIAN']);

const route = (handler: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {
  handler(req, res).catch(error => {
    if (error instanceof HttpError) return res.status(error.status).json({ ok: false, error: error.message, code: error.code });
    if (error instanceof TreatmentNotFoundError) return res.status(404).json({ ok: false, error: error.message, code: 'NOT_FOUND' });
    if (error instanceof TreatmentValidationError) return res.status(400).json({ ok: false, error: error.message, code: 'INVALID' });
    if (error instanceof OpenTreatmentExistsError) {
      return res.status(409).json({ ok: false, error: error.message, code: 'OPEN_TREATMENT_ALREADY_EXISTS', treatmentId: error.existingId });
    }
    next(error);
  });
};

const actorOf = async (req: Request, tenantId: string) => {
  const uid = req.authUser!.uid;
  try {
    const doc = await adminDb.doc(`tenants/${tenantId}/users/${uid}`).get();
    const name = doc.exists ? decryptTenantValue(tenantId, doc.get('name')) : '';
    return { id: uid, name: name || null };
  } catch { return { id: uid, name: null }; }
};

const idOf = (req: Request) => String(req.params.id || '').slice(0, 80);
const vehicleIdOf = (req: Request) => String(req.params.vehicleId || '').slice(0, 80);

/** Aceita só campos conhecidos e do tipo certo; o restante é ignorado. */
function parsePatch(body: any): UpdateTreatmentInput {
  const patch: UpdateTreatmentInput = {};
  if (body?.status !== undefined) {
    if (!isGuardianStatus(body.status)) throw new HttpError(400, 'Situação inválida.');
    patch.status = body.status;
  }
  if (body?.cause !== undefined) {
    if (body.cause !== null && !isGuardianCause(body.cause)) throw new HttpError(400, 'Causa inválida.');
    patch.cause = body.cause;
  }
  if (body?.actions && typeof body.actions === 'object') {
    const actions: Partial<GuardianActions> = {};
    if (body.actions.smsSent !== undefined) actions.smsSent = body.actions.smsSent === true;
    if (body.actions.maintenanceDone !== undefined) actions.maintenanceDone = body.actions.maintenanceDone === true;
    if (body.actions.contact !== undefined) actions.contact = body.actions.contact;
    patch.actions = actions;
  }
  if (body?.contactPhone !== undefined) patch.contactPhone = body.contactPhone === null ? null : String(body.contactPhone);
  if (body?.notes !== undefined) patch.notes = String(body.notes);
  return patch;
}

guardianRouter.get('/settings', canView, route(async (req, res) => {
  res.json({ ok: true, data: await guardianRepository.getSettings(tenantOf(req)) });
}));

guardianRouter.put('/settings', canManage, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const thresholds = normalizeGuardianThresholds(req.body?.thresholdsDays);
  const actor = await actorOf(req, tenantId);
  res.json({ ok: true, data: await guardianRepository.saveSettings(tenantId, { thresholdsDays: thresholds }, actor) });
}));

guardianRouter.get('/treatments', canView, route(async (req, res) => {
  res.json({ ok: true, data: await guardianRepository.list(tenantOf(req)) });
}));

guardianRouter.get('/vehicles/:vehicleId/treatment', canView, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const treatment = await guardianRepository.getForVehicle(tenantId, vehicleIdOf(req));
  res.json({ ok: true, data: { treatment, events: treatment ? await guardianRepository.events(tenantId, treatment.id) : [] } });
}));

guardianRouter.get('/treatments/:id', canView, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const treatment = await guardianRepository.get(tenantId, idOf(req));
  if (!treatment) throw new TreatmentNotFoundError();
  res.json({ ok: true, data: { treatment, events: await guardianRepository.events(tenantId, treatment.id) } });
}));

/** Abre a ficha de um veículo do tenant. Os dados do veículo vêm do cadastro, não do corpo da requisição. */
guardianRouter.post('/treatments', canManage, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const vehicleId = String(req.body?.vehicleId || '').slice(0, 80);
  if (!vehicleId) throw new HttpError(400, 'Informe o veículo.');
  const vehicle = await legacyFleet.getVehicle(tenantId, vehicleId);
  if (!vehicle) throw new HttpError(404, 'Veículo não encontrado nesta empresa.', 'VEHICLE_NOT_FOUND');
  const [client, companyName, actor] = await Promise.all([
    vehicle.clientId ? legacyFleet.clientSummary(tenantId, vehicle.clientId) : null,
    vehicle.companyId ? legacyFleet.companyName(tenantId, vehicle.companyId) : null,
    actorOf(req, tenantId),
  ]);
  const outage = Number(req.body?.outageSince);
  const treatment = await guardianRepository.create(tenantId, {
    vehicleId: vehicle.id, vehiclePlate: vehicle.plate, vehicleModel: vehicle.model,
    tagId: vehicle.tagId, trackerId: vehicle.trackerId,
    clientId: vehicle.clientId, clientName: client?.name ?? null, companyId: vehicle.companyId, companyName,
    contactPhone: client?.phone ?? null,
    outageSince: Number.isFinite(outage) && outage > 0 && outage <= Date.now() ? outage : null,
    claim: req.body?.claim === true,
  }, actor);
  res.status(201).json({ ok: true, data: { treatment, events: await guardianRepository.events(tenantId, treatment.id) } });
}));

guardianRouter.patch('/treatments/:id', canManage, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const patch = parsePatch(req.body);
  const actor = await actorOf(req, tenantId);
  if (req.body?.assignedTo !== undefined) {
    // 'me' assume, null solta, e um uid passa para outra pessoa DO MESMO tenant (o nome vem do cadastro, não do corpo).
    const target = req.body.assignedTo;
    if (target === null) { patch.assignedTo = null; patch.assignedToName = null; }
    else if (target === 'me' || target === actor.id) { patch.assignedTo = actor.id; patch.assignedToName = actor.name; }
    else {
      const uid = String(target).slice(0, 128);
      const doc = await adminDb.doc(`tenants/${tenantId}/users/${uid}`).get();
      if (!doc.exists) throw new HttpError(400, 'Responsável não encontrado nesta empresa.', 'ASSIGNEE_NOT_FOUND');
      patch.assignedTo = uid;
      patch.assignedToName = decryptTenantValue(tenantId, doc.get('name')) || null;
    }
  }
  const treatment = await guardianRepository.update(tenantId, idOf(req), patch, actor);
  res.json({ ok: true, data: { treatment, events: await guardianRepository.events(tenantId, treatment.id) } });
}));

guardianRouter.post('/treatments/:id/notes', canManage, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const event = await guardianRepository.addNote(tenantId, idOf(req), String(req.body?.text ?? ''), await actorOf(req, tenantId));
  res.status(201).json({ ok: true, data: event });
}));

guardianRouter.post('/treatments/:id/reconnected', canManage, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const lastSeenAt = Number(req.body?.lastSeenAt);
  const recorded = await guardianRepository.markReconnected(
    tenantId, idOf(req), Number.isFinite(lastSeenAt) && lastSeenAt > 0 ? lastSeenAt : Date.now(), await actorOf(req, tenantId),
  );
  res.json({ ok: true, data: { recorded } });
}));

guardianRouter.post('/treatments/:id/confirm-review', canManage, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const treatment = await guardianRepository.confirmReview(tenantId, idOf(req), await actorOf(req, tenantId));
  res.json({ ok: true, data: { treatment, events: await guardianRepository.events(tenantId, treatment.id) } });
}));
