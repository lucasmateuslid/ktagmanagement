import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { FieldValue } from 'firebase-admin/firestore';
import { formatPhone, isValidIccid, isValidPhone, normalizeIccid, normalizePhone, type ManagedTracker, type TrackerCommandRecord, type TrackerLogEntry, type TrackerModel } from '@ktag/shared';
import { requireAuth, requireInternalUser, requirePermission } from '../middleware/auth.js';
import { adminDb } from '../services/firebaseAdmin.js';
import { isValidTrackerImei, normalizeTrackerImei } from '../domain/tracker.js';
import { hasLegacyPassword, presentTracker } from '../domain/trackerView.js';
import { assertTrackerDevice, getBlockingProfile, releaseTrackerIdentifier, reserveTrackerIdentifier, syncManagedTracker } from '../services/managedTrackerService.js';
import { traccarClient } from '../services/traccarClient.js';
import { isSafeToBlock } from '../domain/blocking.js';
import { COMMAND_CATALOG, applyProtocolSupport, buildCommandOptions, clearTrackerStatusCache, describeAuditEvent, getTrackerStatus, paginateLog, parseServerConfig } from '../services/trackerTelemetry.js';

export const DEFAULT_MODELS: TrackerModel[] = [
  ...[
    ['Suntech','ST340U','suntech'], ['Suntech','ST4315','suntech'],
    ['Teltonika','FMB920','teltonika'], ['Teltonika','FMC920','teltonika'], ['Teltonika','FMB130','teltonika'], ['Teltonika','FMC130','teltonika'],
    ['Queclink','GV55','gl200'], ['Queclink','GV55 Lite','gl200'], ['Queclink','GV300','gl200'], ['Queclink','GV300N','gl200'], ['Queclink','GV500','gl200'], ['Queclink','GMT100','gl200'],
    ['Coban','TK303B','gps103'], ['Coban','TK303G','gps103'], ['Coban','GPS303','gps103'], ['Coban','GPS306','gps103'],
    ['Concox','GT06N','gt06'], ['Concox','J16','gt06'], ['Concox','JM-VL03','gt06'],
    ['TrackerKing','EC33','gt06'], ['TrackerKing','J16','gt06'], ['TrackerKing','EC35','gt06'],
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

const secretRef = (tid: string, imei: string) => adminDb.doc(`tenants/${tid}/tracker_secrets/${imei}`);
/** A senha nunca fica no documento do equipamento (legível pelo navegador): vive em `tracker_secrets`, só via Admin SDK. */
async function migrateLegacyPasswords(tid: string, docs: FirebaseFirestore.QueryDocumentSnapshot[]) {
  const legacy = docs.filter(doc => hasLegacyPassword(doc.data() as Partial<ManagedTracker>));
  await Promise.all(legacy.map(async doc => {
    try {
      await secretRef(tid, doc.id).set({ password: String(doc.get('password')), updatedAt: Date.now() }, { merge: true });
      await doc.ref.update({ password: FieldValue.delete(), hasPassword: true });
    } catch (error) { console.error('Falha ao migrar a senha do equipamento para tracker_secrets:', doc.id, error); }
  }));
}

trackersRouter.get('/', async (req, res) => {
  const tid = tenantId(req);
  const snap = await adminDb.collection(`tenants/${tid}/trackers`).orderBy('createdAt', 'desc').get();
  await migrateLegacyPasswords(tid, snap.docs);
  res.json({ ok: true, data: snap.docs.map(doc => presentTracker({ id: doc.id, ...doc.data() } as ManagedTracker)) });
});

// Equipamento do veículo para a ficha da equipe: IMEI, modelo, integração e o chip (linha e ICCID). Nunca devolve senha.
trackersRouter.get('/by-vehicle/:vehicleId', async (req, res) => {
  try {
    const tid = tenantId(req);
    const vehicle = await adminDb.doc(`tenants/${tid}/vehicles/${req.params.vehicleId}`).get();
    const trackerId = String(vehicle.get('trackerId') || '');
    if (!vehicle.exists || !trackerId) { res.set('Cache-Control', 'no-store').json({ ok: true, data: null }); return; }
    const trackerSnap = await adminDb.doc(`tenants/${tid}/trackers/${trackerId}`).get();
    if (!trackerSnap.exists) { res.set('Cache-Control', 'no-store').json({ ok: true, data: null }); return; }
    const tracker = trackerSnap.data() as Partial<ManagedTracker>;
    const simId = String(tracker.simCardId || '');
    const sim = simId ? await adminDb.doc(`tenants/${tid}/sim_cards/${simId}`).get() : null;
    const phone = sim?.exists && sim.get('phoneNumber') ? formatPhone(String(sim.get('phoneNumber'))) : undefined;
    res.set('Cache-Control', 'no-store').json({ ok: true, data: {
      id: trackerSnap.id, imei: tracker.imei || trackerSnap.id, serialNumber: tracker.serialNumber, manufacturer: tracker.manufacturer, modelName: tracker.modelName,
      integrationStatus: tracker.integrationStatus, blockingDisabled: tracker.blockingDisabled === true,
      sim: sim?.exists ? { iccid: sim.get('iccid'), phoneNumber: phone, provider: sim.get('provider') } : null,
    } });
  } catch (error) { res.status(500).json({ ok: false, error: 'Não foi possível carregar o equipamento.' }); }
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
    const profile = await getBlockingProfile(tracker.modelId).catch(() => null);
    let available = buildCommandOptions(tracker, tenant.get('settings.blockingEnabled') === true, Boolean(profile));
    if (tracker.active !== false && Number.isInteger(tracker.traccarDeviceId)) {
      // Traccar fora do ar: mantém as opções; o envio revalida o protocolo.
      const types = await traccarClient.getCommandTypes(tracker.traccarDeviceId!).catch(() => null);
      available = applyProtocolSupport(available, types, { block: profile?.block.type, unblock: profile?.unblock.type });
    }
    res.json({ ok: true, data: { available, recent } });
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
    const homologation = def.needsBlocking ? await getBlockingProfile(tracker.modelId) : null;
    const option = buildCommandOptions(tracker, tenant.get('settings.blockingEnabled') === true, Boolean(homologation)).find(item => item.key === key);
    if (option?.disabledReason) return res.status(409).json({ ok: false, error: option.disabledReason });
    const device = await assertTrackerDevice(tid, tracker);
    let type = def.traccarType || ''; let attributes: Record<string, string | number | boolean> = {};
    if (def.needsBlocking) {
      const profile = homologation;
      if (!profile) return res.status(409).json({ ok: false, error: 'Modelo sem homologação válida para bloqueio.' });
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
    hasPassword: Boolean(body?.password && String(body.password).trim()),
    brand: body?.brand ? String(body.brand).trim().slice(0, 60) : undefined,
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
  if (tracker.hasPassword) await secretRef(tid, imei).set({ password: String(body.password).trim().slice(0, 80), updatedAt: now });
  await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId, tenantId: tid, event: 'tracker.created', action: 'CREATE', entity: 'Tracker', entityId: imei, timestamp: FieldValue.serverTimestamp() });
  return presentTracker(await syncManagedTracker(tid, imei)) as unknown as ManagedTracker;
}

trackersRouter.post('/', async (req, res) => {
  const tid = tenantId(req);
  if (!isValidTrackerImei(req.body?.imei)) return res.status(400).json({ ok: false, error: 'IMEI deve conter 15 dígitos e verificador válido.' });
  try { res.status(201).json({ ok: true, data: await createTracker(tid, req.body, req.authUser!.uid) }); }
  catch (error: any) { res.status(error.status || 500).json({ ok: false, error: error.message || 'Falha ao cadastrar rastreador.' }); }
});

type BatchChipOptions = { mode: 'create' | 'link'; provider?: string; supplierId?: string; monthlyCost?: unknown; dataMb?: unknown };
const SIM_PROVIDERS = ['smartsim', 'allcom', 'algar', 'arqia', 'arya', 'smartgps', 'other'];
const optionalNumber = (value: unknown): number | undefined => (value === '' || value == null ? undefined : Math.max(0, Number(value) || 0));

/** Resolve o chip de uma linha do lote: cria (modo "create") ou localiza um livre pelo ICCID (modo "link"). Devolve o id e, se criado, o reverso para desfazer. */
async function resolveBatchChip(tid: string, item: any, chip: BatchChipOptions): Promise<{ simCardId: string; created: boolean }> {
  const iccid = normalizeIccid(item?.iccid);
  if (!isValidIccid(iccid)) throw Object.assign(new Error(`ICCID inválido: ${item?.iccid || 'vazio'}.`), { status: 400 });
  const phone = item?.phoneNumber ? String(item.phoneNumber) : '';
  if (phone && !isValidPhone(phone)) throw Object.assign(new Error('Número da linha deve conter DDD e 10 ou 11 dígitos.'), { status: 400 });
  const existing = await adminDb.collection(`tenants/${tid}/sim_cards`).where('iccid', '==', iccid).limit(1).get();
  if (chip.mode === 'link') {
    const doc = existing.docs[0];
    if (!doc) throw Object.assign(new Error(`Chip ${iccid} não cadastrado.`), { status: 404 });
    return { simCardId: doc.id, created: false };
  }
  if (!existing.empty) throw Object.assign(new Error(`Chip ${iccid} já cadastrado.`), { status: 409 });
  const provider = SIM_PROVIDERS.includes(String(chip.provider)) ? String(chip.provider) : '';
  if (!provider) throw Object.assign(new Error('Informe a operadora do chip.'), { status: 400 });
  const now = Date.now(); const ref = adminDb.collection(`tenants/${tid}/sim_cards`).doc();
  const data = { id: ref.id, iccid, phoneNumber: phone ? normalizePhone(phone) : undefined, provider, supplierId: chip.supplierId || undefined, monthlyCost: optionalNumber(chip.monthlyCost) ?? 0, dataMb: optionalNumber(chip.dataMb), status: 'in_stock', stockEnteredAt: now, createdAt: now, updatedAt: now };
  await ref.create(Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)));
  return { simCardId: ref.id, created: true };
}

