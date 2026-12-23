import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fs = vi.hoisted(() => ({
  getDocs: vi.fn(),
  getDocsFromCache: vi.fn(),
  getDoc: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  onSnapshot: vi.fn(),
  query: vi.fn((col: unknown, ...clauses: unknown[]) => ({ col, clauses })),
  where: vi.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
}));

vi.mock('firebase/firestore', () => ({
  getDocs: fs.getDocs,
  getDocsFromCache: fs.getDocsFromCache,
  getDoc: fs.getDoc,
  updateDoc: fs.updateDoc,
  setDoc: fs.setDoc,
  deleteDoc: fs.deleteDoc,
  addDoc: vi.fn(),
  query: fs.query,
  where: fs.where,
  orderBy: vi.fn(),
  limit: vi.fn(),
  onSnapshot: fs.onSnapshot,
  writeBatch: vi.fn(),
  deleteField: () => 'DELETE_FIELD',
}));
vi.mock('./firebase', () => ({ db: {}, auth: null }));
vi.mock('../lib/firestore', () => ({
  tenantCollection: (name: string) => ({ path: `tenants/t1/${name}`, id: name }),
  tenantDoc: (name: string, id: string) => ({ path: `tenants/t1/${name}/${id}` }),
  systemDoc: vi.fn(),
}));
vi.mock('./activeTenant', () => ({ activeTenant: { id: 't1', isReady: () => true } }));
vi.mock('./encryption', () => ({
  encryption: { waitReady: async () => undefined, decrypt: async (v: string) => `dec(${v})`, encrypt: async (v: string) => `enc(${v})` },
}));
vi.mock('./security', () => ({ securityService: { generateSearchIndex: async () => 'hash' } }));
vi.mock('./authenticatedFetch', () => ({ authenticatedFetch: vi.fn(async () => ({ ok: true })) }));
vi.mock('./vehiclesListApi', () => ({ vehiclesList: { load: vi.fn(), markStale: vi.fn() } }));
vi.mock('../lib/firestoreReadTelemetry', () => ({ recordFirestoreRead: vi.fn() }));

import { invalidateFirestoreReadCache } from '../lib/firestoreReadCache';
import { getReadState, resetReadHealth } from '../lib/readHealth';
import { storage } from './storage';
import { vehiclesList } from './vehiclesListApi';

const docSnap = (id: string, data: Record<string, unknown> | null, fromCache = false) => ({
  id,
  exists: () => data !== null,
  data: () => data,
  metadata: { fromCache },
});
const listSnap = (rows: { id: string; data: Record<string, unknown> }[], fromCache = false) => ({
  docs: rows.map(r => ({ id: r.id, data: () => r.data })),
  empty: rows.length === 0,
  metadata: { fromCache },
});

beforeEach(() => {
  vi.clearAllMocks();
  resetReadHealth();
  invalidateFirestoreReadCache('collection:tenants/t1');
});

describe('storage: leitura resiliente', () => {
  it('falha de rede sem cópia local devolve lista, registra failed e a nova tentativa lê o servidor', async () => {
    fs.getDocs.mockRejectedValueOnce(new Error('rede'));
    fs.getDocsFromCache.mockResolvedValueOnce(listSnap([], true));
    expect(await storage.getTags()).toEqual([]);
    expect(getReadState('tags')).toBe('failed');

    fs.getDocs.mockResolvedValueOnce(listSnap([{ id: 't1', data: { name: 'Tag 1', type: 'K_TAG' } }]));
    const tags = await storage.getTags();
    expect(tags.map(t => t.id)).toEqual(['t1']);
    expect(getReadState('tags')).toBe('ok');
    expect(fs.getDocs).toHaveBeenCalledTimes(2);
  });

  it('getVehicles registra vehicles como ok quando a API responde', async () => {
    vi.mocked(vehiclesList.load).mockResolvedValueOnce([]);
    await storage.getVehicles();
    expect(getReadState('vehicles')).toBe('ok');
  });
});

