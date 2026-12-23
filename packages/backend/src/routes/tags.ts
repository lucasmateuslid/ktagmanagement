import { Router } from 'express';
import { isTraccarTagModel } from '@ktag/shared';
import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { adminDb } from '../services/firebaseAdmin.js';
import { encryptKtagSecret } from '../services/ktagSecrets.js';
import { traccarClient, TraccarHttpError } from '../services/traccarClient.js';
import { xadTagRepository } from '../repositories/xadtagRepository.js';
import { traccarRealtimeService } from '../services/traccarRealtimeService.js';
import { installationTypeAfterTagRemoval } from '../domain/installationType.js';
import { invalidateVehicleCache } from '../services/vehicleListCache.js';
import { normalizeKtagImei, reconcileKtagTraccar } from '../services/ktagTraccarService.js';

export const tagsRouter = Router();
tagsRouter.use(requireAuth);
const tenant = (req: any) => { const value = String(req.tenantId || ''); if (!value || value === 'admin' || value === '__apex__') throw Object.assign(new Error('Empresa inválida.'), { status: 400 }); return value; };
const clean = (value: Record<string, unknown>) => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined));

tagsRouter.post('/', requirePermission('ACTION_TAGS_MANAGE', ['admin', 'moderator']), async (req, res) => {
  try {
    const tid = tenant(req); const body = req.body || {}; if (isTraccarTagModel(body.type)) return res.status(400).json({ ok: false, error: 'Use a integração Traccar (XADTAG/H-TAG) para este tipo.' });
    const id = String(body.id || crypto.randomUUID()); const name = String(body.name || '').trim(); const accessoryId = String(body.accessoryId || '').trim();
    if (!name || !accessoryId) return res.status(400).json({ ok: false, error: 'Nome e Serial Number são obrigatórios.' });
    const duplicate = await adminDb.collection(`tenants/${tid}/tags`).where('accessoryId', '==', accessoryId).limit(1).get(); if (!duplicate.empty) return res.status(409).json({ ok: false, error: 'Serial Number já cadastrado.' });
    const tenantDoc = await adminDb.doc(`tenants/${tid}`).get(); const tagLimit = Number(tenantDoc.get('settings.limiteTags') || 0); if (tagLimit > 0) { const count = await adminDb.collection(`tenants/${tid}/tags`).count().get(); if (count.data().count >= tagLimit) return res.status(409).json({ ok: false, error: 'Limite de tags da empresa atingido.' }); }
    const imei = body.imei ? normalizeKtagImei(String(body.imei)) : undefined;
    if (imei && (await adminDb.doc(`traccar_ktag_identifiers/${imei}`).get()).exists) return res.status(409).json({ ok: false, error: 'IMEI já cadastrado.' });
    const data = clean({ type: 'K_TAG', name, accessoryId, imei, traccarUniqueId: imei, integrationStatus: imei ? 'pending' : undefined,
      powerType: body.powerType, batteryWarrantyYears: body.batteryWarrantyYears, batteryStartedAt: body.batteryStartedAt,
      batteryStartSource: body.batteryStartedAt ? 'manual' : undefined,
      hashedAdvKey: body.hashedAdvKey ? encryptKtagSecret(tid, body.hashedAdvKey) : undefined,
      privateKey: body.privateKey ? encryptKtagSecret(tid, body.privateKey) : undefined,
      createdAt: Number(body.createdAt) || Date.now(), updatedAt: Date.now() });
    const tagRef = adminDb.doc(`tenants/${tid}/tags/${id}`);
    await adminDb.runTransaction(async tx => {
      const ownerRef = imei ? adminDb.doc(`traccar_ktag_identifiers/${imei}`) : null;
      const xadRef = imei ? adminDb.doc(`xadtag_identifiers/${createHash('sha256').update(imei).digest('hex')}`) : null;
      const trackerRef = imei ? adminDb.doc(`traccar_tracker_identifiers/${imei}`) : null;
      const [existing, owner, xad, tracker] = await Promise.all([tx.get(tagRef), ownerRef ? tx.get(ownerRef) : null, xadRef ? tx.get(xadRef) : null, trackerRef ? tx.get(trackerRef) : null]);
      if (existing.exists) throw Object.assign(new Error('Tag já cadastrada.'), { status: 409 });
      if (owner?.exists || xad?.exists || tracker?.exists) throw Object.assign(new Error('IMEI já reservado por outro equipamento.'), { status: 409 });
      tx.create(tagRef, data);
      if (ownerRef) tx.create(ownerRef, { tenantId: tid, tagId: id, imei, updatedAt: Date.now() });
    });
    await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, action: 'CREATE', entity: 'Tag', entityId: id, timestamp: FieldValue.serverTimestamp() });
    const integration = imei ? await reconcileKtagTraccar(tid, id, imei) : null;
    if (integration?.status === 'registered') await traccarRealtimeService.refreshMapping();
    res.status(integration?.status === 'pending' ? 202 : 201).json({ ok: true, data: { id, type: 'K_TAG', name, accessoryId, imei, integrationStatus: integration?.status } });
  } catch (error: any) { res.status(error.status || 500).json({ ok: false, error: error.message || 'Falha ao criar tag.' }); }
});

