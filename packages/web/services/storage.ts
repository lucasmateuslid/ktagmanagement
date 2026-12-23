
// Camada de dados tenant-aware. Todos os acessos a Firestore passam por
// lib/firestore.ts (tenantCollection/tenantDoc), garantindo que dados de um
// tenant nunca apareçam em outro.
//
// O activeTenant é populado pelo TenantContext no boot; storage não recebe
// tenantId em cada método (evita reescrever 30+ páginas), mas falha alto se
// for chamado antes da inicialização.

import { Tag, Tracker, SimCard, EquipmentSupplier, EquipmentPurchase, InventoryMovement, Vehicle, User, LocationHistory, AppSettings, Company, VehicleCategory, StolenRecord, Client, AuditLog, AppNotification, Schedule, Technician, Feedback, SystemUpdate, Shipment, ShippingAddress } from '../types';
import { db, auth } from './firebase';
import {
  getDocs, addDoc, updateDoc, deleteDoc, deleteField,
  query, where, setDoc, getDoc, orderBy, limit, getDocsFromCache, onSnapshot,
  CollectionReference, DocumentReference, Query, writeBatch
} from 'firebase/firestore';
import { tenantCollection, tenantDoc, systemDoc } from '../lib/firestore';
import { activeTenant } from './activeTenant';
import { encryption } from './encryption';
import { securityService } from './security';
import { authenticatedFetch } from './authenticatedFetch';
import { cachedFirestoreRead, invalidateFirestoreReadCache } from '../lib/firestoreReadCache';
import { vehiclesList } from './vehiclesListApi';
import { resilientRead } from '../lib/resilientRead';
import { reportRead, classifySnapshot } from '../lib/readHealth';
import { toFirestorePatch } from '../lib/firestorePatch';
import {
  formatCpfCnpj,
  formatCPF,
  formatPhone,
  isValidCpfCnpj,
  isValidCPF,
  isValidPhone,
  normalizeDigits,
  normalizePhone,
  validateCPF,
} from '@ktag/shared';

// Integrações configuradas no nível da plataforma pelo super admin
// (/ktag_settings_v3/platform_integrations). Proxy e provedor de IA são
// compartilhados; endpoints e tokens operacionais continuam por tenant.
export interface PlatformIntegrations {
  proxyUrl?: string;       // Cloud Function que faz bypass de CORS
  aiProvider?: AppSettings['aiProvider'];
  geminiApiKey?: string;
  openAiApiKey?: string;
  anthropicApiKey?: string;
  groqApiKey?: string;
  deepseekApiKey?: string;
  nvidiaApiKey?: string;
  nvidiaModel?: string;
  updatedAt?: number;
}

const PLATFORM_INTEGRATIONS_DOC = 'platform_integrations';
const PLATFORM_INTEGRATIONS_CACHE_KEY = 'platform_integrations';

// Nomes de coleção (curtos — já namespacedos sob /tenants/{id}).
const COLLECTIONS = {
  USERS: 'users',
  TAGS: 'tags',
  TRACKERS: 'trackers',
  SIM_CARDS: 'sim_cards',
  EQUIPMENT_SUPPLIERS: 'equipment_suppliers',
  EQUIPMENT_PURCHASES: 'equipment_purchases',
  INVENTORY_MOVEMENTS: 'inventory_movements',
  VEHICLES: 'vehicles',
  CLIENTS: 'clients',
  SETTINGS: 'settings',
  COMPANIES: 'companies',
  CATEGORIES: 'categories',
  STOLEN_RECORDS: 'stolen_records',
  AUDIT_LOGS: 'audit_logs',
  SCHEDULES: 'schedules',
  TECHNICIANS: 'technicians',
  FEEDBACKS: 'feedbacks',
  SYSTEM_UPDATES: 'system_updates',
  SHIPMENTS: 'shipments',
  SHIPPING_ADDRESSES: 'shipping_addresses',
  TECHNICIAN_PAYMENTS: 'technician_payments',
  CUSTOM_ROLES: 'custom_roles',
  PUBLIC_SETTINGS: 'public_settings',
};

// Subconjunto público de AppSettings — apenas whitelabel/tema, sem segredos.
// Espelhado em /tenants/{tid}/public_settings/whitelabel pelo saveSettings
// para que telas pré-login (Login, WhitelabelStyles) possam ler sem auth.
export type PublicSettings = Pick<AppSettings,
  'customAppName' | 'customLogoUrlLight' | 'customLogoUrlDark'
  | 'customLogoBase64Light' | 'customLogoBase64Dark'
  | 'themeColors' | 'supportContact'
>;

export const SETTINGS_SAVED_EVENT = 'ktag:settings-saved';
const PUBLIC_SETTINGS_DOC = 'whitelabel';

function pickPublicSettings(s: AppSettings): PublicSettings {
  return {
    customAppName: s.customAppName,
    customLogoUrlLight: s.customLogoUrlLight,
    customLogoUrlDark: s.customLogoUrlDark,
    customLogoBase64Light: s.customLogoBase64Light,
    customLogoBase64Dark: s.customLogoBase64Dark,
    themeColors: s.themeColors,
    // Contato de suporte é público de propósito: o cliente final precisa ler (as settings completas são só de admin).
    supportContact: s.supportContact,
  };
}

// Cache em localStorage, prefixado por tenant para evitar leakage entre tenants
// na mesma máquina (dev/preview com múltiplos subdomínios).
function tenantCacheKey(name: string): string {
  const tid = activeTenant.isReady() ? activeTenant.id : 'pretenant';
  return `ktag_${tid}_${name}`;
}

const cache = {
  get: <T>(name: string, def: T): T => {
    try {
      const item = localStorage.getItem(tenantCacheKey(name));
      return item ? JSON.parse(item) : def;
    } catch (e) { return def; }
  },
  set: (name: string, value: any) => {
    try { localStorage.setItem(tenantCacheKey(name), JSON.stringify(value)); } catch (e) { /* quota or disabled */ }
  },
  remove: (name: string) => {
    try { localStorage.removeItem(tenantCacheKey(name)); } catch (e) { /* noop */ }
  },
};

const cleanData = <T extends Record<string, any>>(data: T): T => {
  const copy = { ...data };
  Object.keys(copy).forEach(key => {
    if (copy[key] === undefined || copy[key] === null) delete copy[key];
  });
  return copy;
};

const invalidCpfMessage = (value: unknown): string => (
  validateCPF(value).reason === 'repeated'
    ? 'CPF não pode ter todos os dígitos iguais.'
    : 'CPF inválido. Verifique os dígitos informados.'
);

const presentUserContacts = (user: User): User => ({
  ...user,
  cpf: user.cpf ? formatCPF(user.cpf) : undefined,
  phone: user.phone ? formatPhone(user.phone) : undefined,
});

const presentScheduleContacts = (schedule: Schedule): Schedule => ({
  ...schedule,
  clientPhone: schedule.clientPhone ? formatPhone(schedule.clientPhone) : undefined,
});

const presentTechnicianContacts = (technician: Technician): Technician => ({
  ...technician,
  cpf: technician.cpf ? formatCPF(technician.cpf) : undefined,
  phone: formatPhone(technician.phone),
});

const presentSenderContacts = (settings: AppSettings): AppSettings => {
  const sender = settings.melhorEnvioSenderAddress;
  if (!sender) return settings;
  return {
    ...settings,
    melhorEnvioSenderAddress: {
      ...sender,
      document: sender.document ? formatCpfCnpj(sender.document) : sender.document,
      phone: sender.phone ? formatPhone(sender.phone) : sender.phone,
    },
  };
};

const normalizeSenderContacts = (settings: AppSettings): AppSettings => {
  const sender = settings.melhorEnvioSenderAddress;
  if (!sender) return settings;
  if (sender.document && !isValidCpfCnpj(sender.document)) {
    throw new Error('CPF/CNPJ do remetente inválido.');
  }
  if (sender.phone && !isValidPhone(sender.phone)) {
    throw new Error('Telefone do remetente deve conter DDD e 10 ou 11 dígitos.');
  }
  return {
    ...settings,
    melhorEnvioSenderAddress: {
      ...sender,
      document: sender.document ? normalizeDigits(sender.document, 14) : sender.document,
      phone: sender.phone ? normalizePhone(sender.phone) : sender.phone,
    },
  };
};

const presentSimCardContacts = (item: SimCard): SimCard => ({
  ...item,
  phoneNumber: item.phoneNumber ? formatPhone(item.phoneNumber) : undefined,
});

