import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./firestoreReadTelemetry', () => ({ recordFirestoreRead: vi.fn() }));

import { invalidateFirestoreReadCache } from './firestoreReadCache';
import { getReadState, resetReadHealth } from './readHealth';
import { resilientRead } from './resilientRead';

const KEY = 'collection:tenants/t1/tags';
const row = (id: string) => ({ id });

beforeEach(() => {
  resetReadHealth();
  invalidateFirestoreReadCache(KEY);
});

const run = (readServer: () => Promise<{ rows: { id: string }[]; fromCache: boolean }>, readCache: () => Promise<{ id: string }[]>) =>
  resilientRead({ key: KEY, source: 'tags', readServer, readCache });

describe('resilientRead', () => {
  it('servidor respondeu: devolve as linhas, registra ok e usa o cache de 45 s', async () => {
    const readServer = vi.fn().mockResolvedValue({ rows: [row('a')], fromCache: false });
    const readCache = vi.fn();
    expect(await run(readServer, readCache)).toEqual([row('a')]);
    expect(getReadState('tags')).toBe('ok');
    expect(await run(readServer, readCache)).toEqual([row('a')]);
    expect(readServer).toHaveBeenCalledTimes(1);
    expect(readCache).not.toHaveBeenCalled();
  });

  it('coleção vazia de verdade (servidor) é ok', async () => {
    expect(await run(async () => ({ rows: [], fromCache: false }), vi.fn())).toEqual([]);
    expect(getReadState('tags')).toBe('ok');
  });

  it('erro do servidor com cópia local: devolve a cópia e registra stale', async () => {
    const result = await run(() => Promise.reject(new Error('rede')), async () => [row('c')]);
    expect(result).toEqual([row('c')]);
    expect(getReadState('tags')).toBe('stale');
  });

  it('erro do servidor sem cópia local: devolve lista vazia e registra failed', async () => {
    const result = await run(() => Promise.reject(new Error('rede')), async () => []);
    expect(result).toEqual([]);
    expect(getReadState('tags')).toBe('failed');
  });

  it('erro do servidor e leitura local também falha: lista vazia e failed, sem lançar', async () => {
    const result = await run(() => Promise.reject(new Error('rede')), () => Promise.reject(new Error('sem cache')));
    expect(result).toEqual([]);
    expect(getReadState('tags')).toBe('failed');
  });

  it('offline vazio (fromCache) é failed e devolve lista vazia', async () => {
    const readCache = vi.fn();
    expect(await run(async () => ({ rows: [], fromCache: true }), readCache)).toEqual([]);
    expect(getReadState('tags')).toBe('failed');
    expect(readCache).not.toHaveBeenCalled();
  });

  it('offline com dados (fromCache) devolve os dados e registra stale', async () => {
    expect(await run(async () => ({ rows: [row('x')], fromCache: true }), vi.fn())).toEqual([row('x')]);
    expect(getReadState('tags')).toBe('stale');
  });

  it('permission-denied registra denied, devolve vazio e não tenta a cópia local', async () => {
    const readCache = vi.fn();
    const result = await run(() => Promise.reject(Object.assign(new Error('negado'), { code: 'permission-denied' })), readCache);
    expect(result).toEqual([]);
    expect(getReadState('tags')).toBe('denied');
    expect(readCache).not.toHaveBeenCalled();
  });

  it('falha seguida de sucesso: a segunda chamada lê o servidor de novo e o aviso some', async () => {
    const readServer = vi.fn()
      .mockRejectedValueOnce(new Error('rede'))
      .mockResolvedValueOnce({ rows: [row('a')], fromCache: false });
    expect(await run(readServer, async () => [])).toEqual([]);
    expect(getReadState('tags')).toBe('failed');
    expect(await run(readServer, async () => [])).toEqual([row('a')]);
    expect(readServer).toHaveBeenCalledTimes(2);
    expect(getReadState('tags')).toBe('ok');
  });

  it('offline vazio seguido de sucesso também lê o servidor de novo', async () => {
    const readServer = vi.fn()
      .mockResolvedValueOnce({ rows: [], fromCache: true })
      .mockResolvedValueOnce({ rows: [row('a')], fromCache: false });
    await run(readServer, async () => []);
    expect(await run(readServer, async () => [])).toEqual([row('a')]);
    expect(readServer).toHaveBeenCalledTimes(2);
  });

  it('sem chave de cache lê sempre o servidor', async () => {
    const readServer = vi.fn().mockResolvedValue({ rows: [row('a')], fromCache: false });
    const read = () => resilientRead({ source: 'audit_logs', readServer, readCache: async () => [] });
    await read();
    await read();
    expect(readServer).toHaveBeenCalledTimes(2);
    expect(getReadState('audit_logs')).toBe('ok');
  });
});
