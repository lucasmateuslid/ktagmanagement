import type { Vehicle } from '../types';

/**
 * Lista de veículos vinda do backend (já decifrada, com cache no servidor e ETag).
 * Cada tela chama `load()`; quando nada mudou o servidor responde 304 e reaproveitamos a cópia daqui.
 */

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const ENDPOINT = '/api/vehicles/list';

export function createVehiclesListClient(fetchImpl: FetchLike, readBody: (response: Response) => Promise<any>) {
  let etag = '';
  let cached: Vehicle[] | null = null;
  let stale = false;
  let inFlight: Promise<Vehicle[]> | null = null;
  let version = 0;

  const request = async (): Promise<Vehicle[]> => {
    const fresh = stale;
    const startedAt = version;
    const headers: Record<string, string> = {};
    if (etag && cached && !fresh) headers['If-None-Match'] = etag;
    const response = await fetchImpl(fresh ? `${ENDPOINT}?fresh=1` : ENDPOINT, { headers });
    if (response.status === 304 && cached) return cached;
    const payload = await readBody(response);
    if (!response.ok || payload?.ok === false || !Array.isArray(payload?.data)) {
      throw new Error(payload?.error || `Não foi possível carregar os veículos (HTTP ${response.status}).`);
    }
    // Se uma escrita própria avisou "desatualizado" durante a leitura, esta cópia não vale como referência.
    if (startedAt === version) {
      cached = payload.data as Vehicle[];
      etag = response.headers.get('ETag') || '';
      stale = false;
    }
    return payload.data as Vehicle[];
  };

  return {
    /** Várias telas pedindo ao mesmo tempo dividem uma única requisição. */
    load(): Promise<Vehicle[]> {
      if (inFlight) return inFlight;
      const running = request();
      inFlight = running;
      const clear = () => { if (inFlight === running) inFlight = null; };
      running.then(clear, clear);
      return running;
    },
    /** Depois de gravar um veículo pelo navegador: a próxima leitura ignora o cache do servidor. */
    markStale() { stale = true; version++; inFlight = null; },
    /** Troca de empresa/sessão. */
    reset() { etag = ''; cached = null; stale = false; inFlight = null; version++; },
  };
}

// O Firebase só é carregado quando a lista é pedida de verdade (e não ao importar este módulo).
export const vehiclesList = createVehiclesListClient(
  async (input, init) => (await import('./authenticatedFetch')).authenticatedFetch(input, init),
  async response => (await import('./authenticatedFetch')).readApiResponse(response),
);
