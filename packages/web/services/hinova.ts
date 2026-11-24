import { storage } from './storage';
import { authenticatedFetch, readApiResponse } from './authenticatedFetch';
import { trackingHttpUrl } from './trackingEndpoint';
import { Vehicle, Client } from '../types';
import { normalizeCPF, normalizePhone } from '@ktag/shared';
import type { SgaVehicleInfo } from '@ktag/shared';

/**
 * Consulta ao SGA/Hinova pelo backend. As credenciais ficam no cofre do servidor (por empresa)
 * e nunca chegam ao navegador; aqui só se envia a placa/chassi e se recebe o veículo.
 */
export type HinovaSearchResult = { vehicle: Partial<Vehicle>; client: Partial<Client>; price?: string };

export class HinovaError extends Error {
  constructor(message: string, readonly code?: string, readonly status?: number) { super(message); }
}

const CACHE_TTL = 1000 * 60 * 5;
const searchCache = new Map<string, { data: HinovaSearchResult | null; timestamp: number }>();
const searchPromises = new Map<string, Promise<HinovaSearchResult | null>>();

const FRIENDLY: Record<string, string> = {
  SGA_NOT_CONFIGURED: 'SGA não configurado. Peça a um administrador para cadastrar em Configurações > Integrações.',
  SGA_AUTH_INVALID: 'Credenciais do SGA recusadas. Um administrador precisa revisá-las em Configurações > Integrações.',
  SGA_UNAVAILABLE: 'SGA indisponível no momento. Tente novamente em instantes.',
  SGA_INVALID_INPUT: 'Informe ao menos 7 caracteres.',
  SGA_URL_NOT_ALLOWED: 'A URL do SGA configurada não é permitida. Revise em Configurações > Integrações.',
};

async function lookup(query: string): Promise<HinovaSearchResult | null> {
  let response: Response;
  try {
    response = await authenticatedFetch(trackingHttpUrl(`/api/sga/vehicle-lookup?plate=${encodeURIComponent(query)}`));
  } catch (error) {
    throw new HinovaError((error as Error).message || 'Não foi possível conectar ao servidor.', 'NETWORK_ERROR');
  }
  const body = await readApiResponse(response);
  if (!response.ok) {
    const code = typeof body.code === 'string' ? body.code : undefined;
    throw new HinovaError((code && FRIENDLY[code]) || String(body.error || 'Falha ao consultar o SGA.'), code, response.status);
  }
  const sga = body.vehicle as SgaVehicleInfo | null | undefined;
  if (!body.found || !sga) return null;

  const categories = await storage.getCategories();
  const category = categories.find(item => item.fipeType === sga.vehicleType) || categories[0];
  return {
    client: {
      name: sga.client.name,
      cpf: normalizeCPF(sga.client.cpf),
      phone: normalizePhone(sga.client.phone),
      email: sga.client.email,
      address: sga.client.address,
      city: sga.client.city,
      state: sga.client.state,
      createdAt: Date.now(),
    },
    vehicle: {
      plate: sga.plate, chassis: sga.chassis, model: sga.model, year: sga.year, fipeCode: sga.fipeCode,
      hinovaId: sga.hinovaId ?? undefined, type: category?.id, status: 'active' as const,
    },
    price: sga.fipeValue ? sga.fipeValue.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : undefined,
  };
}

export const hinovaService = {
  searchVehicle: async (plateOrChassis: string): Promise<HinovaSearchResult | null> => {
    const query = plateOrChassis.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (query.length < 7) throw new HinovaError(FRIENDLY.SGA_INVALID_INPUT, 'SGA_INVALID_INPUT', 400);

    const cached = searchCache.get(query);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) return cached.data;
    const pending = searchPromises.get(query);
    if (pending) return pending;

    const promise = lookup(query)
      .then(data => { searchCache.set(query, { data, timestamp: Date.now() }); return data; })
      .finally(() => { searchPromises.delete(query); });
    searchPromises.set(query, promise);
    return promise;
  },
};
