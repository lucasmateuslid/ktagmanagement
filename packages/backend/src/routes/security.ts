import { Router, type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { FieldValue } from 'firebase-admin/firestore';
import {
  INTEREST_WINDOW_DAYS, aggregateHeatmap, analyzeInterestPoints, estimateAreaFromAddress, isValidCoordinate, parseIncidentFilters,
  type SecurityIncident, type SecurityRoutePoint, type SecurityVehicleLookup, type TrackingLinkInfo,
} from '@ktag/shared';
import { requireAuth, requireInternalUser } from '../middleware/auth.js';
import { adminDb } from '../services/firebaseAdmin.js';
import { decryptTenantValue } from '../services/vehicleSearch.js';
import { resolveServerAddress } from '../services/serverAddressResolver.js';
import { trackingHistoryService } from '../services/trackingHistoryService.js';
import { legacyFleet } from '../services/security/legacyFleet.js';
import { SgaError, lookupSgaVehicle } from '../services/sga/sgaClient.js';
import {
  OpenIncidentExistsError, normalizePlate, securityRepository, trackingLinkRepository, type TrackingLinkRecord,
} from '../repositories/securityRepository.js';

export const securityRouter = Router();
securityRouter.use(requireAuth, requireInternalUser);

class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) { super(message); }
}

const tenantOf = (req: Request): string => {
  const value = String(req.tenantId || '');
  if (!value || value === 'admin' || value === '__apex__') throw new HttpError(400, 'Empresa inválida.');
  return value;
};

// ── Permissões ────────────────────────────────────────────────────────────────
// Cargos de sistema usam o padrão por papel; cargos customizados usam a lista de permissões.
// ACTION_SECURITY_MANAGE também é satisfeita por ROUTE_SECURITY em cargos customizados antigos
// (que já operavam o módulo pelas regras do Firestore); restrinja quando os cargos forem revisados.
const ROLE_DEFAULTS: Record<string, string[]> = {
  ROUTE_SECURITY: ['admin', 'moderator'],
  ACTION_SECURITY_MANAGE: ['admin', 'moderator'],
  ACTION_SECURITY_DELETE: ['admin'],
};
const can = (req: Request, permission: string, alsoAccepts: string[] = []): boolean => {
  const user = req.authUser;
  if (!user) return false;
  if (user.globalAdmin) return true;
  if (user.permissions) return [permission, ...alsoAccepts].some(item => user.permissions!.includes(item));
  return (ROLE_DEFAULTS[permission] || []).includes(user.role);
};
const guard = (permission: string, alsoAccepts: string[] = []) => (req: Request, res: Response, next: NextFunction) =>
  can(req, permission, alsoAccepts) ? next() : res.status(403).json({ ok: false, error: 'Permissão insuficiente para o Centro de Segurança.' });
const canView = guard('ROUTE_SECURITY');
const canManage = guard('ACTION_SECURITY_MANAGE', ['ROUTE_SECURITY']);
const canDelete = guard('ACTION_SECURITY_DELETE');

