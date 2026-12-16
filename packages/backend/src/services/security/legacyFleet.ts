import { createHash } from 'node:crypto';
import { adminDb } from '../firebaseAdmin.js';
import { decryptTenantValue, vehicleSearchCandidateToken } from '../vehicleSearch.js';
import { normalizePlate } from '../../repositories/securityRepository.js';

/**
 * Ponte de leitura/escrita para veículos e clientes enquanto essas entidades ainda
 * vivem no Firestore. Todo o código novo (Segurança, Guardião 360) acessa o legado
 * por aqui, para que a migração futura troque só este módulo.
 */

export interface FleetVehicle {
  id: string;
  plate: string;
  model: string;
  status: string;
  clientId: string | null;
  companyId: string | null;
  tagId: string | null;
  trackerId: string | null;
  fipeValue: number | null;
  hasTracker: boolean;
  hasTag: boolean;
  lastPosition: { lat: number; lon: number; timestamp: number; address: string | null } | null;
}

// Mesmo cálculo de web/services/security.ts (generateSearchIndex): SHA-256(placa + pepper).
const PLATE_INDEX_SALT = 'KTAG_BLIND_INDEX_KEY_X9';
export const plateBlindIndex = (plate: string) => createHash('sha256').update(`${normalizePlate(plate)}${PLATE_INDEX_SALT}`).digest('hex');

const toNumber = (value: unknown): number | null => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const toPosition = (value: any): FleetVehicle['lastPosition'] => {
  const lat = Number(value?.lat), lon = Number(value?.lon), timestamp = Number(value?.timestamp);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) return null;
  return { lat, lon, timestamp: Number.isFinite(timestamp) ? timestamp : 0, address: value?.address ? String(value.address) : null };
};

function mapVehicle(tenantId: string, doc: FirebaseFirestore.DocumentSnapshot): FleetVehicle {
  const data = doc.data() || {};
  return {
    id: doc.id,
    plate: normalizePlate(decryptTenantValue(tenantId, data.plate)),
    model: String(data.model || ''),
    status: String(data.status || 'active'),
    clientId: data.clientId ? String(data.clientId) : null,
    companyId: data.companyId ? String(data.companyId) : null,
    tagId: data.tagId ? String(data.tagId) : null,
    trackerId: data.trackerId ? String(data.trackerId) : null,
    fipeValue: toNumber(data.fipeValue),
    hasTracker: Boolean(data.trackerId),
    hasTag: Boolean(data.tagId),
    lastPosition: toPosition(data.lastPosition),
  };
}

export const legacyFleet = {
  async getVehicle(tenantId: string, vehicleId: string): Promise<FleetVehicle | null> {
    const doc = await adminDb.doc(`tenants/${tenantId}/vehicles/${vehicleId}`).get();
    return doc.exists ? mapVehicle(tenantId, doc) : null;
  },

  /**
   * Placa é cifrada no documento. Busca primeiro pelo blind index `plateHash` (igual ao gravado
   * pelo cadastro no navegador) e, se não achar, pelo índice de n-gramas; confere a placa exata.
   */
  async findVehicleByPlate(tenantId: string, plate: string): Promise<FleetVehicle | null> {
    const normalized = normalizePlate(plate);
    if (normalized.length < 7) return null;
    const hashed = await adminDb.collection(`tenants/${tenantId}/vehicles`).where('plateHash', '==', plateBlindIndex(normalized)).limit(5).get();
    for (const doc of hashed.docs) {
      const vehicle = mapVehicle(tenantId, doc);
      if (vehicle.plate === normalized) return vehicle;
    }
    const token = vehicleSearchCandidateToken(tenantId, normalized);
    if (!token) return null;
    const snapshot = await adminDb.collection(`tenants/${tenantId}/vehicles`).where('searchNgrams', 'array-contains', token).limit(25).get();
    for (const doc of snapshot.docs) {
      const vehicle = mapVehicle(tenantId, doc);
      if (vehicle.plate === normalized) return vehicle;
    }
    return null;
  },

  async clientSummary(tenantId: string, clientId: string): Promise<{ name: string; phone: string | null; cpf: string | null } | null> {
    const doc = await adminDb.doc(`tenants/${tenantId}/clients/${clientId}`).get();
    if (!doc.exists) return null;
    const data = doc.data() || {};
    const phone = decryptTenantValue(tenantId, data.phone);
    const cpf = decryptTenantValue(tenantId, data.cpf);
    return { name: decryptTenantValue(tenantId, data.name), phone: phone || null, cpf: cpf || null };
  },

  async companyName(tenantId: string, companyId: string): Promise<string | null> {
    const doc = await adminDb.doc(`tenants/${tenantId}/companies/${companyId}`).get();
    return doc.exists ? String(doc.get('name') || '') || null : null;
  },

  async listCompanies(tenantId: string): Promise<Array<{ id: string; name: string }>> {
    const snapshot = await adminDb.collection(`tenants/${tenantId}/companies`).limit(500).get();
    return snapshot.docs.map(doc => ({ id: doc.id, name: String(doc.get('name') || 'Empresa') }));
  },

  /** Status operacional do veículo no Firestore (stolen | active | maintenance). */
  async setVehicleStatus(tenantId: string, vehicleId: string, status: 'stolen' | 'active' | 'maintenance'): Promise<void> {
    await adminDb.doc(`tenants/${tenantId}/vehicles/${vehicleId}`).update({ status, updatedAt: Date.now() });
  },
};
