import { normalizeKtagSnapshot } from './ktagHistoryCapture.js';

export type KtagKeyedItem = { hashedAdvKey: string };

export const normalizeKtagSerial = (value: unknown) => String(value || '').trim();

export const shouldSyncKtagKeys = (item: { hashedAdvKey: string; privateKey: string; syncedAt?: number }, now = Date.now()) =>
  !item.hashedAdvKey || !item.privateKey || !item.syncedAt || now - item.syncedAt >= 24 * 60 * 60_000;

/** Chaves duplicadas não identificam um equipamento de forma inequívoca. */
export function duplicateKtagKeys(items: KtagKeyedItem[]) {
  const seen = new Set<string>(); const duplicates = new Set<string>();
  for (const item of items) {
    if (seen.has(item.hashedAdvKey)) duplicates.add(item.hashedAdvKey);
    seen.add(item.hashedAdvKey);
  }
  return duplicates;
}

/** Associa pela chave e escolhe a posição válida mais recente, independentemente da ordem. */
export function pairKtagResults<T extends KtagKeyedItem>(items: T[], results: Array<Record<string, unknown>>) {
  const duplicates = duplicateKtagKeys(items);
  const byKey = new Map(items.filter(item => !duplicates.has(item.hashedAdvKey)).map(item => [item.hashedAdvKey, item]));
  const latest = new Map<string, { item: T; raw: Record<string, unknown>; timestamp: number }>();
  const fallbackKey = items.length === 1 ? items[0].hashedAdvKey : '';
  for (const raw of results) {
    if (!raw) continue;
    const key = String(raw.key || fallbackKey); const item = byKey.get(key);
    const point = normalizeKtagSnapshot(raw);
    if (!item || !point) continue;
    if (!latest.has(key) || point.timestamp > latest.get(key)!.timestamp) latest.set(key, { item, raw, timestamp: point.timestamp });
  }
  return [...latest.values()].map(({ item, raw }) => ({ item, raw }));
}

/** Mensagem registrada quando a consulta ao fornecedor foi feita mas ele não devolveu ponto para a chave. */
export const KTAG_NO_NEW_POINT_MESSAGE = 'K-TAG não retornou posição para este equipamento.';
/** Acima disso, "sem ponto novo" deixa de ser rotina e passa a ser suspeita (chave quebrada ou tag parada). */
export const NO_NEW_POINT_SUSPECT_AFTER_MS = 7 * 86_400_000;
export type RefreshEntryStatus = 'updated' | 'unchanged' | 'no_tag' | 'no_position' | 'error';

/**
 * Status de uma linha do relatório da rodada. "Sem ponto novo" com posição recente é o caso comum de uma tag
 * que simplesmente não reportou desde a última rodada; só aparece como erro quando passa de 7 dias ou nunca houve posição.
 */
export function classifyRefreshEntry(input: {
  hasTarget: boolean; error?: string; locationTimestamp: number | null; updated: boolean; now?: number;
}): { status: RefreshEntryStatus; note?: string } {
  if (!input.hasTarget) return { status: 'no_tag' };
  if (input.error) {
    const recent = input.locationTimestamp != null && input.locationTimestamp > 0
      && (input.now ?? Date.now()) - input.locationTimestamp <= NO_NEW_POINT_SUSPECT_AFTER_MS;
    return input.error === KTAG_NO_NEW_POINT_MESSAGE && recent
      ? { status: 'unchanged', note: 'Sem ponto novo nesta rodada' }
      : { status: 'error' };
  }
  if (input.locationTimestamp == null) return { status: 'no_position' };
  return { status: input.updated ? 'updated' : 'unchanged' };
}
