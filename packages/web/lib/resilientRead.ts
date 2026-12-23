import { cachedFirestoreRead } from './firestoreReadCache';
import { classifySnapshot, reportRead, type ReadSource } from './readHealth';

export interface ServerRead<T> {
  rows: T[];
  /** `snapshot.metadata.fromCache`: o Firestore respondeu offline com o que tinha guardado. */
  fromCache: boolean;
}

export interface ResilientReadOptions<T> {
  /** Chave do cache de 45 s. Sem chave, lê sempre. Só leitura completa e do servidor entra no cache. */
  key?: string;
  source: ReadSource;
  readServer: () => Promise<ServerRead<T>>;
  readCache: () => Promise<T[]>;
}

// Faz a leitura "offline" falhar dentro do carregador do cache, para que nada seja guardado,
// e leva as linhas junto para não ler de novo.
class OfflineRead<T> extends Error {
  constructor(readonly rows: T[]) {
    super('Leitura respondida pela cópia local.');
  }
}

function isPermissionDenied(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'permission-denied';
}

/**
 * Lê uma coleção sem nunca lançar: sempre devolve uma lista e registra em `readHealth` como terminou.
 * Falhas e respostas offline não ficam no cache, então "Tentar novamente" lê o servidor de novo.
 */
export async function resilientRead<T>(options: ResilientReadOptions<T>): Promise<T[]> {
  const { key, source, readServer, readCache } = options;
  const load = async (): Promise<T[]> => {
    const result = await readServer();
    if (result.fromCache) throw new OfflineRead(result.rows);
    return result.rows;
  };
  try {
    const rows = key ? await cachedFirestoreRead(key, load) : await load();
    reportRead(source, 'ok');
    return rows;
  } catch (error) {
    if (isPermissionDenied(error)) {
      reportRead(source, 'denied');
      return [];
    }
    let rows: T[] = [];
    if (error instanceof OfflineRead) {
      rows = error.rows as T[];
    } else {
      try {
        rows = await readCache();
      } catch {
        rows = [];
      }
    }
    reportRead(source, classifySnapshot({ empty: rows.length === 0, fromCache: true }));
    return rows;
  }
}
