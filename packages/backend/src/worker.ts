import { config as dotenvConfig } from 'dotenv';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import webpush from 'web-push';
import { isTraccarTagModel } from '@ktag/shared';
import { adminDb } from './services/firebaseAdmin.js';
import { traccarClient, TraccarHttpError } from './services/traccarClient.js';
import { xadTagRepository } from './repositories/xadtagRepository.js';
import { refreshAllActiveTenants } from './services/fleetRefreshService.js';
import { reconcileKtagTraccar } from './services/ktagTraccarService.js';
import { purgeTagHistory, tagHistoryMode } from './repositories/tagHistoryPostgres.js';
import { ktagPollIntervalMs } from './config/workerSchedule.js';
import { processBlockingSchedules } from './services/blockingSchedule.js';
import { processAnchors, watchAnchors } from './services/vehicleAnchor.js';

dotenvConfig({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env') });
dotenvConfig({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env.local'), override: false });

const positive = (name: string, fallback: number) => { const value = Number(process.env[name] ?? fallback); return Number.isFinite(value) && value > 0 ? value : fallback; };
const RETENTION_DAYS = positive('KTAG_HISTORY_RETENTION_DAYS', 30);
const RETENTION_MS = RETENTION_DAYS * 86_400_000;
const POLL_MS = ktagPollIntervalMs();
async function deleteSnapshotInChunks(docs: FirebaseFirestore.QueryDocumentSnapshot[]) {
  for (let offset = 0; offset < docs.length; offset += 450) {
    const batch = adminDb.batch();
    docs.slice(offset, offset + 450).forEach(doc => batch.delete(doc.ref));
    await batch.commit();
  }
}

async function cleanup() {
  const cutoff = Date.now() - RETENTION_MS;
  const historyMode = tagHistoryMode();
  if (historyMode !== 'firestore') await purgeTagHistory(cutoff);
  const tenants = await adminDb.collection('tenants').where('active', '==', true).get();
  for (const tenant of tenants.docs) {
    if (historyMode !== 'postgres') {
      const expired = await tenant.ref.collection('tag_history').where('savedAt', '<', cutoff).get();
      await deleteSnapshotInChunks(expired.docs);
    }
    // Compatibilidade com registros antigos por veículo. Custa ~2 leituras por
    // veículo por dia; ligue só se ainda houver vehicles/*/history a expirar.
    if (process.env.LEGACY_VEHICLE_HISTORY_CLEANUP === 'true') {
      const vehicles = await tenant.ref.collection('vehicles').get();
      for (const vehicle of vehicles.docs) {
        const legacy = await vehicle.ref.collection('history').where('savedAt', '<', cutoff).get();
        await deleteSnapshotInChunks(legacy.docs);
      }
    }
  }
}

const saoPauloParts = () => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).formatToParts().filter(part => part.type !== 'literal').map(part => [part.type, part.value]));

async function acquireDailyBillingLease(day: string) {
  const ref = adminDb.doc('system_job_leases/daily_billing_enforcement');
  const now = Date.now(); const owner = randomUUID();
  return adminDb.runTransaction(async tx => {
    const current = await tx.get(ref);
    if (current.get('completedDay') === day || Number(current.get('leaseUntil') || 0) > now) return false;
    tx.set(ref, { owner, day, acquiredAt: now, leaseUntil: now + 30 * 60_000 }, { merge: true });
    return true;
  });
}

const asMillis = (value: unknown) => value instanceof Timestamp ? value.toMillis() : Number(value || 0);

async function notifySuspendedTenant(tenantId: string) {
  const publicKey = process.env.VAPID_PUBLIC_KEY; const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) { console.warn(JSON.stringify({ event: 'billing.push.skipped', tenantId, reason: 'vapid_not_configured' })); return; }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@ktagfinder.app', publicKey, privateKey);
  const users = await adminDb.collection(`tenants/${tenantId}/users`).where('role', 'in', ['admin', 'admin_tecnico']).get();
  const targets = new Set(users.docs.filter(doc => doc.get('notificationPreferences.billingUpdates') !== false).map(doc => String(doc.get('id') || doc.id)));
  if (!targets.size) return;
  const subscriptions = await adminDb.collection('push_subscriptions').where('tenantId', '==', tenantId).get();
  const payload = JSON.stringify({ title: 'Empresa suspensa por inadimplência', body: 'Seu acesso foi suspenso por fatura em atraso há mais de 7 dias. Regularize para reativar.', url: '/#/billing', icon: '/icon-192.png' });
  await Promise.all(subscriptions.docs.filter(doc => targets.has(String(doc.get('userId') || ''))).map(async doc => {
    try { await webpush.sendNotification(doc.get('subscription'), payload); }
    catch (error: any) { if (error?.statusCode === 404 || error?.statusCode === 410) await doc.ref.delete(); else console.error(JSON.stringify({ event: 'billing.push.failed', tenantId, error: error?.message || String(error) })); }
  }));
}

async function enforceBilling() {
  const parts = saoPauloParts(); const day = `${parts.year}-${parts.month}-${parts.day}`;
  if (Number(parts.hour) * 60 + Number(parts.minute) < 210 || !await acquireDailyBillingLease(day)) return;
  let suspended = 0;
  try {
    const cutoff = Date.now() - 7 * 86_400_000;
    const tenants = await adminDb.collection('tenants').where('billing.status', '==', 'overdue').get();
    for (const tenant of tenants.docs) {
      if (tenant.get('active') === false) continue;
      const invoices = await tenant.ref.collection('invoices').where('status', '==', 'OVERDUE').orderBy('dueDate', 'asc').limit(1).get();
      const oldestOverdue = asMillis(invoices.docs[0]?.get('dueDate'));
      if (!oldestOverdue || oldestOverdue >= cutoff) continue;
      const batch = adminDb.batch(); const now = Date.now();
      batch.update(tenant.ref, { active: false, updatedAt: now });
      batch.set(tenant.ref.collection('public_settings').doc('meta'), { active: false }, { merge: true });
      batch.set(tenant.ref.collection('audit_logs').doc(), { id: randomUUID(), userId: 'VPS_BILLING_WORKER', userName: 'Sistema', userEmail: '', action: 'SUSPEND', entity: 'Tenant', entityId: tenant.id, details: 'Suspensão automática por inadimplência > 7d', timestamp: now });
      batch.set(adminDb.collection('system_audit_logs').doc(), { id: randomUUID(), userId: 'VPS_BILLING_WORKER', userName: 'Sistema', userEmail: '', action: 'SUSPEND', entity: 'Tenant', entityId: tenant.id, details: 'Suspensão automática por inadimplência > 7d', timestamp: now });
      await batch.commit(); await notifySuspendedTenant(tenant.id); suspended++;
    }
    await adminDb.doc('system_job_leases/daily_billing_enforcement').set({ completedDay: day, completedAt: Date.now(), suspended, leaseUntil: 0 }, { merge: true });
    console.info(JSON.stringify({ event: 'billing.enforcement.completed', day, suspended }));
  } catch (error) {
    console.error(JSON.stringify({ event: 'billing.enforcement.failed', day, error: (error as Error).message }));
  }
}
async function retryPendingDeletions() {
  const tenants = await adminDb.collection('tenants').where('active', '==', true).get();
  for (const tenant of tenants.docs) {
    const pending = await tenant.ref.collection('tags').where('deletionStatus', 'in', ['pending', 'error']).get();
    for (const doc of pending.docs) {
      const data = doc.data(); try {
        if (Number.isInteger(data.traccarDeviceId)) { try { await traccarClient.deleteDevice(data.traccarDeviceId); } catch (error) { if (!(error instanceof TraccarHttpError && error.status === 404)) throw error; } }
        const vehicles = await tenant.ref.collection('vehicles').where('tagId', '==', doc.id).get(); const batch = adminDb.batch(); vehicles.docs.forEach(vehicle => { const assignmentId = String(vehicle.get('activeTrackingAssignmentId') || data.activeTrackingAssignmentId || ''); if (assignmentId) batch.update(tenant.ref.collection('tracking_assignments').doc(assignmentId), { endedAt: Date.now(), endedBy: 'vps-worker', endReason: 'tag_deleted_retry' }); batch.update(vehicle.ref, { tagId: FieldValue.delete(), activeTrackingAssignmentId: null, lastPosition: FieldValue.delete(), updatedAt: Date.now() }); }); await batch.commit();
        if (isTraccarTagModel(data.type) || isTraccarTagModel(data.equipmentType)) await xadTagRepository.remove({ id: doc.id, ...data } as any); else {
          await doc.ref.delete();
          if (data.imei) {
            const ownerRef = adminDb.doc(`traccar_ktag_identifiers/${data.imei}`);
            const owner = await ownerRef.get();
            if (owner.get('tenantId') === tenant.id && owner.get('tagId') === doc.id) await ownerRef.delete();
          }
        }
        await tenant.ref.collection('audit_logs').add({ userId: 'vps-worker', action: 'DELETE', entity: 'Tag', entityId: doc.id, result: 'retry_success', timestamp: FieldValue.serverTimestamp() });
      } catch (error) { await doc.ref.update({ deletionStatus: 'error', deletionError: (error as Error).message, deletionLastAttemptAt: Date.now() }); }
    }
  }
}
async function retryPendingKtagRegistrations() {
  const tenants = await adminDb.collection('tenants').where('active', '==', true).get();
  for (const tenant of tenants.docs) {
    const pending = await tenant.ref.collection('tags').where('integrationStatus', '==', 'pending').get();
    for (const tag of pending.docs) {
      if (tag.get('type') !== 'K_TAG' || !tag.get('imei')) continue;
      try { await reconcileKtagTraccar(tenant.id, tag.id, String(tag.get('imei'))); }
      catch (error) { console.warn(JSON.stringify({ event: 'ktag.traccar.retry_failed', tenantId: tenant.id, tagId: tag.id, error: (error as Error).message })); }
    }
  }
}

console.info(JSON.stringify({ event: 'fleet.worker.started', pollMinutes: POLL_MS / 60_000, retentionDays: RETENTION_DAYS, billingTimeZone: 'America/Sao_Paulo' }));
let stopping = false;
const running = new Map<string, Promise<void>>();
const run = (name: string, task: () => Promise<unknown>) => {
  if (stopping || running.has(name)) return;
  const promise = Promise.resolve().then(task).catch(error => {
    console.error(JSON.stringify({ event: 'fleet.worker.task_failed', task: name, error: (error as Error).message }));
  }).then(() => { running.delete(name); });
  running.set(name, promise);
};
const cycle = () => { run('fleet', refreshAllActiveTenants); run('deletions', retryPendingDeletions); run('ktag_registration', retryPendingKtagRegistrations); };
cycle(); run('cleanup', cleanup); run('billing', enforceBilling); run('blocking_schedules', processBlockingSchedules);
const stopAnchorWatch = watchAnchors();
const timers = [setInterval(cycle, POLL_MS), setInterval(() => run('cleanup', cleanup), 24 * 3_600_000),
  setInterval(() => run('billing', enforceBilling), 15 * 60_000),
  setInterval(() => run('blocking_schedules', processBlockingSchedules), 60_000),
  // Âncora: a cada 20 s compara a posição atual com o raio (a lista de armadas vem de um ouvinte, sem leitura a cada rodada).
  setInterval(() => run('anchors', () => processAnchors()), 20_000)];
const shutdown = (signal: string) => {
  if (stopping) return;
  stopping = true; timers.forEach(clearInterval); stopAnchorWatch();
  console.info(JSON.stringify({ event: 'fleet.worker.stopping', signal, running: [...running.keys()] }));
  const timeout = setTimeout(() => process.exit(1), 25_000);
  void Promise.allSettled([...running.values()]).then(() => { clearTimeout(timeout); process.exit(0); });
};
process.once('SIGTERM', () => shutdown('SIGTERM')); process.once('SIGINT', () => shutdown('SIGINT'));