const normalizeSimCardContacts = (item: SimCard): SimCard => {
  if (item.phoneNumber && !isValidPhone(item.phoneNumber)) {
    throw new Error('Número da linha deve conter DDD e 10 ou 11 dígitos.');
  }
  return {
    ...item,
    phoneNumber: item.phoneNumber ? normalizePhone(item.phoneNumber) : undefined,
  };
};

const presentSupplierContacts = (item: EquipmentSupplier): EquipmentSupplier => ({
  ...item,
  document: item.document ? formatCpfCnpj(item.document) : undefined,
  phone: item.phone ? formatPhone(item.phone) : undefined,
});

const normalizeSupplierContacts = (item: EquipmentSupplier): EquipmentSupplier => {
  if (item.document && !isValidCpfCnpj(item.document)) {
    throw new Error('CPF/CNPJ do fornecedor inválido.');
  }
  if (item.phone && !isValidPhone(item.phone)) {
    throw new Error('Telefone do fornecedor deve conter DDD e 10 ou 11 dígitos.');
  }
  return {
    ...item,
    document: item.document ? normalizeDigits(item.document) : undefined,
    phone: item.phone ? normalizePhone(item.phone) : undefined,
  };
};

interface ScheduleSubscription {
  callbacks: Set<(schedules: Schedule[]) => void>;
  unsubscribe: () => void;
  latest?: Schedule[];
  errorCallbacks: Set<(error: Error) => void>;
}

const scheduleSubscriptions = new Map<string, ScheduleSubscription>();
/** Com internet, a cópia local chega antes do servidor: só vale avisar "desatualizado" se ele demorar mais que isto. */
const STALE_SUBSCRIPTION_MS = 5_000;

// Nome da coleção (último trecho do caminho), usado como "fonte" no registro de saúde das leituras.
const collectionName = (col: CollectionReference): string => col.path.split('/').filter(Boolean).pop() || col.path;

// Fetch resiliente: lê o servidor; se falhar, cai para a cópia local do SDK. Sempre devolve lista
// e registra em readHealth como terminou. Falha e resposta offline não entram no cache de 45 s
// (ver lib/resilientRead.ts), então uma nova tentativa lê o servidor de novo.
const fetchResilient = async (col: CollectionReference) => {
  if (!db) return [];
  const toRows = (snap: { docs: { data: () => Record<string, any>; id: string }[] }) => snap.docs.map(d => ({ ...d.data(), id: d.id }));
  return resilientRead({
    key: `collection:${col.path}`,
    source: collectionName(col),
    readServer: async () => {
      const snap = await getDocs(col);
      return { rows: toRows(snap), fromCache: snap.metadata.fromCache };
    },
    readCache: async () => toRows(await getDocsFromCache(col)),
  });
};

// Leitura de um documento por id. Lança se não deu para ler (inclusive offline sem cópia local):
// "null" só quando o servidor confirmou que o documento não existe.
const readDocById = async (ref: DocumentReference): Promise<(Record<string, any> & { id: string }) | null> => {
  const snap = await getDoc(ref);
  if (snap.exists()) return { ...snap.data(), id: snap.id };
  if (snap.metadata.fromCache) {
    throw new Error('Sem conexão e sem cópia local deste registro: não dá para confirmar se ele existe.');
  }
  return null;
};

const presentVehicle = async (v: Vehicle): Promise<Vehicle> => ({
  ...v,
  plate: await encryption.decrypt(v.plate),
  chassis: v.chassis ? await encryption.decrypt(v.chassis) : undefined,
});

const presentClient = async (c: Client): Promise<Client> => {
  const cpf = await encryption.decrypt(c.cpf);
  const phone = await encryption.decrypt(c.phone);
  return {
    ...c,
    name: await encryption.decrypt(c.name),
    cpf: formatCPF(cpf),
    phone: formatPhone(phone),
    email: c.email ? await encryption.decrypt(c.email) : undefined,
    address: c.address ? await encryption.decrypt(c.address) : undefined,
  };
};

const presentTag = async (t: Tag): Promise<Tag> => {
  let imei = t.imei;
  if (imei && imei.length > 30) {
    try { imei = await encryption.decrypt(imei); } catch (e) { /* tag pode estar não-criptografada */ }
  }
  return {
    ...t,
    imei,
    hashedAdvKey: t.hashedAdvKey ? await encryption.decrypt(t.hashedAdvKey) : undefined,
    privateKey: t.privateKey ? await encryption.decrypt(t.privateKey) : undefined,
  };
};

// Campos que o formulário de usuário pode limpar: `undefined` apaga o campo no documento.
const USER_CLEARABLE_FIELDS = ['customRoleId', 'technicianId', 'cpf', 'phone', 'pixKey'] as const;