tagsRouter.put('/:id', requirePermission('ACTION_TAGS_MANAGE', ['admin', 'moderator']), async (req, res) => {
  try {
    const tid = tenant(req); const ref = adminDb.doc(`tenants/${tid}/tags/${req.params.id}`); const current = await ref.get(); if (!current.exists) return res.status(404).json({ ok: false, error: 'Tag não encontrada.' });
    if (isTraccarTagModel(current.get('type')) || isTraccarTagModel(current.get('equipmentType'))) return res.status(400).json({ ok: false, error: 'Use a integração Traccar (XADTAG/H-TAG) para este tipo.' });
    const body = req.body || {}; const accessoryId = String(body.accessoryId || current.get('accessoryId') || '').trim(); const duplicate = await adminDb.collection(`tenants/${tid}/tags`).where('accessoryId', '==', accessoryId).limit(2).get(); if (duplicate.docs.some(doc => doc.id !== ref.id)) return res.status(409).json({ ok: false, error: 'Serial Number já cadastrado.' });
    const manualBatteryStartedAt = Number(body.batteryStartedAt);
    const imei = body.imei ? normalizeKtagImei(String(body.imei)) : undefined;
    if (imei && current.get('imei') && imei !== current.get('imei')) return res.status(409).json({ ok: false, error: 'Para alterar o IMEI de uma K-TAG integrada, revise o vínculo antes.' });
    await ref.update(clean({ name: String(body.name || current.get('name') || '').trim(), accessoryId, powerType: body.powerType, batteryWarrantyYears: body.batteryWarrantyYears, ...(Number.isFinite(manualBatteryStartedAt) && manualBatteryStartedAt > 0 ? { batteryStartedAt: manualBatteryStartedAt, batteryStartSource: 'manual' } : {}), hashedAdvKey: body.hashedAdvKey ? encryptKtagSecret(tid, body.hashedAdvKey) : undefined, privateKey: body.privateKey ? encryptKtagSecret(tid, body.privateKey) : undefined, updatedAt: Date.now() }));
    const integration = imei ? await reconcileKtagTraccar(tid, ref.id, imei) : null;
    if (integration?.status === 'registered') await traccarRealtimeService.refreshMapping();
    await adminDb.collection(`tenants/${tid}/audit_logs`).add({ userId: req.authUser!.uid, action: 'UPDATE', entity: 'Tag', entityId: ref.id, timestamp: FieldValue.serverTimestamp() }); res.json({ ok: true, data: { id: ref.id, name: String(body.name || current.get('name') || '').trim(), accessoryId, imei: imei || current.get('imei'), integrationStatus: integration?.status || current.get('integrationStatus') } });
  } catch (error: any) { res.status(error.status || 500).json({ ok: false, error: error.message || 'Falha ao atualizar tag.' }); }
});