const route = (handler: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {
  handler(req, res).catch(error => {
    if (error instanceof HttpError) return res.status(error.status).json({ ok: false, error: error.message, code: error.code });
    if (error instanceof OpenIncidentExistsError) {
      return res.status(409).json({ ok: false, error: error.message, code: 'OPEN_INCIDENT_ALREADY_EXISTS', incidentId: error.existingId });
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

const text = (value: unknown, max = 500): string | null => {
  const clean = String(value ?? '').trim().slice(0, max);
  return clean || null;
};
const money = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed < 1e10 ? parsed : null;
};
const timestamp = (value: unknown, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= Date.now() + 86_400_000 ? parsed : fallback;
};
const incidentId = (req: Request) => String(req.params.id || '');

const linkInfo = (link: TrackingLinkRecord): TrackingLinkInfo => ({
  id: link.id, kind: link.kind, expiresAt: link.expiresAt, revokedAt: link.revokedAt, createdAt: link.createdAt,
  lastAccessAt: link.lastAccessAt, accessCount: link.accessCount, active: !link.revokedAt && link.expiresAt > Date.now(),
});

const MAX_LINK_HOURS = 24 * 7;
async function issueLink(tenantId: string, incident: SecurityIncident, hours: number, actor: { id: string; name: string | null }) {
  const clamped = Math.min(MAX_LINK_HOURS, Math.max(1, Math.round(hours) || 24));
  const created = await trackingLinkRepository.create(tenantId, {
    kind: 'incident', incidentId: incident.id, vehicleId: incident.vehicleId, vehiclePlate: incident.vehiclePlate,
    expiresAt: Date.now() + clamped * 3_600_000, createdBy: actor.id,
  });
  await securityRepository.addEvent(tenantId, { incidentId: incident.id, action: 'link_created', actorId: actor.id, actorName: actor.name, reason: `${clamped} h` });
  return { token: created.token, link: linkInfo(created.link) };
}

const audit = async (tenantId: string, req: Request, action: 'CREATE' | 'UPDATE' | 'DELETE', entityId: string, details: string, userName: string | null) => {
  try {
    await adminDb.collection(`tenants/${tenantId}/audit_logs`).add({
      userId: req.authUser!.uid, userName: userName || '', userEmail: '', action, entity: 'SecurityIncident', entityId, details: details.slice(0, 4000),
      timestamp: FieldValue.serverTimestamp(),
    });
  } catch (error) { console.error('security audit write failed', error); }
};

const syncVehicleStatus = async (tenantId: string, vehicleId: string | null, status: 'stolen' | 'active' | 'maintenance') => {
  if (!vehicleId) return;
  try { await legacyFleet.setVehicleStatus(tenantId, vehicleId, status); }
  catch (error) { console.error('security vehicle status sync failed', { tenantId, vehicleId, status, message: (error as Error).message }); }
};

// ── Listagem e ficha ──────────────────────────────────────────────────────────
securityRouter.get('/incidents', canView, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const [incidents, companies] = await Promise.all([securityRepository.list(tenantId), legacyFleet.listCompanies(tenantId).catch(() => [])]);
  res.set('Cache-Control', 'no-store').json({ ok: true, incidents, companies });
}));

securityRouter.get('/summary/thefts', canView, route(async (req, res) => {
  const months = Math.min(24, Math.max(1, Number.parseInt(String(req.query.months ?? '6'), 10) || 6));
  res.set('Cache-Control', 'private, max-age=60').json({ ok: true, data: await securityRepository.theftSummary(tenantOf(req), months) });
}));

securityRouter.get('/incidents/:id', canView, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const incident = await securityRepository.get(tenantId, incidentId(req));
  if (!incident) throw new HttpError(404, 'Ocorrência não encontrada.');
  const [events, links] = await Promise.all([securityRepository.events(tenantId, incident.id), securityRepository.listForIncidentLinks(tenantId, incident.id)]);
  res.set('Cache-Control', 'no-store').json({ ok: true, incident, events, links: links.map(linkInfo) });
}));

