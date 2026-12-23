import { FieldPath } from 'firebase-admin/firestore';
import { adminDb } from './firebaseAdmin.js';
import { createVehicleListService, type VehicleDoc } from './vehicleListService.js';

// Caches de veículos por empresa, compartilhados pelas rotas que alteram veículos ou tags.
const SEARCH_CACHE_TTL_MS = 30_000;
const SEARCH_CACHE_MAX_ENTRIES = 250;
const searchCache = new Map<string, { expiresAt: number; payload: unknown }>();
export const cachedSearch = (key: string) => {
  const entry = searchCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) { searchCache.delete(key); return null; }
  return entry.payload;
};
export const cacheSearch = (key: string, payload: unknown) => {
  if (searchCache.size >= SEARCH_CACHE_MAX_ENTRIES) searchCache.delete(searchCache.keys().next().value as string);
  searchCache.set(key, { expiresAt: Date.now() + SEARCH_CACHE_TTL_MS, payload });
};

// Lista completa e decifrada por tenant (GET /list): alimenta as telas que antes liam o Firestore inteiro no navegador.
const VEHICLE_LIST_PAGE = 1000; const VEHICLE_LIST_MAX = 20_000;
export const vehicleLists = createVehicleListService({
  load: async (tenant, clientId): Promise<VehicleDoc[]> => {
    let base: FirebaseFirestore.Query = adminDb.collection(`tenants/${tenant}/vehicles`);
    if (clientId) base = base.where('clientId', '==', clientId);
    const docs: VehicleDoc[] = [];
    let last: string | undefined;
    while (docs.length < VEHICLE_LIST_MAX) {
      let page = base.orderBy(FieldPath.documentId()).limit(VEHICLE_LIST_PAGE);
      if (last) page = page.startAfter(last);
      const part = await page.get();
      docs.push(...part.docs.map(doc => ({ id: doc.id, data: doc.data() })));
      if (part.size < VEHICLE_LIST_PAGE) break;
      last = part.docs[part.docs.length - 1].id;
    }
    return docs;
  },
});

// Limpa a busca em cache e a lista completa da empresa. Chamar só depois de uma gravação bem-sucedida.
export const invalidateVehicleCache = (tenant: string) => {
  for (const key of searchCache.keys()) if (key.startsWith(`${tenant}:`)) searchCache.delete(key);
  vehicleLists.invalidate(tenant);
};
