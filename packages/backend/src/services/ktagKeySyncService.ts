import { adminDb } from './firebaseAdmin.js';
import { normalizeKtagSerial } from './ktagFleetUtils.js';
import { decryptKtagSecret, encryptKtagSecret } from './ktagSecrets.js';

export type KtagRefreshItem = {
  doc: FirebaseFirestore.DocumentSnapshot;
  accessoryId: string;
  hashedAdvKey: string;
  privateKey: string;
};

export type KtagKeySyncSummary = {
  updated: number;
  unchanged: number;
  notFound: number;
  invalid: number;
  /** A consulta nem foi feita: o login foi recusado há menos de `KTAG_KEYS_BACKOFF_MS`. */
  skipped?: 'backoff';
  /** Código do corpo da resposta quando o fornecedor recusou o login (500 = usuário/senha errados). */
  rejectedCode?: number;
};

/** Depois de uma recusa de login, não insiste por 24 h: repetir só adiciona tentativas erradas na conta do fornecedor. */
export const KTAG_KEYS_BACKOFF_MS = 24 * 60 * 60_000;
/** As credenciais são únicas da plataforma (KTAG_API_USER/PASS), então o recuo vale para todos os tenants. */
let rejectedUntil = 0;
export const resetKtagKeySyncBackoff = () => { rejectedUntil = 0; };

export async function syncKtagKeysForTenant(tenantId: string, items: KtagRefreshItem[], now = Date.now()): Promise<KtagKeySyncSummary> {
  const username = process.env.KTAG_API_USER; const password = process.env.KTAG_API_PASS;
  if (!username || !password || !items.length) return { updated: 0, unchanged: 0, notFound: 0, invalid: 0 };
  if (now < rejectedUntil) return { updated: 0, unchanged: 0, notFound: 0, invalid: 0, skipped: 'backoff' };

  const response = await fetch(process.env.KTAG_KEYS_API_URL || 'https://api.gps308.com/tag/system/tag/device/keysByLogin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'KTagManagerPro/5.1 FleetRefresh' },
    body: JSON.stringify({ username, password }),
    signal: AbortSignal.timeout(20_000),
  });
  const payload: any = await response.json().catch(() => null);
  if (!response.ok || Number(payload?.code) !== 200) {
    // O fornecedor responde HTTP 200 com `code: 500` no corpo quando usuário/senha estão errados.
    if (Number(payload?.code) === 500) {
      rejectedUntil = now + KTAG_KEYS_BACKOFF_MS;
      console.warn(JSON.stringify({ event: 'fleet.ktag.keys_sync_rejected', tenantId, code: 500, reason: 'login recusado pelo fornecedor', retryAfterHours: KTAG_KEYS_BACKOFF_MS / 3_600_000 }));
      return { updated: 0, unchanged: 0, notFound: 0, invalid: 0, rejectedCode: 500 };
    }
    throw new Error(`Sincronização K-TAG respondeu código ${payload?.code || response.status}.`);
  }

  const remoteBySerial = new Map<string, any>();
  for (const remote of Array.isArray(payload?.data?.list) ? payload.data.list : []) {
    const serial = normalizeKtagSerial(remote?.sn);
    if (serial) remoteBySerial.set(serial, remote);
  }

  const summary: KtagKeySyncSummary = { updated: 0, unchanged: 0, notFound: 0, invalid: 0 };
  let batch = adminDb.batch(); let pending = 0;
  for (const item of items) {
    const remote = remoteBySerial.get(normalizeKtagSerial(item.accessoryId));
    if (!remote) { summary.notFound++; continue; }
    const hashedAdvKey = String(remote.hashedAdvKey || '').trim(); const privateKey = String(remote.privateKey || '').trim();
    if (!hashedAdvKey || !privateKey) { summary.invalid++; continue; }
    if (item.hashedAdvKey === hashedAdvKey && item.privateKey === privateKey) {
      batch.update(item.doc.ref, { ktagKeysSyncedAt: Date.now() });
      summary.unchanged++; pending++;
      if (pending >= 400) { await batch.commit(); batch = adminDb.batch(); pending = 0; }
      continue;
    }

    item.hashedAdvKey = hashedAdvKey; item.privateKey = privateKey;
    batch.update(item.doc.ref, {
      hashedAdvKey: encryptKtagSecret(tenantId, hashedAdvKey),
      privateKey: encryptKtagSecret(tenantId, privateKey),
      ktagKeysSyncedAt: Date.now(),
    });
    summary.updated++; pending++;
    if (pending >= 400) { await batch.commit(); batch = adminDb.batch(); pending = 0; }
  }
  if (pending) await batch.commit();
  return summary;
}

export function makeKtagRefreshItem(tenantId: string, doc: FirebaseFirestore.DocumentSnapshot): KtagRefreshItem {
  return {
    doc,
    accessoryId: normalizeKtagSerial(doc.get('accessoryId')),
    hashedAdvKey: decryptKtagSecret(tenantId, doc.get('hashedAdvKey')),
    privateKey: decryptKtagSecret(tenantId, doc.get('privateKey')),
  };
}