// ── Registro ──────────────────────────────────────────────────────────────────
securityRouter.post('/incidents', canManage, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const body = req.body || {};
  const type = body.type === 'robbery' ? 'robbery' : body.type === 'theft' ? 'theft' : null;
  if (!type) throw new HttpError(400, 'Informe o tipo: furto ou roubo.', 'INVALID_TYPE');

  const vehicleId = text(body.vehicleId, 160);
  const vehicle = vehicleId ? await legacyFleet.getVehicle(tenantId, vehicleId) : null;
  if (vehicleId && !vehicle) throw new HttpError(404, 'Veículo não encontrado.', 'VEHICLE_NOT_FOUND');
  const plate = normalizePlate(vehicle?.plate || body.vehiclePlate);
  if (plate.length !== 7) throw new HttpError(400, 'Informe uma placa válida.', 'INVALID_PLATE');

  const open = await securityRepository.findOpenByPlate(tenantId, plate);
  if (open) throw new OpenIncidentExistsError(open.id);

  const place = body.location || {};
  let occurrence: { lat: number; lon: number; address?: string; neighborhood?: string; city?: string; state?: string } | null = null;
  if (isValidCoordinate(place.lat, place.lon)) {
    occurrence = {
      lat: Number(place.lat), lon: Number(place.lon), address: text(place.address, 400) || undefined,
      neighborhood: text(place.neighborhood, 100) || undefined, city: text(place.city, 100) || undefined, state: text(place.state, 100) || undefined,
    };
  } else if (vehicle?.lastPosition) {
    occurrence = { lat: vehicle.lastPosition.lat, lon: vehicle.lastPosition.lon, address: vehicle.lastPosition.address || undefined };
  }
  if (!occurrence) throw new HttpError(400, 'Informe o local da ocorrência.', 'LOCATION_REQUIRED');

  // Endereço/bairro são melhor esforço: não bloqueiam o registro.
  if (!occurrence.address) {
    const resolved = await Promise.race([
      resolveServerAddress(occurrence.lat, occurrence.lon).catch(() => null),
      new Promise<null>(resolve => setTimeout(() => resolve(null), 4_000)),
    ]);
    if (resolved?.address) occurrence.address = resolved.address;
  }
  if (!occurrence.neighborhood) {
    const area = estimateAreaFromAddress(occurrence.address);
    occurrence.neighborhood = area.neighborhood; occurrence.city = occurrence.city || area.city;
  }

  const [client, companyName] = await Promise.all([
    vehicle?.clientId ? legacyFleet.clientSummary(tenantId, vehicle.clientId).catch(() => null) : null,
    vehicle?.companyId ? legacyFleet.companyName(tenantId, vehicle.companyId).catch(() => null) : null,
  ]);
  const clientSnapshot = client ? { name: client.name, phone: client.phone } : (text(body.clientName) ? { name: text(body.clientName) } : {});
  const actor = await actorOf(req, tenantId);
  const source = body.source === 'sga' ? 'sga' : vehicle ? 'ktag' : 'manual';

  const incident = await securityRepository.create(tenantId, {
    vehicleId: vehicle?.id ?? null, vehiclePlate: plate, vehicleModel: vehicle?.model || text(body.vehicleModel, 200) || '',
    clientId: vehicle?.clientId ?? null, clientSnapshot, companyId: vehicle?.companyId ?? null, companyName,
    source, tagId: vehicle?.tagId ?? null, hasTracker: vehicle?.hasTracker ?? Boolean(body.hasTracker), hasTag: vehicle?.hasTag ?? false,
    type, occurredAt: timestamp(body.timestamp, Date.now()), occurrence,
    last: vehicle?.lastPosition ? { lat: vehicle.lastPosition.lat, lon: vehicle.lastPosition.lon, address: vehicle.lastPosition.address || undefined, at: vehicle.lastPosition.timestamp || null } : null,
    policeReport: text(body.policeReport, 120), notes: text(body.notes, 2000), stolenValue: money(body.stolenValue),
    valueSource: body.valueSource === 'sga' || body.valueSource === 'ktag' ? body.valueSource : 'manual',
    vehicleStatusBefore: vehicle?.status ?? null, createdBy: actor.id, createdByName: actor.name,
  });

  await syncVehicleStatus(tenantId, vehicle?.id ?? null, 'stolen');
  const issued = await issueLink(tenantId, incident, 24, actor);
  await audit(tenantId, req, 'CREATE', incident.id, `Ocorrência ${type === 'robbery' ? 'de roubo' : 'de furto'} registrada para a placa ${plate}.`, actor.name);
  res.status(201).json({ ok: true, incident, trackingToken: issued.token, trackingLink: issued.link });
}));

