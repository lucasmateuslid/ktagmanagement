import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { FieldValue } from 'firebase-admin/firestore';
import { requireAuth } from '../middleware/auth.js';
import { adminDb } from '../services/firebaseAdmin.js';
import { traccarClient } from '../services/traccarClient.js';
import { blockingContext } from './blocking.js';
import { clampAnchorRadius, type AnchorAction } from '../domain/anchor.js';
import { getAnchor, presentAnchor, removeAnchor, resolveAnchorTarget, saveAnchor, type AnchorDoc, type AnchorTarget } from '../services/vehicleAnchor.js';

/** Âncora por veículo (GET, PUT, DELETE). O servidor decide o centro: a última posição válida do próprio aparelho, nunca coordenadas enviadas pela tela. */
export const anchorsRouter = Router();
anchorsRouter.use(requireAuth);
const problem = (status: number, message: string) => Object.assign(new Error(message), { status });
const fail = (res: any, error: any) => res.status(error?.status || 502).json({ ok: false, error: error?.status ? error.message : 'Não foi possível consultar a âncora agora.' });
const MANAGER_ROLES = ['admin', 'moderator'];

async function vehicleOf(req: any) {
  const tid = String(req.tenantId || '');
  if (!tid || tid === 'admin' || tid === '__apex__') throw problem(400, 'Empresa inválida.');
  const [tenant, vehicle] = await Promise.all([adminDb.doc(`tenants/${tid}`).get(), adminDb.doc(`tenants/${tid}/vehicles/${req.params.vehicleId}`).get()]);
  if (!tenant.exists || tenant.get('active') === false) throw problem(403, 'Empresa indisponível.');
  if (!vehicle.exists) throw problem(404, 'Veículo não encontrado.');
  const user = req.authUser;
  if (user?.role === 'client') {
    if (!user.clientId || vehicle.get('clientId') !== user.clientId) throw problem(404, 'Veículo não encontrado.');
    const client = await adminDb.doc(`tenants/${tid}/clients/${user.clientId}`).get();
    if (!client.exists || client.get('hasAccess') !== true) throw problem(403, 'Acesso do cliente indisponível.');
  } else if (!user || !MANAGER_ROLES.includes(user.role)) throw problem(403, 'Permissão insuficiente.');
  return { tid, vehicle };
}

const limiter = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, keyGenerator: req => `${req.tenantId}:${req.authUser?.uid}:${req.params.vehicleId}:anchor` });

anchorsRouter.get('/vehicles/:vehicleId', async (req, res) => {
  try {
    const { tid, vehicle } = await vehicleOf(req);
    const [anchor, target] = await Promise.all([getAnchor(tid, vehicle.id), resolveAnchorTarget(tid, vehicle)]);
    res.set('Cache-Control', 'no-store').json({ ok: true, data: { anchor: anchor ? presentAnchor(anchor) : null, supported: Boolean(target),
      ...(target ? {} : { reason: 'A âncora precisa de rastreador ou K-TAG integrado ao servidor.' }) } });
  } catch (error) { fail(res, error); }
});

anchorsRouter.put('/vehicles/:vehicleId', limiter, async (req, res) => {
  try {
    const action = req.body?.action as AnchorAction;
    if (action !== 'notify' && action !== 'notify_block') throw problem(400, 'Ação inválida.');
    const radius = Number(req.body?.radiusM);
    if (!Number.isFinite(radius)) throw problem(400, 'Informe o raio.');
    const { tid, vehicle } = await vehicleOf(req);
    let target: AnchorTarget | null;
    if (action === 'notify_block') {
      // Bloquear exige exatamente a mesma autorização do botão de bloqueio.
      const blocking = await blockingContext(req);
      target = { kind: 'tracker', trackerId: blocking.tracker.id, deviceId: blocking.device.id };
    } else target = await resolveAnchorTarget(tid, vehicle);
    if (!target) throw problem(409, 'A âncora precisa de rastreador ou K-TAG integrado ao servidor.');
    const position = await traccarClient.getLatestPositionForDevice(target.deviceId);
    const fixAt = Date.parse(position?.fixTime || position?.deviceTime || position?.serverTime || '');
    if (!position || position.valid === false || !Number.isFinite(fixAt) || !Number.isFinite(position.latitude) || !Number.isFinite(position.longitude)
      || (position.latitude === 0 && position.longitude === 0)) throw problem(409, 'Sem posição válida para ancorar.');
    const label = typeof req.body?.centerLabel === 'string' ? req.body.centerLabel.slice(0, 200) : position.address || undefined;
    const doc: AnchorDoc = {
      tenantId: tid, vehicleId: vehicle.id, status: 'armed', action, radiusM: clampAnchorRadius(radius),
      centerLat: position.latitude, centerLon: position.longitude, centerFixAt: fixAt, ...(label ? { centerLabel: label } : {}),
      armedAt: Date.now(), createdBy: req.authUser!.uid, role: req.authUser!.role, clientId: req.authUser!.clientId || null, target,
    };
    await saveAnchor(doc);
    await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, event: 'anchor.armed', entityId: vehicle.id, radiusM: doc.radiusM, action, timestamp: FieldValue.serverTimestamp() });
    res.set('Cache-Control', 'no-store').json({ ok: true, data: { anchor: presentAnchor(doc), supported: true } });
  } catch (error) { fail(res, error); }
});

anchorsRouter.delete('/vehicles/:vehicleId', limiter, async (req, res) => {
  try {
    const { tid, vehicle } = await vehicleOf(req);
    const removed = await removeAnchor(tid, vehicle.id);
    if (removed) await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, event: 'anchor.removed', entityId: vehicle.id, timestamp: FieldValue.serverTimestamp() });
    res.set('Cache-Control', 'no-store').json({ ok: true, data: { removed } });
  } catch (error) { fail(res, error); }
});
