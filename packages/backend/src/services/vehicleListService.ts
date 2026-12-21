import { createHash } from 'node:crypto';
import { decryptTenantValue } from './vehicleSearch.js';

/**
 * Lista de veículos de um tenant já decifrada no servidor, com cache curto e ETag.
 * O navegador deixa de ler a coleção inteira do Firestore e de decifrar placa/chassi a cada página.
 */

export type VehicleDoc = { id: string; data: Record<string, unknown> };

export type VehicleListEntry = {
  /** ETag fraco do conteúdo: igual enquanto a lista não muda, mesmo após o cache ser refeito. */
  etag: string;
  /** Corpo da resposta JÁ serializado ({ ok, data, count }): servir de novo não custa nova serialização. */
  body: string;
  count: number;
  cachedAt: number;
};

/** Campos internos de busca ficam de fora: são grandes e nenhuma tela os usa. */
const INTERNAL_FIELDS = ['searchNgrams'] as const;

export function toListVehicle(tenantId: string, doc: VehicleDoc): Record<string, unknown> {
  const rest: Record<string, unknown> = { ...doc.data };
  for (const field of INTERNAL_FIELDS) delete rest[field];
  return {
    ...rest,
    id: doc.id,
    plate: decryptTenantValue(tenantId, rest.plate),
    chassis: rest.chassis ? decryptTenantValue(tenantId, rest.chassis) : undefined,
  };
}

export const vehicleListKey = (tenantId: string, clientId: string | null) =>
  clientId ? `${tenantId}:c:${clientId}` : `${tenantId}:all`;

type Options = {
  /** Lê os documentos de veículos do tenant (ou só os do cliente, quando `clientId` vem). */
  load: (tenantId: string, clientId: string | null) => Promise<VehicleDoc[]>;
  ttlMs?: number;
  maxEntries?: number;
  now?: () => number;
};

export function createVehicleListService(options: Options) {
  const ttlMs = options.ttlMs ?? 15_000;
  const maxEntries = options.maxEntries ?? 100;
  const now = options.now ?? Date.now;
  const entries = new Map<string, VehicleListEntry>();
  const inFlight = new Map<string, Promise<VehicleListEntry>>();
  // Cada invalidação sobe a geração: uma leitura iniciada ANTES não pode gravar no cache depois dela.
  const generations = new Map<string, number>();
  const generationOf = (tenantId: string) => generations.get(tenantId) || 0;

  const build = async (tenantId: string, clientId: string | null): Promise<VehicleListEntry> => {
    const docs = await options.load(tenantId, clientId);
    const vehicles = docs.map(doc => toListVehicle(tenantId, doc));
    const body = JSON.stringify({ ok: true, data: vehicles, count: vehicles.length });
    const etag = `W/"${createHash('sha256').update(body).digest('hex').slice(0, 32)}"`;
    return { etag, body, count: vehicles.length, cachedAt: now() };
  };

  return {
    /** `fresh` ignora o cache (leitura após uma escrita do próprio usuário). */
    async get(tenantId: string, clientId: string | null, { fresh = false }: { fresh?: boolean } = {}): Promise<VehicleListEntry> {
      const key = vehicleListKey(tenantId, clientId);
      const cached = entries.get(key);
      if (!fresh && cached && now() - cached.cachedAt < ttlMs) return cached;

      const running = inFlight.get(key);
      if (running && !fresh) return running;

      const generation = generationOf(tenantId);
      const request = build(tenantId, clientId).then(entry => {
        if (generation === generationOf(tenantId)) {
          if (entries.size >= maxEntries && !entries.has(key)) entries.delete(entries.keys().next().value as string);
          entries.set(key, entry);
        }
        return entry;
      });
      inFlight.set(key, request);
      const clear = () => { if (inFlight.get(key) === request) inFlight.delete(key); };
      request.then(clear, clear);
      return request;
    },

    /** Chamar em toda escrita de veículo feita pela API. */
    invalidate(tenantId: string) {
      generations.set(tenantId, generationOf(tenantId) + 1);
      for (const key of entries.keys()) if (key.startsWith(`${tenantId}:`)) entries.delete(key);
      for (const key of inFlight.keys()) if (key.startsWith(`${tenantId}:`)) inFlight.delete(key);
    },

    size: () => entries.size,
  };
}