// ── Edição e status ───────────────────────────────────────────────────────────
securityRouter.patch('/incidents/:id', canManage, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const current = await securityRepository.get(tenantId, incidentId(req));
  if (!current) throw new HttpError(404, 'Ocorrência não encontrada.');
  if (current.status === 'cancelled') throw new HttpError(409, 'Ocorrência cancelada não pode ser editada.', 'INCIDENT_CANCELLED');
  const body = req.body || {};
  const patch: Parameters<typeof securityRepository.update>[2] = {};
  if (body.type === 'theft' || body.type === 'robbery') patch.type = body.type;
  if (body.timestamp !== undefined) patch.occurredAt = timestamp(body.timestamp, current.timestamp);
  if (body.policeReport !== undefined) patch.policeReport = text(body.policeReport, 120);
  if (body.notes !== undefined) patch.notes = text(body.notes, 2000);
  if (body.stolenValue !== undefined) patch.stolenValue = money(body.stolenValue);
  const actor = await actorOf(req, tenantId);
  const incident = await securityRepository.update(tenantId, current.id, patch, actor);
  res.json({ ok: true, incident });
}));

securityRouter.post('/incidents/:id/status', canManage, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const status = req.body?.status;
  if (status !== 'open' && status !== 'recovered' && status !== 'lost') throw new HttpError(400, 'Status inválido.', 'INVALID_STATUS');
  const current = await securityRepository.get(tenantId, incidentId(req));
  if (!current) throw new HttpError(404, 'Ocorrência não encontrada.');
  if (current.status === 'cancelled') throw new HttpError(409, 'Ocorrência cancelada não pode mudar de status.', 'INCIDENT_CANCELLED');
  if (current.status === status) throw new HttpError(409, 'A ocorrência já está neste status.', 'NO_CHANGE');
  const reason = text(req.body?.reason, 500);
  if (status === 'open' && !reason) throw new HttpError(400, 'Informe o motivo para reabrir a ocorrência.', 'REASON_REQUIRED');
  const recoveredValue = req.body?.recoveredValue === undefined ? null : money(req.body.recoveredValue);

  const actor = await actorOf(req, tenantId);
  const incident = await securityRepository.setStatus(tenantId, current.id, status, { recoveredValue, reason, actor });
  if (!incident) throw new HttpError(404, 'Ocorrência não encontrada.');
  // Perda total mantém o veículo como "stolen": o roubo foi consumado e o bem não voltou.
  await syncVehicleStatus(tenantId, incident.vehicleId, status === 'recovered' ? 'active' : 'stolen');
  await audit(tenantId, req, 'UPDATE', incident.id, `Status da ocorrência ${incident.vehiclePlate}: ${current.status} → ${status}${reason ? ` (${reason})` : ''}.`, actor.name);
  res.json({ ok: true, incident });
}));

securityRouter.delete('/incidents/:id', canDelete, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const mode = req.query.mode === 'permanent' ? 'permanent' : 'cancel';
  const current = await securityRepository.get(tenantId, incidentId(req));
  if (!current) throw new HttpError(404, 'Ocorrência não encontrada.');
  const actor = await actorOf(req, tenantId);

  if (mode === 'cancel') {
    if (current.status === 'cancelled') throw new HttpError(409, 'Ocorrência já cancelada.', 'NO_CHANGE');
    const reason = text(req.body?.reason ?? req.query.reason, 500);
    if (!reason) throw new HttpError(400, 'Informe o motivo do cancelamento.', 'REASON_REQUIRED');
    const wasOpen = current.status === 'open';
    const before = await securityRepository.vehicleStatusBefore(tenantId, current.id);
    const incident = await securityRepository.cancel(tenantId, current.id, reason, actor);
    if (wasOpen && before) await syncVehicleStatus(tenantId, current.vehicleId, before === 'stolen' ? 'active' : before === 'maintenance' ? 'maintenance' : 'active');
    await audit(tenantId, req, 'UPDATE', current.id, `Ocorrência ${current.vehiclePlate} cancelada: ${reason}.`, actor.name);
    return res.json({ ok: true, incident });
  }

  // Exclusão permanente: somente admin, com a placa redigitada como confirmação.
  const user = req.authUser!;
  if (!(user.globalAdmin || user.role === 'admin')) throw new HttpError(403, 'Somente administradores podem excluir permanentemente.');
  if (normalizePlate(req.body?.confirmPlate ?? req.query.confirmPlate) !== current.vehiclePlate) {
    throw new HttpError(400, 'Digite a placa para confirmar a exclusão.', 'CONFIRMATION_MISMATCH');
  }
  await audit(tenantId, req, 'DELETE', current.id, `Ocorrência ${current.vehiclePlate} (${current.status}) excluída permanentemente.`, actor.name);
  await securityRepository.remove(tenantId, current.id);
  if (current.status === 'open') await syncVehicleStatus(tenantId, current.vehicleId, 'active');
  res.json({ ok: true });
}));