trackersRouter.post('/batch', async (req, res) => {
  const tid = tenantId(req);
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!items.length || items.length > 500) return res.status(400).json({ ok: false, error: 'Informe entre 1 e 500 equipamentos.' });
  const chip: BatchChipOptions | null = req.body?.chip && (req.body.chip.mode === 'create' || req.body.chip.mode === 'link') ? req.body.chip : null;
  const created: ManagedTracker[] = []; const errors: Array<{ row: number; error: string }> = [];
  for (let index = 0; index < items.length; index += 1) {
    let resolved: { simCardId: string; created: boolean } | null = null;
    try {
      if (chip && items[index]?.iccid) resolved = await resolveBatchChip(tid, items[index], chip);
      created.push(await createTracker(tid, { ...req.body.defaults, ...items[index], simCardId: resolved?.simCardId }, req.authUser!.uid));
    } catch (error: any) {
      if (resolved?.created) await adminDb.doc(`tenants/${tid}/sim_cards/${resolved.simCardId}`).delete().catch(() => undefined);
      errors.push({ row: index + 1, error: error.message });
    }
  }
  res.status(created.length ? 201 : 200).json({ ok: true, data: { created: created.length, errors } });
});

/** Edição em lote: aplica só os campos informados a vários IMEIs. */
const BATCH_EDIT_FIELDS = ['supplierId', 'purchaseDate', 'warrantyMonths', 'stockId', 'batch', 'brand'] as const;
trackersRouter.post('/batch-update', async (req, res) => {
  const tid = tenantId(req);
  const imeis: unknown[] = Array.isArray(req.body?.imeis) ? req.body.imeis : [];
  const changes = req.body?.changes || {};
  if (!imeis.length || imeis.length > 500) return res.status(400).json({ ok: false, error: 'Informe entre 1 e 500 equipamentos.' });
  const patch: Record<string, unknown> = {};
  for (const field of BATCH_EDIT_FIELDS) {
    const value = changes[field];
    if (value === undefined || value === null || String(value).trim() === '') continue;
    patch[field] = field === 'warrantyMonths' ? Math.max(0, Math.trunc(Number(value) || 0)) : String(value).trim().slice(0, 80);
  }
  let model: TrackerModel | undefined;
  if (changes.modelId) {
    const modelId = String(changes.modelId).trim();
    const snap = await adminDb.collection('tracker_models').doc(modelId).get();
    model = snap.exists ? ({ id: snap.id, ...snap.data() } as TrackerModel) : DEFAULT_MODELS.find(item => item.id === modelId);
    if (!model?.active) return res.status(400).json({ ok: false, error: 'Modelo global inválido ou inativo.' });
  }
  if (!Object.keys(patch).length && !model) return res.status(400).json({ ok: false, error: 'Informe ao menos um campo para alterar.' });
  let updated = 0; const errors: Array<{ row: number; error: string }> = [];
  for (let index = 0; index < imeis.length; index += 1) {
    try {
      const imei = normalizeTrackerImei(imeis[index]);
      const ref = adminDb.doc(`tenants/${tid}/trackers/${imei}`); const snap = await ref.get();
      if (!snap.exists) throw new Error(`IMEI ${imei} não cadastrado.`);
      if (model && snap.get('blockingEnabled') && snap.get('modelId') !== model.id) throw new Error(`IMEI ${imei}: desative o bloqueio antes de alterar o modelo.`);
      await ref.update({ ...patch, ...(model ? { modelId: model.id, modelName: model.name, manufacturer: model.manufacturer } : {}), updatedAt: Date.now() });
      updated += 1;
    } catch (error: any) { errors.push({ row: index + 1, error: error.message }); }
  }
  if (updated) await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, tenantId: tid, event: 'tracker.batch_updated', entity: 'Tracker', count: updated, timestamp: FieldValue.serverTimestamp() });
  res.json({ ok: true, data: { updated, errors } });
});