describe('storage: leitura por id', () => {
  it('devolve o veículo apresentado como a lista (placa e chassi decifrados)', async () => {
    fs.getDoc.mockResolvedValueOnce(docSnap('v1', { plate: 'AAA', chassis: 'CCC', model: 'Gol' }));
    expect(await storage.getVehicleById('v1')).toMatchObject({ id: 'v1', plate: 'dec(AAA)', chassis: 'dec(CCC)', model: 'Gol' });
  });

  it('null só quando o servidor confirma que não existe', async () => {
    fs.getDoc.mockResolvedValueOnce(docSnap('x', null, false));
    expect(await storage.getVehicleById('x')).toBeNull();
    fs.getDoc.mockResolvedValueOnce(docSnap('x', null, false));
    expect(await storage.getClientById('x')).toBeNull();
    fs.getDoc.mockResolvedValueOnce(docSnap('x', null, false));
    expect(await storage.getTagById('x')).toBeNull();
  });

  it('erro de leitura e cópia local vazia (offline) lançam, em vez de virar "não existe"', async () => {
    fs.getDoc.mockRejectedValueOnce(new Error('rede'));
    await expect(storage.getVehicleById('v1')).rejects.toThrow('rede');
    fs.getDoc.mockResolvedValueOnce(docSnap('c1', null, true));
    await expect(storage.getClientById('c1')).rejects.toThrow();
    fs.getDoc.mockResolvedValueOnce(docSnap('t1', null, true));
    await expect(storage.getTagById('t1')).rejects.toThrow();
  });

  it('cliente por id sai formatado como na lista', async () => {
    fs.getDoc.mockResolvedValueOnce(docSnap('c1', { name: 'N', cpf: '12345678909', phone: '84999990000' }));
    const client = await storage.getClientById('c1');
    expect(client?.name).toBe('dec(N)');
  });
});

describe('storage: agendamentos do veículo', () => {
  it('busca por vehicleId e por placa e não duplica', async () => {
    const same = { id: 's1', data: { id: 's1', vehiclePlate: 'ABC1D23' } };
    fs.getDocs
      .mockResolvedValueOnce(listSnap([same]))
      .mockResolvedValueOnce(listSnap([same, { id: 's2', data: { id: 's2', vehiclePlate: 'ABC1D23' } }]))
      .mockResolvedValueOnce(listSnap([]));
    const result = await storage.getSchedulesForVehicle({ id: 'v1', plate: 'abc-1d23' });
    expect(result.map(s => s.id).sort()).toEqual(['s1', 's2']);
    const wheres = fs.where.mock.calls.map(c => [c[0], c[2]]);
    expect(wheres).toContainEqual(['vehicleId', 'v1']);
    expect(wheres).toContainEqual(['vehiclePlate', 'ABC1D23']);
  });

  it('lança quando a leitura falha ou só a cópia local vazia respondeu', async () => {
    fs.getDocs.mockRejectedValue(new Error('rede'));
    await expect(storage.getSchedulesForVehicle({ id: 'v1', plate: 'ABC1D23' })).rejects.toThrow('rede');
    fs.getDocs.mockReset();
    fs.getDocs.mockResolvedValue(listSnap([], true));
    await expect(storage.getSchedulesForVehicle({ id: 'v1', plate: 'ABC1D23' })).rejects.toThrow();
  });
});

describe('storage: gravações parciais', () => {
  it('updateVehicleFields envia só o patch, limpa o campo undefined e marca a lista como velha', async () => {
    await storage.updateVehicleFields('v1', { requiresTagReview: true, tagReviewUrgentUntil: undefined });
    expect(fs.updateDoc).toHaveBeenCalledWith({ path: 'tenants/t1/vehicles/v1' }, { requiresTagReview: true, tagReviewUrgentUntil: 'DELETE_FIELD' });
    expect(fs.setDoc).not.toHaveBeenCalled();
    expect(vehiclesList.markStale).toHaveBeenCalled();
  });

  it('updateTagFields envia só o patch (sem updatedAt nem campos protegidos)', async () => {
    await storage.updateTagFields('t1', { isActivated: true });
    expect(fs.updateDoc).toHaveBeenCalledWith({ path: 'tenants/t1/tags/t1' }, { isActivated: true });
    expect(fs.setDoc).not.toHaveBeenCalled();
  });

  it('a gravação invalida o cache da coleção: a próxima leitura vai ao servidor', async () => {
    fs.getDocs.mockResolvedValue(listSnap([{ id: 't1', data: { name: 'A' } }]));
    await storage.getTags();
    await storage.getTags();
    expect(fs.getDocs).toHaveBeenCalledTimes(1);
    await storage.updateTagFields('t1', { isActivated: false });
    await storage.getTags();
    expect(fs.getDocs).toHaveBeenCalledTimes(2);
  });
});