// ── Links de monitoramento ────────────────────────────────────────────────────
securityRouter.post('/incidents/:id/links', canManage, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const incident = await securityRepository.get(tenantId, incidentId(req));
  if (!incident) throw new HttpError(404, 'Ocorrência não encontrada.');
  if (incident.status === 'cancelled' || incident.status === 'lost') throw new HttpError(409, 'Esta ocorrência não aceita novos links.', 'INCIDENT_CLOSED');
  const actor = await actorOf(req, tenantId);
  const issued = await issueLink(tenantId, incident, Number(req.body?.hours) || 24, actor);
  res.status(201).json({ ok: true, trackingToken: issued.token, trackingLink: issued.link });
}));

securityRouter.get('/incidents/:id/links', canView, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const links = await securityRepository.listForIncidentLinks(tenantId, incidentId(req));
  res.set('Cache-Control', 'no-store').json({ ok: true, links: links.map(linkInfo) });
}));

securityRouter.delete('/incidents/:id/links/:linkId', canManage, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const link = await trackingLinkRepository.revoke(tenantId, String(req.params.linkId || ''));
  if (!link || link.incidentId !== incidentId(req)) throw new HttpError(404, 'Link não encontrado.');
  const actor = await actorOf(req, tenantId);
  await securityRepository.addEvent(tenantId, { incidentId: link.incidentId!, action: 'link_revoked', actorId: actor.id, actorName: actor.name });
  res.json({ ok: true, link: linkInfo(link) });
}));

// ── Inteligência de recuperação ───────────────────────────────────────────────
securityRouter.get('/incidents/:id/intelligence', canView, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const incident = await securityRepository.get(tenantId, incidentId(req));
  if (!incident) throw new HttpError(404, 'Ocorrência não encontrada.');
  const [locations, interestPoints, events] = await Promise.all([
    securityRepository.locations(tenantId, incident.id), securityRepository.interestPoints(tenantId, incident.id), securityRepository.events(tenantId, incident.id),
  ]);
  res.set('Cache-Control', 'no-store').json({ ok: true, incident, locations, interestPoints, events, analyzable: Boolean(incident.vehicleId && incident.hasTag) });
}));

const analyzing = new Set<string>();
securityRouter.post('/incidents/:id/analyze', canManage, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const incident = await securityRepository.get(tenantId, incidentId(req));
  if (!incident) throw new HttpError(404, 'Ocorrência não encontrada.');
  if (!incident.vehicleId) throw new HttpError(409, 'Análise de rota indisponível: veículo sem vínculo com rastreador.', 'ANALYSIS_UNAVAILABLE');
  const key = `${tenantId}:${incident.id}`;
  if (analyzing.has(key)) throw new HttpError(409, 'Análise já em andamento.', 'ANALYSIS_RUNNING');
  analyzing.add(key);
  try {
    const to = Date.now(); const from = to - INTEREST_WINDOW_DAYS * 86_400_000;
    const route: SecurityRoutePoint[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 8; page += 1) {
      const result = await trackingHistoryService.forVehicle(tenantId, incident.vehicleId, {
        from: new Date(from).toISOString(), to: new Date(to).toISOString(), limit: 1500, ...(cursor ? { cursor } : {}),
      });
      for (const point of result.points) route.push({ lat: point.latitude, lon: point.longitude, timestamp: point.timestamp, address: point.address ?? null });
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
    }
    const clusters = analyzeInterestPoints(route);
    const withAddress = [];
    for (const cluster of clusters) {
      const resolved = await resolveServerAddress(cluster.lat, cluster.lon).catch(() => null);
      withAddress.push({ ...cluster, address: resolved?.address || `${cluster.lat.toFixed(6)}, ${cluster.lon.toFixed(6)}` });
    }
    const actor = await actorOf(req, tenantId);
    await securityRepository.saveAnalysis(tenantId, incident.id, route, withAddress, actor);
    res.json({ ok: true, points: route.length, interestPoints: withAddress.length });
  } catch (error: any) {
    if (error?.status && error?.code) throw new HttpError(error.status === 409 ? 409 : 502, error.message, error.code);
    throw error;
  } finally {
    analyzing.delete(key);
  }
}));