/** Desassocia o chip do equipamento nos dois lados (SimCard.trackerId e ManagedTracker.simCardId). */
trackersRouter.delete('/sim-cards/:simId/tracker', async (req, res) => {
  try {
    const tid = tenantId(req); const simRef = adminDb.doc(`tenants/${tid}/sim_cards/${req.params.simId}`);
    await adminDb.runTransaction(async tx => {
      const sim = await tx.get(simRef);
      if (!sim.exists) throw Object.assign(new Error('Chip não encontrado.'), { status: 404 });
      const trackerId = String(sim.get('trackerId') || '');
      if (!trackerId) return;
      const trackerRef = adminDb.doc(`tenants/${tid}/trackers/${trackerId}`); const tracker = await tx.get(trackerRef);
      const now = Date.now();
      if (tracker.exists && tracker.get('simCardId') === sim.id) tx.update(trackerRef, { simCardId: FieldValue.delete(), updatedAt: now });
      tx.update(simRef, { trackerId: FieldValue.delete(), vehicleId: FieldValue.delete(), status: 'in_stock', updatedAt: now });
    });
    await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, tenantId: tid, event: 'sim_card.unlinked', entity: 'SimCard', entityId: req.params.simId, timestamp: FieldValue.serverTimestamp() });
    res.json({ ok: true });
  } catch (error: any) { res.status(error.status || 500).json({ ok: false, error: error.message || 'Falha ao desassociar o chip.' }); }
});

