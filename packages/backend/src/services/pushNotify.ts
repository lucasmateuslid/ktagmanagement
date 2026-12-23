import webpush from 'web-push';
import { adminDb } from './firebaseAdmin.js';

export interface PushPayload { title: string; body: string; url?: string }

/**
 * Web Push para usuários de uma empresa. O conteúdo vai cifrado de ponta a ponta até o aparelho.
 * Sem chaves VAPID no ambiente nada é enviado e o motivo fica no log. Devolve quantos envios deram certo.
 */
export async function sendPushToUsers(tenantId: string, userIds: Iterable<string>, payload: PushPayload): Promise<{ sent: number; reason?: string }> {
  const targets = new Set([...userIds].filter(Boolean));
  const publicKey = process.env.VAPID_PUBLIC_KEY; const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) { console.warn(JSON.stringify({ event: 'push.skipped', tenantId, reason: 'vapid_not_configured' })); return { sent: 0, reason: 'vapid_not_configured' }; }
  if (!targets.size) return { sent: 0, reason: 'no_recipients' };
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@ktagfinder.app', publicKey, privateKey);
  const subscriptions = await adminDb.collection('push_subscriptions').where('tenantId', '==', tenantId).get();
  const message = JSON.stringify({ title: payload.title, body: payload.body, url: payload.url || '/', icon: '/icon-192.png' });
  let sent = 0;
  await Promise.all(subscriptions.docs.filter(doc => targets.has(String(doc.get('userId') || ''))).map(async doc => {
    try { await webpush.sendNotification(doc.get('subscription'), message); sent++; }
    catch (error: any) {
      if (error?.statusCode === 404 || error?.statusCode === 410) await doc.ref.delete().catch(() => undefined);
      else console.warn(JSON.stringify({ event: 'push.failed', tenantId, error: error?.message || String(error) }));
    }
  }));
  return { sent, ...(sent ? {} : { reason: 'no_subscriptions' }) };
}
