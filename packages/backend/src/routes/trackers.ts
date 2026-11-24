import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { FieldValue } from 'firebase-admin/firestore';
import { formatPhone, normalizePhone, type ManagedTracker, type TrackerCommandRecord, type TrackerLogEntry, type TrackerModel } from '@ktag/shared';
import { requireAuth, requireInternalUser, requirePermission } from '../middleware/auth.js';
import { adminDb } from '../services/firebaseAdmin.js';
import { isValidTrackerImei, normalizeTrackerImei } from '../domain/tracker.js';
import { assertTrackerDevice, getBlockingProfile, releaseTrackerIdentifier, reserveTrackerIdentifier, syncManagedTracker } from '../services/managedTrackerService.js';
import { traccarClient } from '../services/traccarClient.js';
import { isSafeToBlock } from '../domain/blocking.js';
import { COMMAND_CATALOG, buildCommandOptions, clearTrackerStatusCache, describeAuditEvent, getTrackerStatus, paginateLog, parseServerConfig } from '../services/trackerTelemetry.js';

const DEFAULT_MODELS: TrackerModel[] = [
  ...[
    ['Suntech','ST340U','suntech'], ['Suntech','ST4315','suntech'],
    ['Teltonika','FMB920','teltonika'], ['Teltonika','FMC920','teltonika'], ['Teltonika','FMB130','teltonika'], ['Teltonika','FMC130','teltonika'],
    ['Queclink','GV55','gl200'], ['Queclink','GV55 Lite','gl200'], ['Queclink','GV300','gl200'], ['Queclink','GV300N','gl200'], ['Queclink','GV500','gl200'], ['Queclink','GMT100','gl200'],
    ['Coban','TK303B','gps103'], ['Coban','TK303G','gps103'], ['Coban','GPS303','gps103'], ['Coban','GPS306','gps103'],
    ['Concox','GT06N','gt06'], ['Concox','J16','gt06'], ['Concox','JM-VL03','gt06'],
    ['Meitrack','T1','meitrack'], ['Meitrack','T366G','meitrack'], ['Meitrack','MVT600','meitrack'],
    ['Jimi IoT','VL03','gt06'], ['Jimi IoT','VL103M','gt06'],
    ['Xexun','TK102-2','xexun'], ['Xexun','TK103-2','xexun'],
    ['Totem','TZ-AVL05','totem'], ['Totem','TZ-GT08','totem'],
  ].map(([manufacturer, name, protocol]) => ({
    id: `${manufacturer}-${name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'), manufacturer, name, protocol,
    connectivity: [], powerType: '12v' as const, active: true, source: 'traccar' as const, sourceUrl: 'https://www.traccar.org/devices/',
  })),
];

const tenantId = (req: any) => {
  const id = String(req.tenantId || '');
  if (!id || id === 'admin' || id === '__apex__') throw new Error('Empresa inválida.');
  return id;
};

export const trackersRouter = Router();
trackersRouter.use(requireAuth, requireInternalUser);
trackersRouter.use(requirePermission('ROUTE_ASSETS', ['admin', 'moderator']));

trackersRouter.get('/models', async (_req, res) => {
  const snap = await adminDb.collection('tracker_models').where('active', '==', true).get();
  const custom = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as TrackerModel));
  const byId = new Map(DEFAULT_MODELS.map(model => [model.id, model]));
  custom.forEach(model => byId.set(model.id, model));
  res.json({ ok: true, data: [...byId.values()].sort((a, b) => `${a.manufacturer} ${a.name}`.localeCompare(`${b.manufacturer} ${b.name}`)) });
});

trackersRouter.get('/available-sim-cards', async (req, res) => {
  const snap = await adminDb.collection(`tenants/${tenantId(req)}/sim_cards`).get();
  const rows = snap.docs
    .map(doc => ({ id: doc.id, ...doc.data() } as any))
    .filter(item => !item.trackerId && ['in_stock', 'returned'].includes(String(item.status || 'in_stock')))
    .sort((a, b) => String(normalizePhone(a.phoneNumber) || a.iccid).localeCompare(String(normalizePhone(b.phoneNumber) || b.iccid)))
    .map(item => ({ ...item, phoneNumber: item.phoneNumber ? formatPhone(item.phoneNumber) : undefined }));
  res.json({ ok: true, data: rows });
});

trackersRouter.get('/', async (req, res) => {
  const snap = await adminDb.collection(`tenants/${tenantId(req)}/trackers`).orderBy('createdAt', 'desc').get();
  res.json({ ok: true, data: snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) });
});

trackersRouter.get('/status', async (req, res) => {
  try { res.set('Cache-Control', 'no-store').json({ ok: true, data: await getTrackerStatus(tenantId(req), req.query.refresh === '1') }); }
  catch (error: any) { res.status(error.status || 500).json({ ok: false, error: 'Não foi possível consultar o status dos equipamentos.' }); }
});

trackersRouter.get('/server-config', (_req, res) => { res.json({ ok: true, data: parseServerConfig() }); });

const trackerOr404 = async (tid: string, id: string) => {
  const snap = await adminDb.doc(`tenants/${tid}/trackers/${id}`).get();
  if (!snap.exists) throw Object.assign(new Error('Rastreador não encontrado.'), { status: 404 });
  return { id: snap.id, ...snap.data() } as ManagedTracker;
};
const userNames = async (tid: string, ids: string[]) => {
  const unique = [...new Set(ids.filter(Boolean))].slice(0, 100);
  const names = new Map<string, string>();
  if (!unique.length) return names;
  try {
    const docs = await adminDb.getAll(...unique.map(id => adminDb.doc(`tenants/${tid}/users/${id}`)));
    docs.forEach(doc => { if (doc.exists) names.set(doc.id, String(doc.get('name') || doc.get('displayName') || doc.get('email') || '')); });
  } catch { /* nome é opcional */ }
  return names;
};
const toMs = (value: any): number => (typeof value === 'number' ? value : typeof value?.toMillis === 'function' ? value.toMillis() : Date.parse(value) || 0);

trackersRouter.get('/:id/commands', async (req, res) => {
  try {
    const tid = tenantId(req); const tracker = await trackerOr404(tid, String(req.params.id));
    const [tenant, recentSnap] = await Promise.all([
      adminDb.doc(`tenants/${tid}`).get(),
      adminDb.collection(`tenants/${tid}/tracker_commands`).where('trackerId', '==', tracker.id).get(),
    ]);
    const docs = recentSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as any)).sort((a, b) => toMs(b.at) - toMs(a.at)).slice(0, 10);
    const names = await userNames(tid, docs.map(item => item.userId));
    const recent: TrackerCommandRecord[] = docs.map(item => ({ id: item.id, key: item.key, label: item.label, userId: item.userId, userName: names.get(item.userId) || undefined, at: toMs(item.at), status: item.status, message: item.message }));
    res.json({ ok: true, data: { available: buildCommandOptions(tracker, tenant.get('settings.blockingEnabled') === true), recent } });
  } catch (error: any) { res.status(error.status || 500).json({ ok: false, error: error.message || 'Falha ao consultar comandos.' }); }
});

const commandLimiter = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { ok: false, error: 'Muitos comandos em pouco tempo. Aguarde um minuto.' },
  keyGenerator: req => `${req.tenantId}:${req.authUser?.uid}:${req.params.id}` });
trackersRouter.post('/:id/command', requirePermission('ACTION_TRACKER_BLOCK', ['admin', 'moderator']), commandLimiter, async (req, res) => {
  const tid = tenantId(req);
  const key = String(req.body?.command || '');
  const def = COMMAND_CATALOG[key];
  let tracker: ManagedTracker | null = null;
  let traccarAttempted = false;
  try {
    if (!def) return res.status(400).json({ ok: false, error: 'Comando não permitido.' });
    if (req.body?.confirmed !== true) return res.status(400).json({ ok: false, error: 'Confirmação necessária.' });
    tracker = await trackerOr404(tid, String(req.params.id));
    const tenant = await adminDb.doc(`tenants/${tid}`).get();
    const option = buildCommandOptions(tracker, tenant.get('settings.blockingEnabled') === true).find(item => item.key === key);
    if (option?.disabledReason) return res.status(409).json({ ok: false, error: option.disabledReason });
    const device = await assertTrackerDevice(tid, tracker);
    let type = def.traccarType || ''; let attributes: Record<string, string | number | boolean> = {};
    if (def.needsBlocking) {
      const profile = await getBlockingProfile(tracker.modelId);
      if (!profile || tracker.blockingProfileId !== tracker.modelId) return res.status(409).json({ ok: false, error: 'Modelo sem homologação válida para bloqueio.' });
      const command = def.needsBlocking === 'block' ? profile.block : profile.unblock;
      type = command.type; attributes = command.attributes || {};
      if (device.status !== 'online') return res.status(409).json({ ok: false, error: 'Rastreador offline. Tente novamente quando estiver online.' });
      if (def.needsBlocking === 'block' && !isSafeToBlock(await traccarClient.getLatestPositionForDevice(device.id))) return res.status(409).json({ ok: false, error: 'Bloqueio exige posição válida dos últimos 2 minutos e veículo parado.' });
    }
    const available = await traccarClient.getCommandTypes(device.id);
    if (!available.includes(type)) return res.status(409).json({ ok: false, error: 'Comando não suportado pelo protocolo deste equipamento.' });
    traccarAttempted = true;
    await traccarClient.sendCommand(device.id, type, attributes);
    const at = Date.now();
    await adminDb.collection(`tenants/${tid}/tracker_commands`).add({ trackerId: tracker.id, key, label: def.label, userId: req.authUser!.uid, at, status: 'sent' });
    if (def.needsBlocking) await adminDb.doc(`tenants/${tid}/trackers/${tracker.id}`).update({ blockedState: def.needsBlocking === 'block', blockedStateAt: at });
    await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, tenantId: tid, event: 'tracker.command.sent', entity: 'Tracker', entityId: tracker.id, command: key, label: def.label, timestamp: FieldValue.serverTimestamp() });
    clearTrackerStatusCache(tid);
    res.set('Cache-Control', 'no-store').json({ ok: true, data: { status: 'sent', message: 'Comando enviado; a confirmação depende do protocolo do equipamento.' } });
  } catch (error: any) {
    if (tracker && traccarAttempted) {
      await adminDb.collection(`tenants/${tid}/tracker_commands`).add({ trackerId: tracker.id, key, label: def.label, userId: req.authUser!.uid, at: Date.now(), status: 'failed', message: 'O envio falhou ou o resultado é incerto.' }).catch(() => undefined);
      await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, tenantId: tid, event: 'tracker.command.failed', entity: 'Tracker', entityId: tracker.id, command: key, timestamp: FieldValue.serverTimestamp() }).catch(() => undefined);
    }
    res.status(error.status || 502).json({ ok: false, error: error.status ? error.message : 'Não foi possível enviar o comando ao equipamento.' });
  }
});

trackersRouter.get('/:id/log', async (req, res) => {
  try {
    const tid = tenantId(req); const id = String(req.params.id);
    const limit = Math.min(50, Math.max(1, Math.trunc(Number(req.query.limit)) || 20));
    const before = Number(req.query.before) || undefined;
    const col = (name: string) => adminDb.collection(`tenants/${tid}/${name}`);
    const [audit, auditByTracker, assignments, commands, blocking] = await Promise.all([
      col('audit_logs').where('entityId', '==', id).limit(300).get(),
      col('audit_logs').where('trackerId', '==', id).limit(300).get(),
      col('tracker_assignments').where('trackerId', '==', id).limit(100).get(),
      col('tracker_commands').where('trackerId', '==', id).limit(200).get(),
      col('blocking_operations').where('trackerId', '==', id).limit(50).get(),
    ]);
    const raw: Array<TrackerLogEntry & { vehicle?: string }> = [];
    const seen = new Set<string>();
    [...audit.docs, ...auditByTracker.docs].forEach(doc => {
      if (seen.has(doc.id)) return; seen.add(doc.id);
      const data = doc.data();
      if (data.event === 'tracker.command.sent' || data.event === 'tracker.command.failed') return; // já vêm de tracker_commands
      raw.push({ id: `a-${doc.id}`, at: toMs(data.timestamp), userId: data.userId, kind: 'audit', description: describeAuditEvent(data.event, data) });
    });
    assignments.docs.forEach(doc => {
      const data = doc.data();
      raw.push({ id: `l-${doc.id}`, at: toMs(data.startedAt), kind: 'assignment', description: 'Vínculo com veículo iniciado' });
      if (data.endedAt) raw.push({ id: `e-${doc.id}`, at: toMs(data.endedAt), kind: 'assignment', description: 'Vínculo com veículo encerrado' });
    });
    commands.docs.forEach(doc => {
      const data = doc.data();
      raw.push({ id: `c-${doc.id}`, at: toMs(data.at), userId: data.userId, kind: 'command', description: `${data.status === 'sent' ? 'Comando enviado' : 'Comando com falha'}: ${data.label}` });
    });
    blocking.docs.forEach(doc => {
      const data = doc.data();
      raw.push({ id: `b-${doc.id}`, at: toMs(data.sentAt || data.requestedAt), userId: data.requestedBy, kind: 'blocking', description: `${data.action === 'block' ? 'Bloqueio' : 'Desbloqueio'} solicitado (${data.status === 'sent' ? 'enviado' : data.status === 'failed' ? 'falhou' : data.status === 'unknown' ? 'resultado incerto' : 'em andamento'})` });
    });
    const page = paginateLog(raw.filter(entry => entry.at > 0), limit, before);
    const names = await userNames(tid, page.items.map(entry => entry.userId || ''));
    res.set('Cache-Control', 'no-store').json({ ok: true, data: { items: page.items.map(entry => ({ ...entry, userName: entry.userId ? names.get(entry.userId) || undefined : undefined })), nextCursor: page.nextCursor } });
  } catch (error: any) { res.status(error.status || 500).json({ ok: false, error: 'Não foi possível carregar o log do equipamento.' }); }
});

trackersRouter.patch('/:id/active', async (req, res) => {
  try {
    const tid = tenantId(req); const active = req.body?.active;
    if (typeof active !== 'boolean') return res.status(400).json({ ok: false, error: 'Informe active como booleano.' });
    const tracker = await trackerOr404(tid, String(req.params.id));
    if (!active && (tracker.vehicleId || tracker.blockingEnabled)) return res.status(409).json({ ok: false, error: 'Desvincule o veículo e desative o bloqueio antes de desativar o equipamento.' });
    await adminDb.doc(`tenants/${tid}/trackers/${tracker.id}`).update({ active, updatedAt: Date.now() });
    await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, tenantId: tid, event: active ? 'tracker.activated' : 'tracker.deactivated', entity: 'Tracker', entityId: tracker.id, timestamp: FieldValue.serverTimestamp() });
    res.json({ ok: true, data: { id: tracker.id, active } });
  } catch (error: any) { res.status(error.status || 500).json({ ok: false, error: error.message || 'Falha ao alterar o equipamento.' }); }
});

async function createTracker(tid: string, body: any, userId: string): Promise<ManagedTracker> {
  const imei = normalizeTrackerImei(body?.imei);
  if (!isValidTrackerImei(imei)) throw Object.assign(new Error(`IMEI inválido: ${body?.imei || 'vazio'}.`), { status: 400 });
  const modelId = String(body?.modelId || '').trim();
  const modelsSnap = await adminDb.collection('tracker_models').doc(modelId).get();
  const model = modelsSnap.exists ? ({ id: modelsSnap.id, ...modelsSnap.data() } as TrackerModel) : DEFAULT_MODELS.find(item => item.id === modelId);
  if (!model?.active) throw Object.assign(new Error('Modelo global inválido ou inativo.'), { status: 400 });
  const ref = adminDb.doc(`tenants/${tid}/trackers/${imei}`);
  if ((await ref.get()).exists) throw Object.assign(new Error(`IMEI ${imei} já cadastrado nesta empresa.`), { status: 409 });

  const simCardId = body?.simCardId ? String(body.simCardId) : '';
  let simRef: FirebaseFirestore.DocumentReference | null = null;
  if (simCardId) {
    simRef = adminDb.doc(`tenants/${tid}/sim_cards/${simCardId}`);
    const sim = await simRef.get();
    if (!sim.exists || sim.get('trackerId')) throw Object.assign(new Error('Chip inexistente ou já vinculado.'), { status: 409 });
  }
  const minVoltage = body?.minBatteryVoltage === '' || body?.minBatteryVoltage == null ? undefined : Number(body.minBatteryVoltage);
  const maxVoltage = body?.maxBatteryVoltage === '' || body?.maxBatteryVoltage == null ? undefined : Number(body.maxBatteryVoltage);
  if ((minVoltage != null && (!Number.isFinite(minVoltage) || minVoltage < 0)) || (maxVoltage != null && (!Number.isFinite(maxVoltage) || maxVoltage < 0)) || (minVoltage != null && maxVoltage != null && minVoltage > maxVoltage)) {
    throw Object.assign(new Error('Faixa de voltagem inválida.'), { status: 400 });
  }
  const now = Date.now();
  const tracker: ManagedTracker = {
    id: imei, imei, modelId: model.id, modelName: model.name, manufacturer: model.manufacturer,
    status: 'disponível', simCardId: simCardId || undefined,
    invertedLockOutput: body?.invertedLockOutput === true,
    password: body?.password ? String(body.password).trim().slice(0, 80) : undefined,
    minBatteryVoltage: minVoltage, maxBatteryVoltage: maxVoltage,
    purchaseDate: body?.purchaseDate ? String(body.purchaseDate) : undefined,
    purchaseValue: body?.purchaseValue === '' || body?.purchaseValue == null ? undefined : Math.max(0, Number(body.purchaseValue) || 0),
    supplierId: body?.supplierId ? String(body.supplierId) : undefined,
    warrantyMonths: body?.warrantyMonths === '' || body?.warrantyMonths == null ? undefined : Math.max(0, Math.trunc(Number(body.warrantyMonths) || 0)),
    stockId: String(body?.stockId || '').trim().slice(0, 80),
    batch: body?.batch ? String(body.batch).trim().slice(0, 80) : undefined,
    serialNumber: body?.serialNumber ? String(body.serialNumber).trim().slice(0, 80) : undefined,
    notes: body?.notes ? String(body.notes).trim().slice(0, 500) : undefined,
    createdAt: now, updatedAt: now,
  };
  if (!tracker.stockId) throw Object.assign(new Error('Estoque é obrigatório.'), { status: 400 });
  await reserveTrackerIdentifier(tid, imei);
  try { await ref.create(Object.fromEntries(Object.entries({ ...tracker, blockingEnabled: false, integrationStatus: 'pending' }).filter(([, value]) => value !== undefined))); }
  catch (error) { await releaseTrackerIdentifier(tid, imei); throw error; }
  if (simRef) await simRef.update({ trackerId: imei, status: 'reserved', updatedAt: now });
  await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId, tenantId: tid, event: 'tracker.created', action: 'CREATE', entity: 'Tracker', entityId: imei, timestamp: FieldValue.serverTimestamp() });
  return syncManagedTracker(tid, imei);
}

trackersRouter.post('/', async (req, res) => {
  const tid = tenantId(req);
  if (!isValidTrackerImei(req.body?.imei)) return res.status(400).json({ ok: false, error: 'IMEI deve conter 15 dígitos e verificador válido.' });
  try { res.status(201).json({ ok: true, data: await createTracker(tid, req.body, req.authUser!.uid) }); }
  catch (error: any) { res.status(error.status || 500).json({ ok: false, error: error.message || 'Falha ao cadastrar rastreador.' }); }
});

trackersRouter.post('/batch', async (req, res) => {
  const tid = tenantId(req);
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!items.length || items.length > 500) return res.status(400).json({ ok: false, error: 'Informe entre 1 e 500 equipamentos.' });
  const created: ManagedTracker[] = []; const errors: Array<{ row: number; error: string }> = [];
  for (let index = 0; index < items.length; index += 1) {
    try { created.push(await createTracker(tid, { ...req.body.defaults, ...items[index], simCardId: undefined }, req.authUser!.uid)); }
    catch (error: any) { errors.push({ row: index + 1, error: error.message }); }
  }
  res.status(created.length ? 201 : 200).json({ ok: true, data: { created: created.length, errors } });
});

trackersRouter.post('/:id/sync', async (req, res) => {
  try { res.json({ ok: true, data: await syncManagedTracker(tenantId(req), normalizeTrackerImei(req.params.id)) }); }
  catch (error: any) { res.status(error.status || 502).json({ ok: false, error: error.message || 'Falha ao sincronizar.' }); }
});

trackersRouter.patch('/:id/blocking', requirePermission('ACTION_TRACKER_BLOCK', ['admin', 'moderator']), async (req, res) => {
  try {
    const tid = tenantId(req); const enabled = req.body?.enabled;
    if (typeof enabled !== 'boolean') return res.status(400).json({ ok: false, error: 'Informe enabled como booleano.' });
    const tenant = await adminDb.doc(`tenants/${tid}`).get();
    if (enabled && tenant.get('settings.blockingEnabled') !== true) return res.status(403).json({ ok: false, error: 'Bloqueio não liberado para esta empresa.' });
    const ref = adminDb.doc(`tenants/${tid}/trackers/${req.params.id}`); const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ ok: false, error: 'Rastreador não encontrado.' });
    const tracker = { id: snap.id, ...snap.data() } as ManagedTracker;
    if (!enabled) {
      await ref.update({ blockingEnabled: false, blockingProfileId: null, updatedAt: Date.now() });
      try {
        const device = await assertTrackerDevice(tid, tracker);
        await traccarClient.updateDevice(device.id, { ...device, attributes: { ...(device.attributes || {}), ktagBlockingEnabled: false } });
      } catch (syncError) {
        console.error('Bloqueio desativado localmente; falha ao sincronizar com o Traccar:', syncError);
      }
      await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, tenantId: tid, event: 'tracker.blocking.changed', entityId: tracker.id, enabled: false, timestamp: FieldValue.serverTimestamp() });
      const updated = await ref.get();
      return res.json({ ok: true, data: { id: updated.id, ...updated.data() } });
    }
    const profile = enabled ? await getBlockingProfile(tracker.modelId) : null;
    if (enabled && !profile) return res.status(409).json({ ok: false, error: 'Modelo ainda não homologado para bloqueio.' });
    const device = await assertTrackerDevice(tid, tracker);
    if (enabled) {
      const types = await traccarClient.getCommandTypes(device.id);
      if (![profile!.block.type, profile!.unblock.type].every(type => types.includes(type))) return res.status(409).json({ ok: false, error: 'Protocolo do dispositivo não oferece os comandos homologados.' });
    }
    await traccarClient.updateDevice(device.id, { ...device, attributes: { ...(device.attributes || {}), ktagBlockingEnabled: enabled } });
    await ref.update({ blockingEnabled: enabled, blockingProfileId: enabled ? tracker.modelId : null, updatedAt: Date.now() });
    await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, tenantId: tid, event: 'tracker.blocking.changed', entityId: tracker.id, enabled, timestamp: FieldValue.serverTimestamp() });
    const updated = await ref.get(); res.json({ ok: true, data: { id: updated.id, ...updated.data() } });
  } catch (error: any) { res.status(error.status || 502).json({ ok: false, error: error.message || 'Falha ao alterar bloqueio.' }); }
});

trackersRouter.put('/:id/vehicle', async (req, res) => {
  try {
    const tid = tenantId(req); const trackerId = String(req.params.id); const vehicleId = String(req.body?.vehicleId || '');
    if (!vehicleId) return res.status(400).json({ ok: false, error: 'Informe vehicleId.' });
    const trackerRef = adminDb.doc(`tenants/${tid}/trackers/${trackerId}`);
    const vehicleRef = adminDb.doc(`tenants/${tid}/vehicles/${vehicleId}`);
    const assignmentRef = adminDb.collection(`tenants/${tid}/tracker_assignments`).doc();
    const changed = await adminDb.runTransaction(async tx => {
      const [tracker, vehicle] = await Promise.all([tx.get(trackerRef), tx.get(vehicleRef)]);
      if (!tracker.exists || !vehicle.exists) throw Object.assign(new Error('Rastreador ou veículo não encontrado.'), { status: 404 });
      if (tracker.get('vehicleId') && tracker.get('vehicleId') !== vehicleId) throw Object.assign(new Error('Rastreador já vinculado a outro veículo.'), { status: 409 });
      if (vehicle.get('trackerId') && vehicle.get('trackerId') !== trackerId) throw Object.assign(new Error('Veículo já possui outro rastreador.'), { status: 409 });
      if (tracker.get('vehicleId') === vehicleId && vehicle.get('trackerId') === trackerId) return false;
      if (!tracker.get('vehicleId')) tx.create(assignmentRef, { trackerId, vehicleId, traccarDeviceId: tracker.get('traccarDeviceId') || null, startedAt: Date.now(), endedAt: null });
      tx.update(trackerRef, { vehicleId, status: 'em_uso', activeTrackingAssignmentId: tracker.get('activeTrackingAssignmentId') || assignmentRef.id, updatedAt: Date.now() });
      tx.update(vehicleRef, { trackerId, clientBlockingAllowed: false, installationType: vehicle.get('tagId') ? 'tag_tracker' : 'tracker_only' });
      return true;
    });
    if (changed) await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, event: 'tracker.linked', entityId: trackerId, vehicleId, timestamp: FieldValue.serverTimestamp() });
    res.json({ ok: true, data: { trackerId, vehicleId } });
  } catch (error: any) { res.status(error.status || 500).json({ ok: false, error: error.message || 'Falha ao vincular rastreador.' }); }
});

trackersRouter.delete('/:id/vehicle', async (req, res) => {
  try {
    const tid = tenantId(req); const trackerRef = adminDb.doc(`tenants/${tid}/trackers/${req.params.id}`);
    await adminDb.runTransaction(async tx => {
      const tracker = await tx.get(trackerRef);
      if (!tracker.exists) throw Object.assign(new Error('Rastreador não encontrado.'), { status: 404 });
      const vehicleId = String(tracker.get('vehicleId') || '');
      if (!vehicleId) return;
      const vehicleRef = adminDb.doc(`tenants/${tid}/vehicles/${vehicleId}`);
      const vehicle = await tx.get(vehicleRef);
      const assignmentId = String(tracker.get('activeTrackingAssignmentId') || '');
      const assignmentRef = assignmentId ? adminDb.doc(`tenants/${tid}/tracker_assignments/${assignmentId}`) : null;
      const assignment = assignmentRef ? await tx.get(assignmentRef) : null;
      if (vehicle.exists && vehicle.get('trackerId') === tracker.id) tx.update(vehicleRef, { trackerId: FieldValue.delete(), clientBlockingAllowed: false, installationType: 'tag_only' });
      if (assignment?.exists && assignment.get('endedAt') === null) tx.update(assignment.ref, { endedAt: Date.now() });
      tx.update(trackerRef, { vehicleId: FieldValue.delete(), activeTrackingAssignmentId: FieldValue.delete(), status: 'disponível', updatedAt: Date.now() });
    });
    await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, event: 'tracker.unlinked', entityId: req.params.id, timestamp: FieldValue.serverTimestamp() });
    res.json({ ok: true });
  } catch (error: any) { res.status(error.status || 500).json({ ok: false, error: error.message || 'Falha ao desvincular rastreador.' }); }
});

trackersRouter.patch('/:id', async (req, res) => {
  const tid = tenantId(req);
  const ref = adminDb.doc(`tenants/${tid}/trackers/${req.params.id}`);
  try {
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ ok: false, error: 'Rastreador não encontrado.' });

    const current = snap.data() as ManagedTracker;
    const modelId = String(req.body?.modelId || '').trim();
    const modelSnap = await adminDb.collection('tracker_models').doc(modelId).get();
    const model = modelSnap.exists ? ({ id: modelSnap.id, ...modelSnap.data() } as TrackerModel) : DEFAULT_MODELS.find(item => item.id === modelId);
    if (!model?.active) return res.status(400).json({ ok: false, error: 'Modelo global inválido ou inativo.' });
    if (current.blockingEnabled && current.modelId !== model.id) return res.status(409).json({ ok: false, error: 'Desative o bloqueio antes de alterar o modelo.' });

    const minVoltage = req.body?.minBatteryVoltage === '' || req.body?.minBatteryVoltage == null ? undefined : Number(req.body.minBatteryVoltage);
    const maxVoltage = req.body?.maxBatteryVoltage === '' || req.body?.maxBatteryVoltage == null ? undefined : Number(req.body.maxBatteryVoltage);
    if ((minVoltage != null && (!Number.isFinite(minVoltage) || minVoltage < 0)) || (maxVoltage != null && (!Number.isFinite(maxVoltage) || maxVoltage < 0)) || (minVoltage != null && maxVoltage != null && minVoltage > maxVoltage)) {
      return res.status(400).json({ ok: false, error: 'Faixa de voltagem inválida.' });
    }
    const stockId = String(req.body?.stockId || '').trim().slice(0, 80);
    if (!stockId) return res.status(400).json({ ok: false, error: 'Estoque é obrigatório.' });

    const nextSimId = req.body?.simCardId ? String(req.body.simCardId) : '';
    const previousSimId = current.simCardId || '';
    const now = Date.now();
    await adminDb.runTransaction(async transaction => {
      const nextSimRef = nextSimId ? adminDb.doc(`tenants/${tid}/sim_cards/${nextSimId}`) : null;
      const previousSimRef = previousSimId && previousSimId !== nextSimId ? adminDb.doc(`tenants/${tid}/sim_cards/${previousSimId}`) : null;
      if (nextSimRef && nextSimId !== previousSimId) {
        const nextSim = await transaction.get(nextSimRef);
        if (!nextSim.exists || nextSim.get('trackerId')) throw Object.assign(new Error('Chip inexistente ou já vinculado.'), { status: 409 });
      }
      transaction.update(ref, {
        modelId: model.id, modelName: model.name, manufacturer: model.manufacturer,
        simCardId: nextSimId || FieldValue.delete(),
        invertedLockOutput: req.body?.invertedLockOutput === true,
        password: req.body?.password ? String(req.body.password).trim().slice(0, 80) : FieldValue.delete(),
        minBatteryVoltage: minVoltage ?? FieldValue.delete(), maxBatteryVoltage: maxVoltage ?? FieldValue.delete(),
        purchaseDate: req.body?.purchaseDate ? String(req.body.purchaseDate) : FieldValue.delete(),
        purchaseValue: req.body?.purchaseValue === '' || req.body?.purchaseValue == null ? FieldValue.delete() : Math.max(0, Number(req.body.purchaseValue) || 0),
        supplierId: req.body?.supplierId ? String(req.body.supplierId) : FieldValue.delete(),
        warrantyMonths: req.body?.warrantyMonths === '' || req.body?.warrantyMonths == null ? FieldValue.delete() : Math.max(0, Math.trunc(Number(req.body.warrantyMonths) || 0)),
        stockId, batch: req.body?.batch ? String(req.body.batch).trim().slice(0, 80) : FieldValue.delete(),
        serialNumber: req.body?.serialNumber ? String(req.body.serialNumber).trim().slice(0, 80) : FieldValue.delete(),
        notes: req.body?.notes ? String(req.body.notes).trim().slice(0, 500) : FieldValue.delete(), updatedAt: now,
      });
      if (previousSimRef) transaction.update(previousSimRef, { trackerId: FieldValue.delete(), status: 'in_stock', updatedAt: now });
      if (nextSimRef && nextSimId !== previousSimId) transaction.update(nextSimRef, { trackerId: current.imei, status: 'reserved', updatedAt: now });
    });
    await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, tenantId: tid, event: 'tracker.updated', action: 'UPDATE', entity: 'Tracker', entityId: req.params.id, timestamp: FieldValue.serverTimestamp() });
    const updated = await ref.get();
    res.json({ ok: true, data: { id: updated.id, ...updated.data() } });
  } catch (error: any) {
    res.status(error.status || 500).json({ ok: false, error: error.message || 'Falha ao editar rastreador.' });
  }
});

trackersRouter.delete('/:id', async (req, res) => {
  const tid = tenantId(req);
  const ref = adminDb.doc(`tenants/${tid}/trackers/${req.params.id}`);
  const snap = await ref.get();
  if (!snap.exists) return res.status(404).json({ ok: false, error: 'Rastreador não encontrado.' });
  if (snap.get('vehicleId') || snap.get('status') === 'em_uso' || snap.get('blockingEnabled') === true) return res.status(409).json({ ok: false, error: 'Desvincule e desative o bloqueio antes de excluir o rastreador.' });
  const simCardId = snap.get('simCardId');
  const now = Date.now();
  await adminDb.runTransaction(async transaction => {
    transaction.delete(ref);
    if (simCardId) transaction.update(adminDb.doc(`tenants/${tid}/sim_cards/${simCardId}`), { trackerId: FieldValue.delete(), status: 'in_stock', updatedAt: now });
  });
  await releaseTrackerIdentifier(tid, req.params.id);
  await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, tenantId: tid, event: 'tracker.deleted', action: 'DELETE', entity: 'Tracker', entityId: req.params.id, timestamp: FieldValue.serverTimestamp() });
  res.json({ ok: true, data: { id: req.params.id } });
});
