import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { FieldValue } from 'firebase-admin/firestore';
import type { ManagedTracker } from '@ktag/shared';
import { requireAuth, getEnabledTenantModules } from '../middleware/auth.js';
import { adminDb } from '../services/firebaseAdmin.js';
import { assertTrackerDevice, getBlockingProfile } from '../services/managedTrackerService.js';
import { traccarClient } from '../services/traccarClient.js';
import { assertCommandSupported, claimOperation, sendClaimed } from '../services/blockingCommand.js';
import { SCHEDULE_TTL_MS, cancelSchedule, getQueuedSchedule, queueSchedule } from '../services/blockingSchedule.js';

export const blockingRouter = Router();
blockingRouter.use(requireAuth);
const problem = (status: number, message: string) => Object.assign(new Error(message), { status });
const tenantId = (req: any) => {
  const tid = String(req.tenantId || '');
  if (!tid || tid === 'admin' || tid === '__apex__') throw problem(400, 'Empresa inválida.');
  return tid;
};
const manager = (req: any) => {
  const user = req.authUser;
  return Boolean(user && ['admin', 'moderator'].includes(user.role) && (user.permissions === null || user.permissions.includes('ACTION_TRACKER_BLOCK')));
};
const fail = (res: any, error: any) => res.status(error?.status || 502).json({ ok: false, error: error?.status ? error.message : 'Não foi possível consultar ou comandar o rastreador.' });

export async function blockingContext(req: any) {
  const tid = tenantId(req);
  const [tenant, modules, vehicle] = await Promise.all([
    adminDb.doc(`tenants/${tid}`).get(),
    getEnabledTenantModules(tid, req.headers.authorization || ''),
    adminDb.doc(`tenants/${tid}/vehicles/${req.params.vehicleId}`).get(),
  ]);
  if (!tenant.exists || tenant.get('active') === false || !modules.includes('trackers')) throw problem(403, 'Módulo não liberado para esta empresa.');
  if (!vehicle.exists) throw problem(404, 'Veículo não encontrado.');
  const role = req.authUser?.role;
  if (role === 'client') {
    if (!req.authUser.clientId || vehicle.get('clientId') !== req.authUser.clientId) throw problem(404, 'Veículo não encontrado.');
    const client = await adminDb.doc(`tenants/${tid}/clients/${req.authUser.clientId}`).get();
    if (!client.exists || client.get('hasAccess') !== true || vehicle.get('clientBlockingAllowed') !== true) throw problem(403, 'Bloqueio não autorizado para este veículo.');
  } else if (!manager(req)) throw problem(403, 'Permissão insuficiente.');
  if (tenant.get('settings.blockingEnabled') !== true) throw problem(403, 'Bloqueio não liberado para esta empresa.');
  const trackerId = String(vehicle.get('trackerId') || '');
  if (!trackerId) throw problem(409, 'Veículo sem rastreador vinculado.');
  const trackerSnap = await adminDb.doc(`tenants/${tid}/trackers/${trackerId}`).get();
  if (!trackerSnap.exists || trackerSnap.get('vehicleId') !== vehicle.id) throw problem(409, 'Rastreador não está vinculado a este veículo.');
  if (trackerSnap.get('blockingDisabled') === true) throw problem(409, 'Bloqueio desativado neste equipamento.');
  const tracker = { id: trackerSnap.id, ...trackerSnap.data() } as ManagedTracker;
  const profile = await getBlockingProfile(tracker.modelId);
  if (!profile) throw problem(409, 'Modelo sem homologação válida.');
  const device = await assertTrackerDevice(tid, tracker);
  return { tid, vehicle, tracker, profile, device };
}

blockingRouter.patch('/clients/:clientId/vehicles/:vehicleId', async (req, res) => {
  try {
    if (!manager(req)) throw problem(403, 'Permissão insuficiente.');
    if (typeof req.body?.allowed !== 'boolean') throw problem(400, 'Informe allowed como booleano.');
    const tid = tenantId(req);
    const [tenant, client] = await Promise.all([adminDb.doc(`tenants/${tid}`).get(), adminDb.doc(`tenants/${tid}/clients/${req.params.clientId}`).get()]);
    if (req.body.allowed && (tenant.get('settings.blockingEnabled') !== true || !client.exists || client.get('hasAccess') !== true)) throw problem(403, 'Empresa ou cliente sem autorização para bloqueio.');
    const ref = adminDb.doc(`tenants/${tid}/vehicles/${req.params.vehicleId}`);
    const vehicle = await ref.get();
    if (!vehicle.exists || vehicle.get('clientId') !== req.params.clientId) throw problem(404, 'Veículo não encontrado para este cliente.');
    await ref.update({ clientBlockingAllowed: req.body.allowed, updatedAt: Date.now() });
    await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, event: 'vehicle.client_blocking.changed', entityId: ref.id, clientId: req.params.clientId, allowed: req.body.allowed, timestamp: FieldValue.serverTimestamp() });
    res.json({ ok: true, data: { vehicleId: ref.id, allowed: req.body.allowed } });
  } catch (error) { fail(res, error); }
});