tagsRouter.delete('/:id', requirePermission('ACTION_TAGS_MANAGE', ['admin', 'moderator']), async (req, res) => {
  try {
    const tid = tenant(req); const ref = adminDb.doc(`tenants/${tid}/tags/${req.params.id}`); const snap = await ref.get(); if (!snap.exists) return res.status(404).json({ ok: false, error: 'Tag não encontrada.' }); const data = snap.data() || {}; const now = Date.now();
    await ref.update({ deletionStatus: 'pending', deletionRequestedAt: now, deletionRequestedBy: req.authUser!.uid });
    if (Number.isInteger(data.traccarDeviceId)) {
      try { await traccarClient.deleteDevice(data.traccarDeviceId); } catch (error) {
        if (!(error instanceof TraccarHttpError && error.status === 404)) {
          await ref.update({ deletionStatus: 'error', deletionError: (error as Error).message, deletionLastAttemptAt: Date.now(), updatedAt: Date.now() });
          console.warn(JSON.stringify({ event: 'tag.deletion.queued', tenantId: tid, tagId: ref.id, traccarDeviceId: data.traccarDeviceId, error: (error as Error).message }));
          return res.status(202).json({ ok: true, data: { id: ref.id, pending: true }, message: 'Traccar indisponível. A exclusão foi agendada e será concluída automaticamente.' });
        }
      }
    }
    await adminDb.runTransaction(async tx => {
      const vehicleQuery = await tx.get(adminDb.collection(`tenants/${tid}/vehicles`).where('tagId', '==', ref.id).limit(1)); const vehicle = vehicleQuery.docs[0];
      if (vehicle) { const assignmentId = String(vehicle.get('activeTrackingAssignmentId') || data.activeTrackingAssignmentId || ''); if (assignmentId) { const assignmentRef = adminDb.doc(`tenants/${tid}/tracking_assignments/${assignmentId}`); const assignment = await tx.get(assignmentRef); if (assignment.exists && assignment.get('endedAt') === null) tx.update(assignmentRef, { endedAt: now, endedBy: req.authUser!.uid, endReason: 'tag_deleted' }); } tx.update(vehicle.ref, { tagId: FieldValue.delete(), installationType: installationTypeAfterTagRemoval(vehicle.get('trackerId')), activeTrackingAssignmentId: null, trackingLinkedAt: FieldValue.delete(), lastPosition: FieldValue.delete(), updatedAt: now, updatedBy: req.authUser!.uid }); }
      tx.set(adminDb.collection(`tenants/${tid}/audit_logs`).doc(), { userId: req.authUser!.uid, action: 'DELETE', entity: 'Tag', entityId: ref.id, providerDeviceDeleted: Boolean(data.traccarDeviceId), timestamp: FieldValue.serverTimestamp() });
    });
    // O veículo já mudou: limpa o cache antes dos passos seguintes, que podem falhar sem desfazer isso.
    invalidateVehicleCache(tid);
    if (isTraccarTagModel(data.type) || isTraccarTagModel(data.equipmentType)) await xadTagRepository.remove({ id: ref.id, ...data } as any); else {
      await ref.delete();
      if (data.imei) {
        const ownerRef = adminDb.doc(`traccar_ktag_identifiers/${data.imei}`);
        const owner = await ownerRef.get();
        if (owner.get('tenantId') === tid && owner.get('tagId') === ref.id) await ownerRef.delete();
      }
    }
    await traccarRealtimeService.refreshMapping(); res.json({ ok: true, data: { id: ref.id } });
  } catch (error: any) { res.status(error.status || 500).json({ ok: false, error: error.message || 'Falha ao excluir tag.' }); }
});