// ── Mapa de calor ─────────────────────────────────────────────────────────────
securityRouter.get('/heatmap', canView, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const incidents = await securityRepository.list(tenantId);
  res.set('Cache-Control', 'no-store').json({ ok: true, ...aggregateHeatmap(incidents, parseIncidentFilters(req.query as Record<string, unknown>)), generatedAt: Date.now() });
}));

// ── Consulta de veículo (K-TAG + SGA) ─────────────────────────────────────────
const lookupLimiter = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, message: { ok: false, error: 'Muitas consultas. Aguarde um instante.' } });

securityRouter.post('/vehicle-lookup', canView, lookupLimiter, route(async (req, res) => {
  const tenantId = tenantOf(req);
  const plate = normalizePlate(req.body?.plate);
  if (plate.length !== 7) throw new HttpError(400, 'Informe uma placa com 7 caracteres.', 'INVALID_PLATE');
  const refresh = req.body?.refresh === true;

  const [vehicle, sgaResult, open] = await Promise.all([
    legacyFleet.findVehicleByPlate(tenantId, plate).catch(() => null),
    lookupSgaVehicle(tenantId, plate, { refresh }).then(info => ({ info, error: null as null | { code: string; message: string } }))
      .catch(error => ({ info: null, error: { code: error instanceof SgaError ? error.code : 'SGA_UNAVAILABLE', message: error instanceof SgaError ? error.message : 'Falha ao consultar o SGA.' } })),
    securityRepository.findOpenByPlate(tenantId, plate),
  ]);

  const [client, companyName] = await Promise.all([
    vehicle?.clientId ? legacyFleet.clientSummary(tenantId, vehicle.clientId).catch(() => null) : null,
    vehicle?.companyId ? legacyFleet.companyName(tenantId, vehicle.companyId).catch(() => null) : null,
  ]);
  const sga = sgaResult.info;
  const value = sga?.fipeValue ? { amount: sga.fipeValue, source: 'sga' as const } : vehicle?.fipeValue ? { amount: vehicle.fipeValue, source: 'ktag' as const } : null;

  const payload: SecurityVehicleLookup = {
    plate,
    vehicle: vehicle ? {
      id: vehicle.id, plate: vehicle.plate, model: vehicle.model, status: vehicle.status, clientId: vehicle.clientId, clientName: client?.name ?? null,
      companyId: vehicle.companyId, companyName, tagId: vehicle.tagId, hasTag: vehicle.hasTag, hasTracker: vehicle.hasTracker,
      fipeValue: vehicle.fipeValue, lastPosition: vehicle.lastPosition,
    } : null,
    sga: sga ? {
      hinovaId: sga.hinovaId, plate: sga.plate, chassis: sga.chassis, model: sga.model, year: sga.year, color: sga.color, fipeCode: sga.fipeCode,
      fipeValue: sga.fipeValue, situation: sga.situation, clientName: sga.client.name, clientPhone: sga.client.phone,
    } : null,
    sgaError: sgaResult.error,
    value,
    openIncident: open ? { id: open.id, type: open.type, timestamp: open.timestamp } : null,
    checkedAt: Date.now(),
  };
  res.set('Cache-Control', 'no-store').json({ ok: true, ...payload });
}));