blockingRouter.get('/vehicles/:vehicleId', async (req, res) => {
  try {
    const { device, tid, vehicle } = await blockingContext(req);
    const [operation, scheduled, position] = await Promise.all([adminDb.doc(`tenants/${tid}/blocking_operations/${vehicle.id}`).get(), getQueuedSchedule(tid, vehicle.id),
      device.status === 'online' ? traccarClient.getLatestPositionForDevice(device.id).catch(() => null) : Promise.resolve(null)]);
    // Só para a tela avisar antes de confirmar: o servidor envia o bloqueio mesmo com o veículo em movimento.
    const speedKmh = position?.valid && Number.isFinite(position.speed) ? Math.round(position.speed * 1.852) : null;
    res.set('Cache-Control', 'no-store').json({ ok: true, data: { enabled: true, online: device.status === 'online', lastCommand: operation.exists ? operation.data() : null, scheduled, speedKmh, moving: speedKmh !== null && speedKmh > 3 } });
  } catch (error) { fail(res, error); }
});

const scheduleLimiter = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: req => `${req.tenantId}:${req.authUser?.uid}:${req.params.vehicleId}:schedule` });
// Agenda o envio para quando o equipamento voltar. Nada vai ao aparelho agora.
blockingRouter.post('/vehicles/:vehicleId/schedule', scheduleLimiter, async (req, res) => {
  try {
    const action = req.body?.action;
    if (action !== 'block' && action !== 'unblock') throw problem(400, 'Ação inválida.');
    if (req.body?.confirmed !== true) throw problem(400, 'Confirmação necessária.');
    const { tid, vehicle, tracker, device } = await blockingContext(req);
    if (device.status === 'online') throw problem(409, 'O equipamento está online. Envie o comando agora.');
    const scheduled = await queueSchedule({ tenantId: tid, vehicleId: vehicle.id, trackerId: tracker.id, action, userId: req.authUser!.uid, role: req.authUser!.role });
    await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, event: `tracker.${action}.scheduled`, entityId: vehicle.id, trackerId: tracker.id, expiresAt: scheduled.expiresAt, timestamp: FieldValue.serverTimestamp() });
    res.set('Cache-Control', 'no-store').json({ ok: true, data: { scheduled, ttlHours: SCHEDULE_TTL_MS / 3_600_000, message: 'Agendado. O comando sai quando o equipamento voltar.' } });
  } catch (error) { fail(res, error); }
});
blockingRouter.delete('/vehicles/:vehicleId/schedule', scheduleLimiter, async (req, res) => {
  try {
    const { tid, vehicle } = await blockingContext(req);
    const cancelled = await cancelSchedule(tid, vehicle.id, req.authUser!.uid);
    if (cancelled) await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, event: 'tracker.schedule.cancelled', entityId: vehicle.id, reason: 'user', timestamp: FieldValue.serverTimestamp() });
    res.set('Cache-Control', 'no-store').json({ ok: true, data: { cancelled } });
  } catch (error) { fail(res, error); }
});

const commandLimiter = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: req => `${req.tenantId}:${req.authUser?.uid}:${req.params.vehicleId}` });
blockingRouter.post('/vehicles/:vehicleId/commands', commandLimiter, async (req, res) => {
  try {
    const action = req.body?.action;
    if (action !== 'block' && action !== 'unblock') throw problem(400, 'Ação inválida.');
    if (req.body?.confirmed !== true) throw problem(400, 'Confirmação necessária.');
    const { tid, vehicle, tracker, profile, device } = await blockingContext(req);
    if (device.status !== 'online') throw problem(409, 'Rastreador offline. Tente novamente quando estiver online.');
    const command = action === 'block' ? profile.block : profile.unblock;
    await assertCommandSupported(device.id, command);
    const userId = req.authUser!.uid;
    const claim = await claimOperation({ tenantId: tid, vehicleId: vehicle.id, trackerId: tracker.id, deviceId: device.id, action, userId, role: req.authUser!.role,
      recheck: async tx => {
        const tenantRef = adminDb.doc(`tenants/${tid}`);
        const vehicleRef = adminDb.doc(`tenants/${tid}/vehicles/${vehicle.id}`);
        const trackerRef = adminDb.doc(`tenants/${tid}/trackers/${tracker.id}`);
        const clientRef = req.authUser!.role === 'client' ? adminDb.doc(`tenants/${tid}/clients/${req.authUser!.clientId}`) : null;
        const [latestTenant, latestVehicle, latestTracker, latestClient] = await Promise.all([tx.get(tenantRef), tx.get(vehicleRef), tx.get(trackerRef), clientRef ? tx.get(clientRef) : Promise.resolve(null)]);
        if (latestTenant.get('settings.blockingEnabled') !== true || latestVehicle.get('trackerId') !== tracker.id
          || latestTracker.get('vehicleId') !== vehicle.id || latestTracker.get('blockingDisabled') === true
          || (clientRef && (latestVehicle.get('clientId') !== req.authUser!.clientId || latestVehicle.get('clientBlockingAllowed') !== true || latestClient?.get('hasAccess') !== true))) {
          throw problem(403, 'Autorização de bloqueio alterada. Atualize a tela.');
        }
      } });
    await sendClaimed({ tenantId: tid, vehicleId: vehicle.id, trackerId: tracker.id, deviceId: device.id, action, command, operationId: claim!.operationId, ref: claim!.ref, userId });
    res.set('Cache-Control', 'no-store').json({ ok: true, data: { operationId: claim!.operationId, status: 'sent', message: 'Comando enviado; confirmação física depende do protocolo.' } });
  } catch (error: any) { fail(res, error); }
});
