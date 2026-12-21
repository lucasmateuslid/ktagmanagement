import { describe, expect, it, vi } from 'vitest';
import type { Vehicle } from '../types';
import { createVehiclesListClient } from './vehiclesListApi';

const vehicle = (id: string, plate: string) => ({ id, plate, model: 'GOL' }) as unknown as Vehicle;
const ok = (data: Vehicle[], etag: string) => new Response(JSON.stringify({ ok: true, data, count: data.length }), { status: 200, headers: { ETag: etag } });
const readJson = async (response: Response) => JSON.parse(await response.text());

describe('lista de veículos vinda do backend', () => {
  it('primeira carga busca, segunda manda If-None-Match e reaproveita a cópia no 304', async () => {
    const list = [vehicle('1', 'ABC1D23')];
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(ok(list, 'W/"a"'))
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    const client = createVehiclesListClient(fetchImpl, readJson);
    const first = await client.load();
    expect(first).toEqual(list);
    expect(await client.load()).toBe(first);
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/vehicles/list');
    expect(fetchImpl.mock.calls[0][1].headers['If-None-Match']).toBeUndefined();
    expect(fetchImpl.mock.calls[1][1].headers['If-None-Match']).toBe('W/"a"');
  });

  it('se o servidor mandou lista nova, a cópia é trocada e o ETag novo é usado', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(ok([vehicle('1', 'AAA1A11')], 'W/"a"'))
      .mockResolvedValueOnce(ok([vehicle('1', 'AAA1A11'), vehicle('2', 'BBB2B22')], 'W/"b"'))
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    const client = createVehiclesListClient(fetchImpl, readJson);
    await client.load();
    expect(await client.load()).toHaveLength(2);
    expect(await client.load()).toHaveLength(2);
    expect(fetchImpl.mock.calls[2][1].headers['If-None-Match']).toBe('W/"b"');
  });

  it('chamadas simultâneas das telas viram uma única requisição', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(ok([vehicle('1', 'ABC1D23')], 'W/"a"'));
    const client = createVehiclesListClient(fetchImpl, readJson);
    const [a, b, c] = await Promise.all([client.load(), client.load(), client.load()]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(a).toBe(b); expect(b).toBe(c);
  });

  it('depois de uma escrita própria a próxima leitura pede ?fresh=1, sem If-None-Match', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(ok([vehicle('1', 'AAA1A11')], 'W/"a"'))
      .mockResolvedValueOnce(ok([vehicle('1', 'AAA1A11'), vehicle('2', 'BBB2B22')], 'W/"b"'))
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    const client = createVehiclesListClient(fetchImpl, readJson);
    await client.load();
    client.markStale();
    expect(await client.load()).toHaveLength(2);
    expect(fetchImpl.mock.calls[1][0]).toBe('/api/vehicles/list?fresh=1');
    expect(fetchImpl.mock.calls[1][1].headers['If-None-Match']).toBeUndefined();
    await client.load();
    expect(fetchImpl.mock.calls[2][0]).toBe('/api/vehicles/list');
    expect(fetchImpl.mock.calls[2][1].headers['If-None-Match']).toBe('W/"b"');
  });

  it('erro do servidor vira exceção com a mensagem dele', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: false, error: 'Acesso não liberado para este tenant.' }), { status: 403 }));
    const client = createVehiclesListClient(fetchImpl, readJson);
    await expect(client.load()).rejects.toThrow('Acesso não liberado para este tenant.');
  });

  it('depois de um erro a próxima chamada tenta de novo', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response('{}', { status: 502 }))
      .mockResolvedValueOnce(ok([vehicle('1', 'ABC1D23')], 'W/"a"'));
    const client = createVehiclesListClient(fetchImpl, readJson);
    await expect(client.load()).rejects.toThrow();
    expect(await client.load()).toHaveLength(1);
  });
});