trackersRouter.post('/:id/sync', async (req, res) => {
  try { res.json({ ok: true, data: presentTracker(await syncManagedTracker(tenantId(req), normalizeTrackerImei(req.params.id))) }); }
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
      await ref.update({ blockingEnabled: false, blockingDisabled: true, blockingProfileId: null, updatedAt: Date.now() });
      try {
        const device = await assertTrackerDevice(tid, tracker);
        await traccarClient.updateDevice(device.id, { ...device, attributes: { ...(device.attributes || {}), ktagBlockingEnabled: false } });
      } catch (syncError) {
        console.error('Bloqueio desativado localmente; falha ao sincronizar com o Traccar:', syncError);
      }
      await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, tenantId: tid, event: 'tracker.blocking.changed', entityId: tracker.id, enabled: false, timestamp: FieldValue.serverTimestamp() });
      const updated = await ref.get();
      return res.json({ ok: true, data: presentTracker({ id: updated.id, ...updated.data() } as ManagedTracker) });
    }
    const profile = enabled ? await getBlockingProfile(tracker.modelId) : null;
    if (enabled && !profile) return res.status(409).json({ ok: false, error: 'Modelo ainda não homologado para bloqueio.' });
    const device = await assertTrackerDevice(tid, tracker);
    if (enabled) {
      const types = await traccarClient.getCommandTypes(device.id);
      if (![profile!.block.type, profile!.unblock.type].every(type => types.includes(type))) return res.status(409).json({ ok: false, error: 'Protocolo do dispositivo não oferece os comandos homologados.' });
    }
    await traccarClient.updateDevice(device.id, { ...device, attributes: { ...(device.attributes || {}), ktagBlockingEnabled: enabled } });
    await ref.update({ blockingEnabled: enabled, blockingDisabled: !enabled, blockingProfileId: enabled ? tracker.modelId : null, updatedAt: Date.now() });
    await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, tenantId: tid, event: 'tracker.blocking.changed', entityId: tracker.id, enabled, timestamp: FieldValue.serverTimestamp() });
    const updated = await ref.get(); res.json({ ok: true, data: presentTracker({ id: updated.id, ...updated.data() } as ManagedTracker) });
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

    // Senha: vazio = manter; `clearPassword: true` remove. Nunca volta nas respostas.
    const newPassword = req.body?.password ? String(req.body.password).trim().slice(0, 80) : '';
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
        ...(newPassword ? { hasPassword: true } : req.body?.clearPassword === true ? { hasPassword: false } : {}),
        ...(req.body?.brand !== undefined ? { brand: req.body.brand ? String(req.body.brand).trim().slice(0, 60) : FieldValue.delete() } : {}),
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
    if (newPassword) await secretRef(tid, String(req.params.id)).set({ password: newPassword, updatedAt: now });
    else if (req.body?.clearPassword === true) await secretRef(tid, String(req.params.id)).delete();
    await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, tenantId: tid, event: 'tracker.updated', action: 'UPDATE', entity: 'Tracker', entityId: req.params.id, timestamp: FieldValue.serverTimestamp() });
    const updated = await ref.get();
    res.json({ ok: true, data: presentTracker({ id: updated.id, ...updated.data() } as ManagedTracker) });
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
  await secretRef(tid, req.params.id).delete().catch(() => undefined);
  await releaseTrackerIdentifier(tid, req.params.id);
  await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, tenantId: tid, event: 'tracker.deleted', action: 'DELETE', entity: 'Tracker', entityId: req.params.id, timestamp: FieldValue.serverTimestamp() });
  res.json({ ok: true, data: { id: req.params.id } });
});
