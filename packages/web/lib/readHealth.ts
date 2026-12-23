import { useSyncExternalStore } from 'react';

/**
 * Registro de saúde das leituras. Os carregadores de `services/storage` continuam devolvendo listas
 * (nunca lançam), e registram aqui como a última leitura de cada coleção terminou. As telas consultam
 * o registro para dizer "não foi possível carregar" em vez de "nada cadastrado".
 */
export type ReadState = 'ok' | 'stale' | 'failed' | 'denied';
export type ReadSource = string; // nome da coleção: 'tags', 'vehicles', 'clients', 'users', 'audit_logs'...

const states = new Map<ReadSource, ReadState>();
const listeners = new Set<() => void>();
let version = 0;

function emit(): void {
  version += 1;
  listeners.forEach(listener => listener());
}

export function reportRead(source: ReadSource, state: ReadState): void {
  if (states.get(source) === state) return;
  states.set(source, state);
  emit();
}

export function getReadState(source: ReadSource): ReadState | undefined {
  return states.get(source);
}

export function resetReadHealth(): void {
  if (states.size === 0) return;
  states.clear();
  emit();
}

/**
 * Cópia local vazia não prova nada (o Firestore devolve vazio, sem erro, quando está offline): conta como falha.
 * Cópia local com dados é "velha". Resposta do servidor vale como está, inclusive vazia.
 */
export function classifySnapshot(s: { empty: boolean; fromCache: boolean }): 'ok' | 'stale' | 'failed' {
  if (!s.fromCache) return 'ok';
  return s.empty ? 'failed' : 'stale';
}

export interface ReadHealth {
  failed: ReadSource[];
  stale: ReadSource[];
  ok: boolean;
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((item, i) => item === b[i]);

// Um instantâneo por combinação de coleções: o React compara por referência, então a mesma
// referência tem de voltar enquanto nada mudou (o chamador pode passar um array novo a cada render).
const snapshots = new Map<string, { version: number; value: ReadHealth }>();

function readHealthSnapshot(sources: readonly ReadSource[]): ReadHealth {
  const key = sources.join('\u0000');
  const cached = snapshots.get(key);
  if (cached && cached.version === version) return cached.value;
  const failed = sources.filter(source => states.get(source) === 'failed');
  const stale = sources.filter(source => states.get(source) === 'stale');
  if (cached && sameList(cached.value.failed, failed) && sameList(cached.value.stale, stale)) {
    snapshots.set(key, { version, value: cached.value });
    return cached.value;
  }
  const value: ReadHealth = { failed, stale, ok: failed.length === 0 && stale.length === 0 };
  snapshots.set(key, { version, value });
  return value;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useReadHealth(sources: readonly ReadSource[]): ReadHealth {
  return useSyncExternalStore(subscribe, () => readHealthSnapshot(sources), () => readHealthSnapshot(sources));
}
