import { Router } from 'express';
import { requireAuth, requireGlobalAdmin } from '../middleware/auth.js';
import { getTraccarConfig, validateTraccarConfig } from '../config/traccar.js';
import { traccarClient } from '../services/traccarClient.js';
import { traccarRealtimeService } from '../services/traccarRealtimeService.js';
import { adminDb } from '../services/firebaseAdmin.js';
import { FieldValue } from 'firebase-admin/firestore';
import { DEFAULT_MODELS } from './trackers.js';
import { FALLBACK_BLOCKING_TYPES, sameBlockingCommands } from '../domain/blockingProfile.js';

export const adminTraccarRouter = Router();
adminTraccarRouter.use(requireAuth, requireGlobalAdmin);
adminTraccarRouter.get('/blocking-profiles', async (_req, res) => {
  const snap = await adminDb.collection('tracker_blocking_profiles').get();
  res.json({ ok: true, data: snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) });
});
// Um modelo por linha: catálogo + perfil de bloqueio + quantos rastreadores (de todas as empresas) o usam.
adminTraccarRouter.get('/blocking-profiles/models', async (_req, res) => {
  const [customSnap, profileSnap, trackerSnap] = await Promise.all([
    adminDb.collection('tracker_models').get(), adminDb.collection('tracker_blocking_profiles').get(), adminDb.collectionGroup('trackers').select('modelId').get(),
  ]);
  const catalog = new Map<string, { id: string; manufacturer: string; name: string; protocol: string }>(DEFAULT_MODELS.map(model => [model.id, { id: model.id, manufacturer: model.manufacturer, name: model.name, protocol: model.protocol || '' }]));
  customSnap.docs.forEach(doc => catalog.set(doc.id, { id: doc.id, manufacturer: String(doc.get('manufacturer') || ''), name: String(doc.get('name') || doc.id), protocol: String(doc.get('protocol') || '') }));
  const counts = new Map<string, number>();
  trackerSnap.docs.forEach(doc => { const id = String(doc.get('modelId') || ''); if (id) counts.set(id, (counts.get(id) || 0) + 1); });
  const profiles = new Map(profileSnap.docs.map(doc => [doc.id, doc.data()]));
  const view = (id: string) => { const profile = profiles.get(id); return profile ? { approved: profile.approved === true, block: profile.block, unblock: profile.unblock, verifiedAt: profile.verifiedAt ?? null, verifiedBy: profile.verifiedBy ?? null, updatedAt: profile.updatedAt ?? null } : null; };
  const models = [...catalog.values()].map(model => ({ modelId: model.id, manufacturer: model.manufacturer, name: model.name, protocol: model.protocol, trackers: counts.get(model.id) || 0, profile: view(model.id) }))
    .sort((a, b) => `${a.manufacturer} ${a.name}`.localeCompare(`${b.manufacturer} ${b.name}`));
  // Perfil cujo ID não é de nenhum modelo do catálogo: nenhum rastreador o usa por modelo, provavelmente criado com o ID errado.
  const orphans = [...profiles.keys()].filter(id => !catalog.has(id)).map(id => ({ modelId: id, trackers: counts.get(id) || 0, profile: view(id) }));
  res.set('Cache-Control', 'no-store').json({ ok: true, data: { models, orphans } });
});
// Comandos que o Traccar oferece para o protocolo do modelo (para escolher em vez de digitar).
adminTraccarRouter.get('/blocking-profiles/commands', async (req, res) => {
  const protocol = String(req.query.protocol || '');
  if (!/^[a-z0-9]{2,40}$/i.test(protocol)) return res.status(400).json({ ok: false, error: 'Protocolo inválido.' });
  try {
    const types = await traccarClient.getCommandTypesByProtocol(protocol);
    res.set('Cache-Control', 'no-store').json({ ok: true, data: { source: 'traccar', types: [...new Set(types)].sort() } });
  } catch {
    res.set('Cache-Control', 'no-store').json({ ok: true, data: { source: 'fallback', types: FALLBACK_BLOCKING_TYPES } });
  }
});
adminTraccarRouter.delete('/blocking-profiles/:modelId', async (req, res) => {
  const modelId = String(req.params.modelId || '');
  if (!/^[a-z0-9-]{3,100}$/.test(modelId)) return res.status(400).json({ ok: false, error: 'Modelo inválido.' });
  // Sem filtro no servidor: consulta com filtro em collection group exigiria um índice só para isto.
  const all = await adminDb.collectionGroup('trackers').select('modelId').get();
  if (all.docs.some(doc => doc.get('modelId') === modelId)) return res.status(409).json({ ok: false, error: 'Há rastreadores deste modelo. Desative a homologação em vez de remover o perfil.' });
  await adminDb.doc(`tracker_blocking_profiles/${modelId}`).delete();
  await adminDb.collection('platform_audit_logs').add({ userId: req.authUser!.uid, event: 'tracker.profile.deleted', modelId, timestamp: FieldValue.serverTimestamp() });
  res.json({ ok: true });
});
adminTraccarRouter.put('/blocking-profiles/:modelId', async (req, res) => {
  const modelId = String(req.params.modelId || '');
  const validCommand = (value: any) => value && typeof value.type === 'string' && /^[a-zA-Z][a-zA-Z0-9]{1,40}$/.test(value.type)
    && (value.attributes === undefined || (value.attributes && typeof value.attributes === 'object' && !Array.isArray(value.attributes)
      && Object.keys(value.attributes).length <= 10 && Object.entries(value.attributes).every(([key, item]) => /^[a-zA-Z][a-zA-Z0-9]{0,40}$/.test(key) && key !== 'noQueue' && (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean'))));
  if (!/^[a-z0-9-]{3,100}$/.test(modelId) || !validCommand(req.body?.block) || !validCommand(req.body?.unblock) || typeof req.body?.approved !== 'boolean') return res.status(400).json({ ok: false, error: 'Perfil inválido.' });
  // Duas etapas: homologar só o que já foi salvo como rascunho (mesmos comandos), nunca direto do formulário.
  if (req.body.approved === true) {
    const draft = await adminDb.doc(`tracker_blocking_profiles/${modelId}`).get();
    if (!draft.exists || !sameBlockingCommands(draft.data() as any, req.body)) return res.status(409).json({ ok: false, error: 'Salve os comandos como rascunho antes de homologar.' });
  }
  const data = { modelId, approved: req.body.approved, block: { type: req.body.block.type, attributes: req.body.block.attributes || {} }, unblock: { type: req.body.unblock.type, attributes: req.body.unblock.attributes || {} }, verifiedAt: req.body.approved ? Date.now() : null, verifiedBy: req.authUser!.uid, updatedAt: Date.now() };
  await adminDb.doc(`tracker_blocking_profiles/${modelId}`).set(data);
  await adminDb.collection('platform_audit_logs').add({ userId: req.authUser!.uid, event: 'tracker.profile.updated', modelId, approved: data.approved, timestamp: FieldValue.serverTimestamp() });
  res.json({ ok: true, data });
});
adminTraccarRouter.get('/status', async (_req, res) => {
  const cfg = getTraccarConfig(); const errors = validateTraccarConfig(cfg); const started = Date.now(); let reachable = false; let authenticated = false;
  try { await traccarClient.health(); reachable = true; } catch { /* diagnostic */ }
  try { await traccarClient.request('/devices?limit=1', { operation: 'adminAuthTest' }); authenticated = true; } catch { /* diagnostic */ }
  res.json({ ok: true, data: { configured: errors.length === 0, reachable, authenticated, rest: { connected: reachable && authenticated, latencyMs: Date.now() - started }, realtime: traccarRealtimeService.diagnostics, webUrl: cfg.webUrl || null } });
});
adminTraccarRouter.post('/test', async (_req, res) => { const started = Date.now(); try { await traccarClient.request('/devices?limit=1', { operation: 'adminConnectionTest' }); res.json({ ok: true, data: { connected: true, latencyMs: Date.now() - started } }); } catch (error) { res.status(502).json({ ok: false, error: (error as Error).message }); } });
adminTraccarRouter.post('/test-websocket', async (_req, res) => { try { await traccarRealtimeService.start(); res.json({ ok: true, data: traccarRealtimeService.diagnostics }); } catch (error) { res.status(502).json({ ok: false, error: (error as Error).message }); } });
adminTraccarRouter.post('/test-write', async (_req, res) => { const cfg = getTraccarConfig(); if (!cfg.writeTestEnabled) return res.status(403).json({ ok: false, error: 'Teste de escrita desabilitado por configuração.' }); const uniqueId = `99999${Date.now()}`.slice(-15).padStart(15, '9'); let id: number | undefined; try { const device = await traccarClient.createDevice({ name: `KTagFinder-write-test-${Date.now()}`, uniqueId, disabled: true, model: 'TEST', category: 'TEST', attributes: { platformSource: cfg.platformSource, temporary: true } }); id = device.id; await traccarClient.getDevice(id); res.json({ ok: true, data: { created: true, read: true, cleaned: true } }); } catch (error) { res.status(502).json({ ok: false, error: (error as Error).message }); } finally { if (id) await traccarClient.deleteDevice(id).catch(() => undefined); } });