export const storage = {
  // initEncryption / *SessionUser são no-ops de compat. Firebase Auth gerencia
  // a sessão; TenantContext já inicializa a criptografia derivada do tenantId.
  // Mantidos para não quebrar imports residuais — remover quando todas as
  // referências externas tiverem sido migradas.
  initEncryption: async (_user?: User) => {
    return;
  },

  // Resolve o usuário atual via Firebase Auth + lookup no doc do tenant.
  // Usado por logAction quando o caller não passa o user explicitamente.
  getSessionUser: async (): Promise<User | null> => {
    if (!auth?.currentUser || !db) return null;
    try {
      const currentUser = auth.currentUser;
      const snap = await cachedFirestoreRead(
        `doc:${tenantDoc(COLLECTIONS.USERS, currentUser.uid).path}`,
        () => getDoc(tenantDoc(COLLECTIONS.USERS, currentUser.uid)),
      );
      if (!snap.exists()) return null;
      const raw = { ...snap.data(), id: snap.id } as User;
      await encryption.waitReady();
      return presentUserContacts({
        ...raw,
        name: raw.name ? await encryption.decrypt(raw.name) : raw.name,
        cpf: raw.cpf ? await encryption.decrypt(raw.cpf) : undefined,
      });
    } catch (e) {
      return null;
    }
  },

  setSessionUser: async (_user: User) => {
    // No-op — Firebase Auth gerencia o token de sessão.
  },

  clearSessionUser: async () => {
    // Limpa apenas o cache local do tenant ativo. Firebase Auth signOut() é
    // feito pelo AuthContext.
    const keysToKeep = ['ktag_theme', 'ktag_remember_login'];
    Object.keys(localStorage).forEach(k => {
      if (keysToKeep.includes(k)) return;
      const tid = activeTenant.isReady() ? activeTenant.id : null;
      if (tid && k.startsWith(`ktag_${tid}_`)) {
        localStorage.removeItem(k);
      }
    });
  },

  // --- GESTÃO DE USUÁRIOS ---
  findUserByEmail: async (email: string, decrypt = true): Promise<User | null> => {
    const cleanEmail = email.toLowerCase().trim();
    if (!db) return null;
    try {
      const q = query(tenantCollection(COLLECTIONS.USERS), where("email", "==", cleanEmail));
      const snap = await getDocs(q);
      if (snap.empty) return null;
      const userData = { ...snap.docs[0].data(), id: snap.docs[0].id } as User;
      if (decrypt) {
        return presentUserContacts({
          ...userData,
          name: await encryption.decrypt(userData.name),
          cpf: userData.cpf ? await encryption.decrypt(userData.cpf) : undefined
        });
      }
      return userData;
    } catch (e) {
      console.error("DB User Lookup Error", e);
      return null;
    }
  },

  getAllUsers: async (): Promise<User[]> => {
    const data = await fetchResilient(tenantCollection(COLLECTIONS.USERS)) as User[];
    return Promise.all(data.map(async u => presentUserContacts({
      ...u,
      name: await encryption.decrypt(u.name),
      cpf: u.cpf ? await encryption.decrypt(u.cpf) : undefined
    })));
  },

  registerUserRequest: async (user: User) => {
    if (user.cpf && !isValidCPF(user.cpf)) throw new Error(invalidCpfMessage(user.cpf));
    if (user.phone && !isValidPhone(user.phone)) throw new Error('Telefone deve conter DDD e 10 ou 11 dígitos.');
    // Garante que o usuário pertença ao tenant ativo.
    const userWithTenant = {
      ...user,
      tenantId: user.tenantId || activeTenant.id,
      cpf: user.cpf ? normalizeDigits(user.cpf, 11) : undefined,
      phone: user.phone ? normalizePhone(user.phone) : undefined,
    };
    const encryptedUser = {
      ...userWithTenant,
      name: await encryption.encrypt(userWithTenant.name),
      cpf: userWithTenant.cpf ? await encryption.encrypt(userWithTenant.cpf) : undefined
    };
    if (db) await setDoc(tenantDoc(COLLECTIONS.USERS, user.id), cleanData(encryptedUser));
    await storage.logAction(null, 'CREATE', 'User', `Solicitação de cadastro: ${user.name} (${user.email})`, user.id);
  },

  updateUserProfile: async (id: string, data: Partial<User>) => {
    if (db) {
      if (data.cpf && !isValidCPF(data.cpf)) throw new Error(invalidCpfMessage(data.cpf));
      if (data.phone && !isValidPhone(data.phone)) throw new Error('Telefone deve conter DDD e 10 ou 11 dígitos.');
      const userRef = tenantDoc(COLLECTIONS.USERS, id);
      const encryptedData: Partial<User> = {
        ...data,
        phone: data.phone ? normalizePhone(data.phone) : data.phone,
      };
      if (data.name) encryptedData.name = await encryption.encrypt(data.name);
      if (data.cpf) encryptedData.cpf = await encryption.encrypt(normalizeDigits(data.cpf, 11));
      const cleared = Object.fromEntries(
        USER_CLEARABLE_FIELDS
          .filter(field => Object.prototype.hasOwnProperty.call(data, field) && data[field] === undefined)
          .map(field => [field, undefined]),
      );
      await updateDoc(userRef, {
        ...cleanData(encryptedData as Record<string, any>),
        ...toFirestorePatch(cleared, deleteField()),
      });
      await storage.logAction(null, 'UPDATE', 'User', `Perfil atualizado: ${id}`, id);
    }
  },

  updateUserStatus: async (id: string, status: User['status']) => {
    if (db) {
      const userRef = tenantDoc(COLLECTIONS.USERS, id);
      await updateDoc(userRef, { status });
      await storage.logAction(null, 'UPDATE', 'User', `Status alterado para ${status}`, id);
    }
  },

  deleteUser: async (id: string) => {
    if (db) {
      await deleteDoc(tenantDoc(COLLECTIONS.USERS, id));
      await storage.logAction(null, 'DELETE', 'User', `Usuário removido: ${id}`, id);
    }
  },

  // --- VEHICLES ---
  getVehicles: async (): Promise<Vehicle[]> => {
    // O backend entrega a lista já decifrada (cache no servidor + ETag). A leitura direta abaixo
    // fica só como reserva, para o caso de a API estar fora do ar.
    try {
      const list = await vehiclesList.load();
      reportRead(COLLECTIONS.VEHICLES, 'ok');
      return list;
    } catch (error) {
      console.warn('Lista de veículos pela API indisponível; usando leitura direta.', error);
    }
    const raw = await fetchResilient(tenantCollection(COLLECTIONS.VEHICLES)) as Vehicle[];
    if (raw.length > 0) cache.set(COLLECTIONS.VEHICLES, raw);
    await encryption.waitReady();
    return Promise.all(raw.map(presentVehicle));
  },

  getVehicleById: async (id: string): Promise<Vehicle | null> => {
    const raw = await readDocById(tenantDoc(COLLECTIONS.VEHICLES, id));
    if (!raw) return null;
    await encryption.waitReady();
    return presentVehicle(raw as Vehicle);
  },

  // Grava só os campos do patch (nunca o documento inteiro, que reescreveria plate, chassi e índice de busca).
  updateVehicleFields: async (id: string, patch: Partial<Pick<Vehicle, 'requiresTagReview' | 'tagReviewUrgentUntil'>>) => {
    if (!db) return;
    await updateDoc(tenantDoc(COLLECTIONS.VEHICLES, id), toFirestorePatch(patch, deleteField()));
    vehiclesList.markStale();
    invalidateFirestoreReadCache(`collection:${tenantCollection(COLLECTIONS.VEHICLES).path}`);
    await storage.logAction(null, 'UPDATE', 'Vehicle', `Campos do veículo atualizados: ${Object.keys(patch).join(', ')}`, id);
  },

  saveVehicle: async (v: Vehicle) => {
    await encryption.waitReady();
    const encryptedVehicle = {
      ...v,
      plate: await encryption.encrypt(v.plate),
      chassis: v.chassis ? await encryption.encrypt(v.chassis) : undefined,
      plateHash: await securityService.generateSearchIndex(v.plate)
    };
    if (db) await setDoc(tenantDoc(COLLECTIONS.VEHICLES, v.id), cleanData(encryptedVehicle));
    vehiclesList.markStale();
    const list = cache.get<Vehicle[]>(COLLECTIONS.VEHICLES, []);
    const idx = list.findIndex(item => item.id === v.id);
    const isNew = idx < 0;
    if (idx >= 0) list[idx] = encryptedVehicle as Vehicle; else list.push(encryptedVehicle as Vehicle);
    cache.set(COLLECTIONS.VEHICLES, list);
    await storage.logAction(null, isNew ? 'CREATE' : 'UPDATE', 'Vehicle', `${isNew ? 'Cadastro' : 'Atualização'} de veículo: ${v.plate}`, v.id);
  },

  updateVehiclePosition: async (vehicleId: string, location: LocationHistory) => {
    if (!db) return;
    try {
      await updateDoc(tenantDoc(COLLECTIONS.VEHICLES, vehicleId), { lastPosition: location });
    } catch (e) {
      console.warn("Falha ao persistir localização (offline ou erro):", e);
    }
  },

  // Registra um ponto de histórico em /tenants/{tid}/vehicles/{id}/history.
  // O dedup (gravar só quando há movimento) fica a cargo do chamador via hasMoved().
  appendVehicleHistory: async (vehicleId: string, location: LocationHistory) => {
    if (!db) return;
    try {
      await addDoc(tenantCollection(`${COLLECTIONS.VEHICLES}/${vehicleId}/history`), {
        ...location,
        vehicleId,
        savedAt: Date.now(),
      });
    } catch (e) {
      console.warn("Falha ao registrar histórico de posição (offline ou erro):", e);
    }
  },

  // Lê o histórico de posições de um veículo a partir de um timestamp (epoch ms).
  getVehicleHistory: async (vehicleId: string, sinceTimestamp: number): Promise<LocationHistory[]> => {
    if (!db) return [];
    const snapshot = await getDocs(
      query(tenantCollection(`${COLLECTIONS.VEHICLES}/${vehicleId}/history`), orderBy('timestamp', 'desc'))
    );
    const results: LocationHistory[] = [];
    snapshot.forEach(doc => {
      const data = doc.data() as LocationHistory;
      if (data.timestamp >= sinceTimestamp) results.push(data);
    });
    return results;
  },

  subscribeVehicles: (callback: (vehicles: Vehicle[]) => void, onError?: (error: Error) => void) => {
    if (!db) return () => {};
    return onSnapshot(tenantCollection(COLLECTIONS.VEHICLES), async (snap) => {
      const raw = snap.docs.map(d => ({ ...d.data(), id: d.id })) as Vehicle[];
      await encryption.waitReady();
      const decrypted = await Promise.all(raw.map(async v => ({
        ...v,
        plate: await encryption.decrypt(v.plate),
        chassis: v.chassis ? await encryption.decrypt(v.chassis) : undefined
      })));
      callback(decrypted);
    }, (error) => {
      console.warn('Escuta de veículos encerrada.', error.code);
      onError?.(error);
    });
  },

  // Assina só os veículos pendentes de revisão de tag. Evita receber cada
  // atualização de lastPosition da frota inteira (cada uma é cobrada como leitura).
  subscribeVehiclesNeedingReview: (callback: (vehicles: Vehicle[]) => void) => {
    if (!db) return () => {};
    return onSnapshot(
      query(tenantCollection(COLLECTIONS.VEHICLES), where('requiresTagReview', '==', true)),
      async (snap) => {
        const raw = snap.docs.map(d => ({ ...d.data(), id: d.id })) as Vehicle[];
        await encryption.waitReady();
        callback(await Promise.all(raw.map(async v => ({
          ...v,
          plate: await encryption.decrypt(v.plate),
          chassis: v.chassis ? await encryption.decrypt(v.chassis) : undefined,
        }))));
      },
      () => callback([]),
    );
  },

  deleteVehicle: async (id: string) => {
    if (db) {
      await deleteDoc(tenantDoc(COLLECTIONS.VEHICLES, id));
      vehiclesList.markStale();
      await storage.logAction(null, 'DELETE', 'Vehicle', `Veículo removido: ${id}`, id);
    }
  },

  // --- CLIENTS ---
  getClients: async (): Promise<Client[]> => {
    const raw = await fetchResilient(tenantCollection(COLLECTIONS.CLIENTS)) as Client[];
    if (raw.length > 0) cache.set(COLLECTIONS.CLIENTS, raw);
    await encryption.waitReady();
    return Promise.all(raw.map(presentClient));
  },

  getClientById: async (id: string): Promise<Client | null> => {
    const raw = await readDocById(tenantDoc(COLLECTIONS.CLIENTS, id));
    if (!raw) return null;
    await encryption.waitReady();
    return presentClient(raw as Client);
  },

  saveClient: async (c: Client) => {
    await encryption.waitReady();
    if (!isValidCPF(c.cpf)) throw new Error(invalidCpfMessage(c.cpf));
    if (c.phone && !isValidPhone(c.phone)) throw new Error('Telefone deve conter DDD e 10 ou 11 dígitos.');
    const normalizedCpf = normalizeDigits(c.cpf, 11);
    const normalizedPhone = c.phone ? normalizePhone(c.phone) : '';
    const encryptedClient = {
      ...c,
      name: await encryption.encrypt(c.name),
      cpf: await encryption.encrypt(normalizedCpf),
      phone: await encryption.encrypt(normalizedPhone),
      email: c.email ? await encryption.encrypt(c.email) : undefined,
      address: c.address ? await encryption.encrypt(c.address) : undefined,
      cpfHash: await securityService.generateSearchIndex(normalizedCpf)
    };
    if (db) await setDoc(tenantDoc(COLLECTIONS.CLIENTS, c.id), cleanData(encryptedClient));
    const list = cache.get<Client[]>(COLLECTIONS.CLIENTS, []);
    const idx = list.findIndex(item => item.id === c.id);
    const isNew = idx < 0;
    if (idx >= 0) list[idx] = encryptedClient as Client; else list.push(encryptedClient as Client);
    cache.set(COLLECTIONS.CLIENTS, list);
    await storage.logAction(null, isNew ? 'CREATE' : 'UPDATE', 'Client', `${isNew ? 'Cadastro' : 'Atualização'} de cliente: ${c.name}`, c.id);
  },

  deleteClient: async (id: string) => {
    if (db) {
      await deleteDoc(tenantDoc(COLLECTIONS.CLIENTS, id));
      await storage.logAction(null, 'DELETE', 'Client', `Cliente removido: ${id}`, id);
    }
  },

  // --- TAGS ---
  invalidateTagsCache: () => invalidateFirestoreReadCache(`collection:${tenantCollection(COLLECTIONS.TAGS).path}`),
  getTags: async (): Promise<Tag[]> => {
    const raw = await fetchResilient(tenantCollection(COLLECTIONS.TAGS)) as Tag[];
    if (raw.length > 0) cache.set(COLLECTIONS.TAGS, raw);
    await encryption.waitReady();
    return Promise.all(raw.map(presentTag));
  },

  getTagById: async (id: string): Promise<Tag | null> => {
    const raw = await readDocById(tenantDoc(COLLECTIONS.TAGS, id));
    if (!raw) return null;
    await encryption.waitReady();
    return presentTag(raw as Tag);
  },

  // As regras do Firestore proíbem alterar linked*/lastPosition/imei pelo navegador: por isso só o patch é enviado.
  updateTagFields: async (id: string, patch: Partial<Pick<Tag, 'type' | 'isActivated' | 'traqcareId' | 'status' | 'shipmentId'>>) => {
    if (!db) return;
    await updateDoc(tenantDoc(COLLECTIONS.TAGS, id), toFirestorePatch(patch, deleteField()));
    invalidateFirestoreReadCache(`collection:${tenantCollection(COLLECTIONS.TAGS).path}`);
    await storage.logAction(null, 'UPDATE', 'Tag', `Campos da tag atualizados: ${Object.keys(patch).join(', ')}`, id);
  },

  subscribeTags: (callback: (tags: Tag[]) => void) => {
    if (!db) return () => {};
    return onSnapshot(tenantCollection(COLLECTIONS.TAGS), async (snap) => {
      const raw = snap.docs.map(d => ({ ...d.data(), id: d.id })) as Tag[];
      await encryption.waitReady();
      const decrypted = await Promise.all(raw.map(async t => {
        let imei = t.imei;
        if (imei && imei.length > 30) {
          try { imei = await encryption.decrypt(imei); } catch (e) { /* não-criptografada */ }
        }
        return {
          ...t,
          imei,
          hashedAdvKey: t.hashedAdvKey ? await encryption.decrypt(t.hashedAdvKey) : undefined,
          privateKey: t.privateKey ? await encryption.decrypt(t.privateKey) : undefined
        };
      }));
      callback(decrypted);
    });
  },

  saveTag: async (t: Tag) => {
    await encryption.waitReady();
    const encryptedTag = {
      ...t,
      imei: t.imei,
      hashedAdvKey: t.hashedAdvKey ? await encryption.encrypt(t.hashedAdvKey) : undefined,
      privateKey: t.privateKey ? await encryption.encrypt(t.privateKey) : undefined
    };
    if (db) await setDoc(tenantDoc(COLLECTIONS.TAGS, t.id), cleanData(encryptedTag));
    const tags = cache.get<Tag[]>(COLLECTIONS.TAGS, []);
    const idx = tags.findIndex(item => item.id === t.id);
    const isNew = idx < 0;
    if (idx >= 0) tags[idx] = encryptedTag as Tag; else tags.push(encryptedTag as Tag);
    cache.set(COLLECTIONS.TAGS, tags);
    await storage.logAction(null, isNew ? 'CREATE' : 'UPDATE', 'Tag', `${isNew ? 'Cadastro' : 'Atualização'} de tag: ${t.id}`, t.id);
  },

  deleteTag: async (id: string) => {
    if (db) {
      await deleteDoc(tenantDoc(COLLECTIONS.TAGS, id));
      await storage.logAction(null, 'DELETE', 'Tag', `Tag removida: ${id}`, id);
    }
  },

  // --- COMPANIES (regionais internas do tenant) ---
  getCompanies: async (): Promise<Company[]> => {
    const data = await fetchResilient(tenantCollection(COLLECTIONS.COMPANIES)) as Company[];
    if (data.length > 0) cache.set(COLLECTIONS.COMPANIES, data);
    return data;
  },

  saveCompany: async (c: Company) => {
    if (db) {
      const isNew = !(await getDoc(tenantDoc(COLLECTIONS.COMPANIES, c.id))).exists();
      await setDoc(tenantDoc(COLLECTIONS.COMPANIES, c.id), cleanData(c));
      await storage.logAction(null, isNew ? 'CREATE' : 'UPDATE', 'Company', `${isNew ? 'Cadastro' : 'Atualização'} de regional: ${c.name}`, c.id);
    }
    const list = cache.get<Company[]>(COLLECTIONS.COMPANIES, []);
    const idx = list.findIndex(item => item.id === c.id);
    if (idx >= 0) list[idx] = c; else list.push(c);
    cache.set(COLLECTIONS.COMPANIES, list);
  },

  deleteCompany: async (id: string) => {
    if (db) {
      await deleteDoc(tenantDoc(COLLECTIONS.COMPANIES, id));
      await storage.logAction(null, 'DELETE', 'Company', `Regional removida: ${id}`, id);
    }
    const list = cache.get<Company[]>(COLLECTIONS.COMPANIES, []);
    cache.set(COLLECTIONS.COMPANIES, list.filter(c => c.id !== id));
  },

  // --- CATEGORIES ---
  getCategories: async (): Promise<VehicleCategory[]> => {
    const data = await fetchResilient(tenantCollection(COLLECTIONS.CATEGORIES)) as VehicleCategory[];
    if (data.length > 0) cache.set(COLLECTIONS.CATEGORIES, data);
    return data;
  },

  saveCategory: async (cat: VehicleCategory) => {
    if (db) {
      const isNew = !(await getDoc(tenantDoc(COLLECTIONS.CATEGORIES, cat.id))).exists();
      await setDoc(tenantDoc(COLLECTIONS.CATEGORIES, cat.id), cleanData(cat));
      await storage.logAction(null, isNew ? 'CREATE' : 'UPDATE', 'Category', `${isNew ? 'Cadastro' : 'Atualização'} de categoria: ${cat.name}`, cat.id);
    }
    const list = cache.get<VehicleCategory[]>(COLLECTIONS.CATEGORIES, []);
    const idx = list.findIndex(item => item.id === cat.id);
    if (idx >= 0) list[idx] = cat; else list.push(cat);
    cache.set(COLLECTIONS.CATEGORIES, list);
  },

  deleteCategory: async (id: string) => {
    if (db) {
      await deleteDoc(tenantDoc(COLLECTIONS.CATEGORIES, id));
      await storage.logAction(null, 'DELETE', 'Category', `Categoria removida: ${id}`, id);
    }
    const list = cache.get<VehicleCategory[]>(COLLECTIONS.CATEGORIES, []);
    cache.set(COLLECTIONS.CATEGORIES, list.filter(c => c.id !== id));
  },

  // --- STOLEN RECORDS ---
  getStolenRecords: async (): Promise<StolenRecord[]> => {
    const data = await fetchResilient(tenantCollection(COLLECTIONS.STOLEN_RECORDS)) as StolenRecord[];
    if (data.length > 0) cache.set(COLLECTIONS.STOLEN_RECORDS, data);
    return data;
  },

  reportTheft: async (record: StolenRecord) => {
    if (db) {
      await setDoc(tenantDoc(COLLECTIONS.STOLEN_RECORDS, record.id), cleanData(record));
      await updateDoc(tenantDoc(COLLECTIONS.VEHICLES, record.vehicleId), { status: 'stolen' });
      vehiclesList.markStale();
    }
    const list = cache.get<StolenRecord[]>(COLLECTIONS.STOLEN_RECORDS, []);
    list.push(record);
    cache.set(COLLECTIONS.STOLEN_RECORDS, list);
  },

  recoverTheft: async (recordId: string, recoveredValue: number) => {
    if (db) {
      const recordRef = tenantDoc(COLLECTIONS.STOLEN_RECORDS, recordId);
      const recordSnap = await getDoc(recordRef);
      if (recordSnap.exists()) {
        const record = recordSnap.data() as StolenRecord;
        await updateDoc(recordRef, {
          status: 'recovered',
          recoveredAt: Date.now(),
          recoveredValue
        });
        await updateDoc(tenantDoc(COLLECTIONS.VEHICLES, record.vehicleId), { status: 'active' });
      }
    }
    const list = cache.get<StolenRecord[]>(COLLECTIONS.STOLEN_RECORDS, []);
    const idx = list.findIndex(r => r.id === recordId);
    if (idx >= 0) {
      list[idx].status = 'recovered';
      list[idx].recoveredAt = Date.now();
      list[idx].recoveredValue = recoveredValue;
      cache.set(COLLECTIONS.STOLEN_RECORDS, list);
    }
  },

  getStolenRecordByToken: async (token: string): Promise<StolenRecord | null> => {
    if (!db) return null;
    const q = query(tenantCollection(COLLECTIONS.STOLEN_RECORDS), where("trackingToken", "==", token), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return { ...snap.docs[0].data(), id: snap.docs[0].id } as StolenRecord;
  },

  markAsLost: async (recordId: string, vehicleId: string) => {
    if (db) {
      await updateDoc(tenantDoc(COLLECTIONS.STOLEN_RECORDS, recordId), {
        status: 'lost',
        lostAt: Date.now()
      });
      await updateDoc(tenantDoc(COLLECTIONS.VEHICLES, vehicleId), { status: 'inactive' });
    }
  },

  getPublicVehicleLocation: async (vehicleId: string): Promise<LocationHistory | null> => {
    if (!db) return null;
    const snap = await getDoc(tenantDoc(COLLECTIONS.VEHICLES, vehicleId));
    if (snap.exists()) {
      const data = snap.data() as Vehicle;
      return data.lastPosition || null;
    }
    return null;
  },

  getLocations: async (_tagId: string): Promise<LocationHistory[]> => {
    return [];
  },

  // --- PLATFORM INTEGRATIONS (cross-tenant — super admin configura) ---
  getPlatformIntegrations: async (): Promise<PlatformIntegrations> => {
    if (db) {
      try {
        const ref = systemDoc('ktag_settings_v3', PLATFORM_INTEGRATIONS_DOC);
        const snap = await cachedFirestoreRead(`doc:${ref.path}`, () => getDoc(ref));
        if (snap.exists()) {
          const data = snap.data() as PlatformIntegrations;
          cache.set(PLATFORM_INTEGRATIONS_CACHE_KEY, data);
          return data;
        }
      } catch (e: any) {
        if (e?.code !== 'permission-denied') {
          console.warn('Platform integrations fetch failed, fallback ao cache.');
        }
      }
    }
    return cache.get<PlatformIntegrations>(PLATFORM_INTEGRATIONS_CACHE_KEY, {});
  },

  savePlatformIntegrations: async (p: PlatformIntegrations) => {
    if (!db) throw new Error('Firestore indisponível.');
    const payload: PlatformIntegrations = { ...p, updatedAt: Date.now() };
    const ref = systemDoc('ktag_settings_v3', PLATFORM_INTEGRATIONS_DOC);
    await setDoc(ref, cleanData(payload as any), { merge: true });
    invalidateFirestoreReadCache(`doc:${ref.path}`);
    cache.set(PLATFORM_INTEGRATIONS_CACHE_KEY, payload);
  },

  // --- SETTINGS (por tenant agora — D4) ---
  // Faz overlay automático das integrações de plataforma sobre os campos
  // proxy/K-TAG URL/Traqcare token. Assim a app inteira (api.ts, xadtag.ts,
  // hinova.ts) consome valores centralizados sem precisar de mudança.
  getSettings: async (): Promise<AppSettings> => {
    let tenantSettings: AppSettings = {} as AppSettings;
    if (db) {
      try {
        const ref = tenantDoc(COLLECTIONS.SETTINGS, 'config');
        const snap = await cachedFirestoreRead(`doc:${ref.path}`, () => getDoc(ref));
        if (snap.exists()) {
          tenantSettings = snap.data() as AppSettings;
          cache.set(COLLECTIONS.SETTINGS, tenantSettings);
        } else {
          tenantSettings = cache.get<AppSettings>(COLLECTIONS.SETTINGS, {} as AppSettings);
        }
      } catch (e: any) {
        if (e?.code !== 'permission-denied') {
          console.warn('Settings Fetch failed, using local cache.');
        }
        tenantSettings = cache.get<AppSettings>(COLLECTIONS.SETTINGS, {} as AppSettings);
      }
    } else {
      tenantSettings = cache.get<AppSettings>(COLLECTIONS.SETTINGS, {} as AppSettings);
    }

    // Overlay de plataforma: super admin define a URL única do proxy compartilhado.
    // K-TAG URL e Traqcare token permanecem por-tenant (cada empresa configura).
    const platform = await storage.getPlatformIntegrations().catch(() => ({} as PlatformIntegrations));
    return presentSenderContacts({
      ...tenantSettings,
      customProxyUrl: platform.proxyUrl || tenantSettings.customProxyUrl || '',
      aiProvider: platform.aiProvider || tenantSettings.aiProvider,
      geminiApiKey: platform.geminiApiKey || tenantSettings.geminiApiKey,
      openAiApiKey: platform.openAiApiKey || tenantSettings.openAiApiKey,
      anthropicApiKey: platform.anthropicApiKey || tenantSettings.anthropicApiKey,
      groqApiKey: platform.groqApiKey || tenantSettings.groqApiKey,
      deepseekApiKey: platform.deepseekApiKey || tenantSettings.deepseekApiKey,
      nvidiaApiKey: platform.nvidiaApiKey || tenantSettings.nvidiaApiKey,
      nvidiaModel: platform.nvidiaModel || tenantSettings.nvidiaModel,
    });
  },

  // Assina o doc de settings DO TENANT em tempo real (logo whitelabel, nome,
  // anúncio). É a fonte do header (Layout). Sem db, resolve uma vez via getSettings.
  subscribeSettings: (callback: (s: AppSettings) => void): (() => void) => {
    if (!db) {
      storage.getSettings().then(callback).catch(() => callback({} as AppSettings));
      return () => {};
    }
    return onSnapshot(
      tenantDoc(COLLECTIONS.SETTINGS, 'config'),
      (snap) => callback(presentSenderContacts(snap.exists() ? (snap.data() as AppSettings) : ({} as AppSettings))),
      () => callback({} as AppSettings),
    );
  },

  // Subconjunto público (whitelabel/tema) — legível sem auth para pintar
  // Login e splash. Espelhado por saveSettings no doc /public_settings/whitelabel.
  getPublicSettings: async (): Promise<PublicSettings> => {
    if (db) {
      try {
        const ref = tenantDoc(COLLECTIONS.PUBLIC_SETTINGS, PUBLIC_SETTINGS_DOC);
        const snap = await cachedFirestoreRead(`doc:${ref.path}`, () => getDoc(ref));
        if (snap.exists()) {
          const data = snap.data() as PublicSettings;
          cache.set(COLLECTIONS.PUBLIC_SETTINGS, data);
          return data;
        }
      } catch {
        // Cache local cobre — silencioso para evitar ruído em tela de login.
      }
    }
    return cache.get<PublicSettings>(COLLECTIONS.PUBLIC_SETTINGS, {} as PublicSettings);
  },

  saveSettings: async (s: AppSettings) => {
    // customProxyUrl vem da plataforma (super admin) — não persiste no doc
    // do tenant para evitar drift. getSettings sempre faz overlay no read.
    const normalizedSettings = normalizeSenderContacts(s);
    const { customProxyUrl: _p, ...tenantOnly } = normalizedSettings as any;
    const persisted = tenantOnly as AppSettings;
    if (db) {
      const settingsRef = tenantDoc(COLLECTIONS.SETTINGS, 'config');
      await setDoc(settingsRef, cleanData(persisted));
      invalidateFirestoreReadCache(`doc:${settingsRef.path}`);
      // Espelha o subconjunto público — Login/WhitelabelStyles leem deste doc
      // sem precisar de auth. Se falhar (sem permissão de escrita no
      // espelho), seguimos — o doc privado já foi salvo.
      try {
        const publicRef = tenantDoc(COLLECTIONS.PUBLIC_SETTINGS, PUBLIC_SETTINGS_DOC);
        await setDoc(
          publicRef,
          cleanData(pickPublicSettings(normalizedSettings) as any),
        );
        invalidateFirestoreReadCache(`doc:${publicRef.path}`);
      } catch (e) {
        console.warn('Mirror de public_settings falhou:', e);
      }
    }
    cache.set(COLLECTIONS.SETTINGS, normalizedSettings);
    cache.set(COLLECTIONS.PUBLIC_SETTINGS, pickPublicSettings(normalizedSettings));
    // O WhitelabelStyles escuta este evento e relê as cores sem precisar recarregar a página.
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(SETTINGS_SAVED_EVENT));
  },

  // --- AUDIT LOGS ---
  logAction: async (user: User | null, action: AuditLog['action'], entity: string, details: string, entityId?: string) => {
    let currentUser = user;
    if (!currentUser) {
      currentUser = await storage.getSessionUser();
    }
    if (!currentUser) return;

    await encryption.waitReady();
    const logEntry: AuditLog = {
      id: crypto.randomUUID(),
      userId: currentUser.id,
      userName: currentUser.name,
      userEmail: currentUser.email,
      action,
      entity,
      entityId,
      details: await encryption.encrypt(details),
      timestamp: Date.now()
    };
    try {
      const response = await authenticatedFetch('/api/audit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(logEntry) });
      if (!response.ok) console.warn('Backend recusou registro de auditoria:', response.status);
    } catch (error) {
      // Auditoria não deve transformar uma operação já concluída em falso erro
      // para o usuário; o backend registra as mutações críticas diretamente.
      console.warn('Registro de auditoria indisponível:', error);
    }
  },

  getAuditLogs: async (count = 100): Promise<AuditLog[]> => {
    if (!db) return [];
    const q = query(tenantCollection(COLLECTIONS.AUDIT_LOGS), orderBy('timestamp', 'desc'), limit(count));
    const data = await resilientRead<AuditLog>({
      source: COLLECTIONS.AUDIT_LOGS,
      readServer: async () => {
        const snap = await getDocs(q);
        return { rows: snap.docs.map(d => d.data() as AuditLog), fromCache: snap.metadata.fromCache };
      },
      readCache: async () => (await getDocsFromCache(q)).docs.map(d => d.data() as AuditLog),
    });
    try {
      await encryption.waitReady();
      return await Promise.all(data.map(async log => ({
        ...log,
        details: await encryption.decrypt(log.details)
      })));
    } catch (e) {
      reportRead(COLLECTIONS.AUDIT_LOGS, 'failed');
      return [];
    }
  },

  // --- TECHNICIANS ---
  getTechnicians: async (): Promise<Technician[]> => {
    if (!db) return [];
    const res = await fetchResilient(tenantCollection(COLLECTIONS.TECHNICIANS));
    return (res as Technician[]).map(presentTechnicianContacts);
  },

  saveTechnician: async (tech: Technician) => {
    if (tech.cpf && !isValidCPF(tech.cpf)) throw new Error(invalidCpfMessage(tech.cpf));
    if (!isValidPhone(tech.phone)) throw new Error('Telefone deve conter DDD e 10 ou 11 dígitos.');
    const normalized = {
      ...tech,
      cpf: tech.cpf ? normalizeDigits(tech.cpf, 11) : undefined,
      phone: normalizePhone(tech.phone),
    };
    if (db) await setDoc(tenantDoc(COLLECTIONS.TECHNICIANS, tech.id), cleanData(normalized));
  },

  deleteTechnician: async (id: string) => {
    if (db) await deleteDoc(tenantDoc(COLLECTIONS.TECHNICIANS, id));
  },

  // --- SCHEDULES ---
  getSchedules: async (role: string, userId: string): Promise<Schedule[]> => {
    if (!db) return [];
    let q: Query;
    if (role === 'user') {
      q = query(tenantCollection(COLLECTIONS.SCHEDULES), where('requesterId', '==', userId));
    } else if (role === 'technician') {
      q = query(tenantCollection(COLLECTIONS.SCHEDULES), where('technicianId', '==', userId));
    } else {
      q = tenantCollection(COLLECTIONS.SCHEDULES);
    }
    // Continua lançando em falha (os chamadores já tratam), mas registra o resultado para o aviso da tela.
    try {
      const snap = await getDocs(q);
      reportRead(COLLECTIONS.SCHEDULES, classifySnapshot({ empty: snap.empty, fromCache: snap.metadata.fromCache }));
      return snap.docs.map(d => presentScheduleContacts(d.data() as Schedule));
    } catch (error) {
      reportRead(COLLECTIONS.SCHEDULES, (error as { code?: string })?.code === 'permission-denied' ? 'denied' : 'failed');
      throw error;
    }
  },

  // Agendamentos de um veículo: por vehicleId e por placa (vehiclePlate é gravado em texto puro, em maiúsculas,
  // sem separadores, pelo formulário de agendamento), sem duplicar. Lança se não deu para ler.
  getSchedulesForVehicle: async (v: Pick<Vehicle, 'id' | 'plate'>): Promise<Schedule[]> => {
    if (!db) return [];
    const plates = new Set<string>();
    const rawPlate = String(v.plate || '').trim().toUpperCase();
    const normalizedPlate = rawPlate.replace(/[^A-Z0-9]/g, '');
    if (normalizedPlate) plates.add(normalizedPlate);
    if (rawPlate) plates.add(rawPlate);
    const col = tenantCollection(COLLECTIONS.SCHEDULES);
    const queries: Query[] = [
      ...(v.id ? [query(col, where('vehicleId', '==', v.id))] : []),
      ...[...plates].map(plate => query(col, where('vehiclePlate', '==', plate))),
    ];
    const snaps = await Promise.all(queries.map(q => getDocs(q)));
    // Resposta vazia vinda da cópia local não prova que não há agendamentos.
    if (snaps.some(snap => classifySnapshot({ empty: snap.empty, fromCache: snap.metadata.fromCache }) === 'failed')) {
      throw new Error('Sem conexão: não foi possível ler os agendamentos deste veículo.');
    }
    const byId = new Map<string, Schedule>();
    snaps.forEach(snap => snap.docs.forEach(d => {
      if (!byId.has(d.id)) byId.set(d.id, presentScheduleContacts(d.data() as Schedule));
    }));
    return [...byId.values()];
  },

  saveSchedule: async (s: Schedule) => {
    if (db) {
      if (s.clientPhone && !isValidPhone(s.clientPhone)) throw new Error('Telefone do cliente deve conter DDD e 10 ou 11 dígitos.');
      const normalized = {
        ...s,
        clientPhone: s.clientPhone ? normalizePhone(s.clientPhone) : undefined,
      };
      const isNew = !(await getDoc(tenantDoc(COLLECTIONS.SCHEDULES, s.id))).exists();
      await setDoc(tenantDoc(COLLECTIONS.SCHEDULES, s.id), cleanData(normalized));
      await storage.logAction(null, isNew ? 'CREATE' : 'UPDATE', 'Schedule', `${isNew ? 'Nova solicitação' : 'Atualização'} de agendamento: ${s.vehiclePlate}`, s.id);
    }
  },

  deleteSchedule: async (id: string) => {
    if (db) {
      await deleteDoc(tenantDoc(COLLECTIONS.SCHEDULES, id));
      await storage.logAction(null, 'DELETE', 'Schedule', `Agendamento removido: ${id}`, id);
    }
  },

  subscribeToSchedules: (role: string, userId: string, onUpdate: (schedules: Schedule[]) => void, onError?: (error: Error) => void) => {
    if (!db) return () => {};
    let q: Query;
    if (role === 'user') {
      q = query(tenantCollection(COLLECTIONS.SCHEDULES), where('requesterId', '==', userId));
    } else if (role === 'technician') {
      q = query(tenantCollection(COLLECTIONS.SCHEDULES), where('technicianId', '==', userId));
    } else {
      q = tenantCollection(COLLECTIONS.SCHEDULES);
    }
    const key = `${activeTenant.id}:schedules:${role}:${userId}`;
    let subscription = scheduleSubscriptions.get(key);
    if (!subscription) {
      const callbacks = new Set<(schedules: Schedule[]) => void>();
      const created: ScheduleSubscription = { callbacks, unsubscribe: () => {}, errorCallbacks: new Set() };
      let staleTimer: ReturnType<typeof setTimeout> | undefined;
      // includeMetadataChanges: sem ele o Firestore não avisa quando o servidor confirma dados iguais aos da cópia local.
      const stop = onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
        clearTimeout(staleTimer);
        const state = classifySnapshot({ empty: snap.empty, fromCache: snap.metadata.fromCache });
        if (state === 'stale') staleTimer = setTimeout(() => reportRead(COLLECTIONS.SCHEDULES, 'stale'), STALE_SUBSCRIPTION_MS);
        else reportRead(COLLECTIONS.SCHEDULES, state);
        // Mudou só a origem (cópia local → servidor): os dados são os mesmos, não redesenha as telas.
        if (created.latest && snap.docChanges().length === 0) return;
        const schedules = snap.docs.map(d => presentScheduleContacts(d.data() as Schedule));
        created.latest = schedules;
        callbacks.forEach(callback => callback(schedules));
      }, (error) => {
        clearTimeout(staleTimer);
        reportRead(COLLECTIONS.SCHEDULES, error.code === 'permission-denied' ? 'denied' : 'failed');
        scheduleSubscriptions.delete(key);
        created.errorCallbacks.forEach(callback => callback(error));
      });
      created.unsubscribe = () => { clearTimeout(staleTimer); stop(); };
      subscription = created;
      scheduleSubscriptions.set(key, subscription);
    }
    subscription.callbacks.add(onUpdate);
    if (onError) subscription.errorCallbacks.add(onError);
    // Assinatura compartilhada: quem entra depois (ex.: a Central, com o aviso de notificações já ouvindo) recebe o último estado.
    if (subscription.latest) onUpdate(subscription.latest);

    return () => {
      const current = scheduleSubscriptions.get(key);
      if (!current) return;
      current.callbacks.delete(onUpdate);
      if (onError) current.errorCallbacks.delete(onError);
      if (current.callbacks.size === 0) {
        current.unsubscribe();
        scheduleSubscriptions.delete(key);
      }
    };
  },

  // --- FEEDBACK ---
  saveFeedback: async (feedback: Feedback) => {
    if (db) {
      await setDoc(tenantDoc(COLLECTIONS.FEEDBACKS, feedback.id), cleanData(feedback));
      await storage.logAction(null, 'CREATE', 'Feedback', `Novo feedback enviado: ${feedback.type}`, feedback.id);
    }
  },

  getFeedbacks: async (): Promise<Feedback[]> => {
    if (!db) return [];
    const q = query(tenantCollection(COLLECTIONS.FEEDBACKS), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as Feedback);
  },

  // --- SYSTEM UPDATES (por tenant nesta fase; vira global na fase do painel admin) ---
  saveSystemUpdate: async (update: SystemUpdate) => {
    if (db) {
      const isNew = !(await getDoc(tenantDoc(COLLECTIONS.SYSTEM_UPDATES, update.id))).exists();
      await setDoc(tenantDoc(COLLECTIONS.SYSTEM_UPDATES, update.id), cleanData(update));
      await storage.logAction(null, isNew ? 'CREATE' : 'UPDATE', 'SystemUpdate', `${isNew ? 'Nova atualização' : 'Edição'} de sistema: ${update.title}`, update.id);
    }
  },

  getSystemUpdates: async (): Promise<SystemUpdate[]> => {
    if (!db) return [];
    const q = query(tenantCollection(COLLECTIONS.SYSTEM_UPDATES), orderBy('date', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as SystemUpdate);
  },

  deleteSystemUpdate: async (id: string) => {
    if (db) {
      await deleteDoc(tenantDoc(COLLECTIONS.SYSTEM_UPDATES, id));
      await storage.logAction(null, 'DELETE', 'SystemUpdate', `Atualização removida: ${id}`, id);
    }
  },

  // --- SHIPMENTS ---
  subscribeShipments: (callback: (shipments: Shipment[]) => void) => {
    if (!db) return () => {};
    const q = query(tenantCollection(COLLECTIONS.SHIPMENTS), orderBy('dataCriacao', 'desc'));
    return onSnapshot(q, async (snap) => {
      const raw = snap.docs.map(d => ({ ...d.data(), id: d.id })) as Shipment[];
      await encryption.waitReady();
      const decrypted = await Promise.all(raw.map(async s => ({
        ...s,
        destinatario: {
          ...s.destinatario,
          nome: await encryption.decrypt(s.destinatario.nome),
          enderecoCompleto: await encryption.decrypt(s.destinatario.enderecoCompleto)
        }
      })));
      callback(decrypted);
    });
  },

  saveShipment: async (s: Shipment) => {
    await encryption.waitReady();
    const encryptedShipment = {
      ...s,
      destinatario: {
        ...s.destinatario,
        nome: await encryption.encrypt(s.destinatario.nome),
        enderecoCompleto: await encryption.encrypt(s.destinatario.enderecoCompleto)
      }
    };
    if (db) {
      const isNew = !(await getDoc(tenantDoc(COLLECTIONS.SHIPMENTS, s.id))).exists();
      await setDoc(tenantDoc(COLLECTIONS.SHIPMENTS, s.id), cleanData(encryptedShipment as any));
      await storage.logAction(null, isNew ? 'CREATE' : 'UPDATE', 'Shipment', `${isNew ? 'Nova remessa' : 'Atualização de remessa'}: ${s.titulo}`, s.id);
    }
  },

  updateShipmentStatus: async (id: string, status: Shipment['status'], trackingCode?: string) => {
    if (db) {
      const updates: Partial<Shipment> = { status, updatedAt: Date.now() };
      if (trackingCode !== undefined) updates.codigoRastreio = trackingCode;
      if (status === 'enviado') updates.dataEnvio = Date.now();
      if (status === 'entregue') updates.dataEntrega = Date.now();
      await updateDoc(tenantDoc(COLLECTIONS.SHIPMENTS, id), updates as any);
      await storage.logAction(null, 'UPDATE', 'Shipment', `Status da remessa alterado para ${status}`, id);
    }
  },

  updateShipment: async (id: string, updates: Partial<Shipment>) => {
    if (db) {
      await updateDoc(tenantDoc(COLLECTIONS.SHIPMENTS, id), { ...updates, updatedAt: Date.now() } as any);
      await storage.logAction(null, 'UPDATE', 'Shipment', `Dados da remessa atualizados via sync Melhor Envio`, id);
    }
  },

  deleteShipment: async (id: string) => {
    if (db) {
      await deleteDoc(tenantDoc(COLLECTIONS.SHIPMENTS, id));
      await storage.logAction(null, 'DELETE', 'Shipment', `Remessa removida: ${id}`, id);
    }
  },

  // --- SHIPPING ADDRESSES ---
  subscribeShippingAddresses: (consultorId: string | undefined, callback: (addresses: ShippingAddress[]) => void) => {
    if (!db) return () => {};
    return onSnapshot(tenantCollection(COLLECTIONS.SHIPPING_ADDRESSES), async (snap) => {
      let raw = snap.docs.map(d => ({ ...d.data(), id: d.id })) as ShippingAddress[];
      if (consultorId) {
        raw = raw.filter((a: any) => a.consultorId === consultorId);
      }
      await encryption.waitReady();
      const decrypted = await Promise.all(raw.map(async (a: any) => ({
        ...a,
        enderecoCompleto: await encryption.decrypt(a.enderecoCompleto)
      })));
      callback(decrypted as ShippingAddress[]);
    });
  },

  saveShippingAddress: async (a: ShippingAddress) => {
    await encryption.waitReady();
    const enc: any = {
      ...a,
      enderecoCompleto: await encryption.encrypt((a as any).enderecoCompleto)
    };
    if (db) {
      const isNew = !(await getDoc(tenantDoc(COLLECTIONS.SHIPPING_ADDRESSES, (a as any).id))).exists();
      await setDoc(tenantDoc(COLLECTIONS.SHIPPING_ADDRESSES, (a as any).id), cleanData(enc));
      await storage.logAction(null, isNew ? 'CREATE' : 'UPDATE', 'ShippingAddress', `${isNew ? 'Novo endereço' : 'Atualização de endereço'}: ${(a as any).apelido}`, (a as any).id);
    }
  },

  deleteShippingAddress: async (id: string) => {
    if (db) {
      await deleteDoc(tenantDoc(COLLECTIONS.SHIPPING_ADDRESSES, id));
      await storage.logAction(null, 'DELETE', 'ShippingAddress', `Endereço removido: ${id}`, id);
    }
  },

  // --- TECHNICIAN PAYMENTS ---
  getTechnicianPayments: async (technicianId?: string): Promise<any[]> => {
    if (!db) return [];
    try {
      const base = tenantCollection(COLLECTIONS.TECHNICIAN_PAYMENTS);
      const q: Query = technicianId ? query(base, where('technicianId', '==', technicianId)) : base;
      const snap = await getDocs(q);
      return snap.docs.map(d => d.data());
    } catch (e) {
      console.error("Error fetching technician payments", e);
      return [];
    }
  },

  saveTechnicianPayment: async (payment: any) => {
    if (db) {
      await setDoc(tenantDoc(COLLECTIONS.TECHNICIAN_PAYMENTS, payment.id), cleanData(payment));
      await storage.logAction(null, 'CREATE', 'TechnicianPayment', `Pagamento registrado: ${payment.id}`, payment.id);
    }
  },

  deleteTechnicianPayment: async (id: string) => {
    if (db) {
      await deleteDoc(tenantDoc(COLLECTIONS.TECHNICIAN_PAYMENTS, id));
      await storage.logAction(null, 'DELETE', 'TechnicianPayment', `Pagamento removido: ${id}`, id);
    }
  },

  // --- CUSTOM ROLES ---
  getCustomRoles: async () => {
    if (!db) return [];
    const snap = await getDocs(tenantCollection(COLLECTIONS.CUSTOM_ROLES));
    return snap.docs.map(d => d.data() as any);
  },

  saveCustomRole: async (role: any) => {
    if (db) {
      await setDoc(tenantDoc(COLLECTIONS.CUSTOM_ROLES, role.id), cleanData(role));
      await storage.logAction(null, 'UPDATE', 'CustomRole', `Cargo salvo: ${role.name}`, role.id);
    }
  },

  deleteCustomRole: async (id: string) => {
    if (db) {
      await deleteDoc(tenantDoc(COLLECTIONS.CUSTOM_ROLES, id));
      await storage.logAction(null, 'DELETE', 'CustomRole', `Cargo deletado: ${id}`, id);
    }
  },

  // --- ATIVOS E CONECTIVIDADE ---
  getTrackers: async (): Promise<Tracker[]> => fetchResilient(tenantCollection(COLLECTIONS.TRACKERS)) as Promise<Tracker[]>,
  subscribeTrackers: (callback: (items: Tracker[]) => void) => {
    if (!db) return () => {};
    return onSnapshot(tenantCollection(COLLECTIONS.TRACKERS), (snap) => callback(snap.docs.map((item) => ({ ...item.data(), id: item.id } as Tracker))));
  },
  getSimCards: async (): Promise<SimCard[]> => {
    const rows = await fetchResilient(tenantCollection(COLLECTIONS.SIM_CARDS)) as SimCard[];
    return rows.map(presentSimCardContacts);
  },
  getEquipmentSuppliers: async (): Promise<EquipmentSupplier[]> => {
    const rows = await fetchResilient(tenantCollection(COLLECTIONS.EQUIPMENT_SUPPLIERS)) as EquipmentSupplier[];
    return rows.map(presentSupplierContacts);
  },
  getEquipmentPurchases: async (): Promise<EquipmentPurchase[]> => fetchResilient(tenantCollection(COLLECTIONS.EQUIPMENT_PURCHASES)) as Promise<EquipmentPurchase[]>,
  getInventoryMovements: async (): Promise<InventoryMovement[]> => fetchResilient(tenantCollection(COLLECTIONS.INVENTORY_MOVEMENTS)) as Promise<InventoryMovement[]>,

  saveTracker: async (item: Tracker) => {
    if (!db) return;
    await setDoc(tenantDoc(COLLECTIONS.TRACKERS, item.id), cleanData(item));
    await storage.logAction(null, 'UPDATE', 'Tracker', `Rastreador salvo: ${item.imei}`, item.id);
  },
  saveSimCard: async (item: SimCard) => {
    if (!db) return;
    const normalized = normalizeSimCardContacts(item);
    await setDoc(tenantDoc(COLLECTIONS.SIM_CARDS, item.id), cleanData(normalized));
    await storage.logAction(null, 'UPDATE', 'SimCard', `Linha salva: ${item.iccid}`, item.id);
  },
  deleteSimCard: async (id: string, iccid?: string) => {
    if (!db) return;
    await deleteDoc(tenantDoc(COLLECTIONS.SIM_CARDS, id));
    await storage.logAction(null, 'DELETE', 'SimCard', `Chip removido: ${iccid || id}`, id);
  },
  saveEquipmentSupplier: async (item: EquipmentSupplier) => {
    if (!db) return;
    const normalized = normalizeSupplierContacts(item);
    await setDoc(tenantDoc(COLLECTIONS.EQUIPMENT_SUPPLIERS, item.id), cleanData(normalized));
  },
  saveEquipmentPurchase: async (item: EquipmentPurchase) => {
    if (!db) return;
    await setDoc(tenantDoc(COLLECTIONS.EQUIPMENT_PURCHASES, item.id), cleanData(item));
  },
  saveInventoryMovement: async (item: InventoryMovement) => {
    if (!db) return;
    await setDoc(tenantDoc(COLLECTIONS.INVENTORY_MOVEMENTS, item.id), cleanData(item));
  },

  saveAssetBatch: async (collectionName: 'trackers' | 'sim_cards', items: Array<Tracker | SimCard>) => {
    if (!db || items.length === 0) return;
    const normalizedItems = collectionName === 'sim_cards'
      ? items.map((item) => normalizeSimCardContacts(item as SimCard))
      : items;
    // Firestore aceita até 500 operações; 450 deixa margem para evolução do lote.
    for (let offset = 0; offset < normalizedItems.length; offset += 450) {
      const batch = writeBatch(db);
      normalizedItems.slice(offset, offset + 450).forEach((item) => {
        batch.set(tenantDoc(collectionName, item.id), cleanData(item));
      });
      await batch.commit();
    }
    await storage.logAction(null, 'CREATE', 'InventoryBatch', `${items.length} itens importados em ${collectionName}`);
  },

  // --- LOCAL-ONLY ---
  getTheme: () => localStorage.getItem('ktag_theme') || 'light',
  setTheme: (t: string) => localStorage.setItem('ktag_theme', t),
  getNotifications: () => cache.get<AppNotification[]>('notifications', []),
  saveNotifications: (n: AppNotification[]) => cache.set('notifications', n),
};