describe('storage: updateUserProfile', () => {
  it('campos limpos (undefined) são apagados; os demais mantêm o comportamento', async () => {
    await storage.updateUserProfile('u1', {
      name: 'Ana',
      role: 'user',
      customRoleId: undefined,
      technicianId: undefined,
      cpf: undefined,
      phone: undefined,
      pixKey: undefined,
    });
    const payload = fs.updateDoc.mock.calls[0][1];
    expect(payload).toMatchObject({
      name: 'enc(Ana)',
      role: 'user',
      customRoleId: 'DELETE_FIELD',
      technicianId: 'DELETE_FIELD',
      cpf: 'DELETE_FIELD',
      phone: 'DELETE_FIELD',
      pixKey: 'DELETE_FIELD',
    });
  });

  it('campo que não veio no patch não é tocado; outros undefined continuam ignorados', async () => {
    await storage.updateUserProfile('u1', { name: 'Ana', email: undefined });
    const payload = fs.updateDoc.mock.calls[0][1];
    expect(payload).toEqual({ name: 'enc(Ana)' });
  });
});

describe('getSchedules', () => {
  beforeEach(() => { resetReadHealth(); fs.getDocs.mockReset(); });

  it('registra a falha e continua lançando para o chamador', async () => {
    fs.getDocs.mockRejectedValueOnce(new Error('rede'));
    await expect(storage.getSchedules('admin', 'u1')).rejects.toThrow('rede');
    expect(getReadState('schedules')).toBe('failed');
  });

  it('volta a ok depois de uma leitura do servidor', async () => {
    fs.getDocs.mockRejectedValueOnce(new Error('rede'));
    await storage.getSchedules('admin', 'u1').catch(() => undefined);
    fs.getDocs.mockResolvedValueOnce(listSnap([]));
    expect(await storage.getSchedules('admin', 'u1')).toEqual([]);
    expect(getReadState('schedules')).toBe('ok');
  });
});

describe('subscribeToSchedules', () => {
  type Emit = (snap: unknown) => void;
  const emission = (rows: { id: string; data: Record<string, unknown> }[], fromCache: boolean, changes = rows.length) => ({
    ...listSnap(rows, fromCache), docChanges: () => Array.from({ length: changes }),
  });
  const start = () => {
    const onUpdate = vi.fn();
    const unsubscribe = storage.subscribeToSchedules('admin', 'u1', onUpdate);
    const call = fs.onSnapshot.mock.calls[fs.onSnapshot.mock.calls.length - 1] as unknown[];
    return { onUpdate, unsubscribe, next: call[2] as Emit, fail: call[3] as Emit };
  };

  beforeEach(() => { vi.useFakeTimers(); resetReadHealth(); fs.onSnapshot.mockReset().mockReturnValue(vi.fn()); });
  afterEach(() => { vi.useRealTimers(); });

  it('agenda vazia só da cópia local conta como falha e volta a ok quando o servidor confirma', () => {
    const { onUpdate, unsubscribe, next } = start();
    next(emission([], true));
    expect(getReadState('schedules')).toBe('failed');
    next(emission([], false));
    expect(getReadState('schedules')).toBe('ok');
    expect(onUpdate).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('cópia local com dados só vira aviso se o servidor demorar', () => {
    const { onUpdate, unsubscribe, next } = start();
    const rows = [{ id: 's1', data: { id: 's1' } }];
    next(emission(rows, true));
    expect(getReadState('schedules')).toBeUndefined();
    vi.advanceTimersByTime(5_000);
    expect(getReadState('schedules')).toBe('stale');
    next(emission(rows, false, 0));
    expect(getReadState('schedules')).toBe('ok');
    expect(onUpdate).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('erro da escuta registra falha; sem permissão registra negado', () => {
    start().fail(Object.assign(new Error('x'), { code: 'unavailable' }));
    expect(getReadState('schedules')).toBe('failed');
    start().fail(Object.assign(new Error('x'), { code: 'permission-denied' }));
    expect(getReadState('schedules')).toBe('denied');
  });
});
