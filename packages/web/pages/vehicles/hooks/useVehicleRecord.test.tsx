// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reportRead, resetReadHealth } from '../../../lib/readHealth';

const store = vi.hoisted(() => ({
  getVehicleById: vi.fn(),
  getClientById: vi.fn(),
  getTagById: vi.fn(),
  getSchedulesForVehicle: vi.fn(),
  getCategories: vi.fn(),
  getCompanies: vi.fn(),
}));
const fetchMock = vi.hoisted(() => vi.fn());
vi.mock('../../../services/storage', () => ({ storage: store }));
vi.mock('../../../services/authenticatedFetch', () => ({ authenticatedFetch: fetchMock }));

import { useVehicleRecord } from './useVehicleRecord';

const vehicle = (patch: Record<string, unknown> = {}) => ({ id: 'v1', plate: 'ABC1D23', model: 'Onix', clientId: 'c1', tagId: 't1', createdAt: 1, ...patch });
const json = (status: number, body: unknown) => ({ status, ok: status < 400, json: async () => body }) as Response;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  resetReadHealth();
  Object.values(store).forEach(mock => mock.mockReset());
  fetchMock.mockReset();
  store.getVehicleById.mockResolvedValue(vehicle());
  store.getClientById.mockResolvedValue({ id: 'c1', name: 'Maria' });
  store.getTagById.mockResolvedValue({ id: 't1', accessoryId: 'AC-1' });
  store.getSchedulesForVehicle.mockResolvedValue([]);
  store.getCategories.mockResolvedValue([]);
  store.getCompanies.mockResolvedValue([]);
});
afterEach(() => cleanup());

describe('useVehicleRecord', () => {
  it('carrega o veículo e depois cada parte', async () => {
    const { result } = renderHook(() => useVehicleRecord('v1'));
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.client.state).toBe('ready'));
    expect(result.current.status).toBe('ready');
    expect(result.current.vehicle?.plate).toBe('ABC1D23');
    expect(result.current.client).toEqual({ state: 'ready', data: { id: 'c1', name: 'Maria' } });
    expect(result.current.tag.state).toBe('ready');
    expect(result.current.schedules).toEqual({ state: 'ready', data: [] });
    expect(store.getSchedulesForVehicle).toHaveBeenCalledWith({ id: 'v1', plate: 'ABC1D23' });
  });

  it('erro de leitura do veículo é error, nunca not_found, e "tentar novamente" lê de novo', async () => {
    store.getVehicleById.mockRejectedValueOnce(new Error('Sem conexão'));
    const { result } = renderHook(() => useVehicleRecord('v1'));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.vehicle).toBeNull();
    expect(result.current.error).toEqual({ denied: false });

    act(() => result.current.reload());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(store.getVehicleById).toHaveBeenCalledTimes(2);
  });

  it('sem permissão para ler o veículo é error com denied', async () => {
    store.getVehicleById.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'permission-denied' }));
    const { result } = renderHook(() => useVehicleRecord('v1'));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toEqual({ denied: true });
  });

  it('veículo inexistente confirmado pelo servidor (null) é not_found e não lê mais nada', async () => {
    store.getVehicleById.mockResolvedValue(null);
    const { result } = renderHook(() => useVehicleRecord('v1'));
    await waitFor(() => expect(result.current.status).toBe('not_found'));
    expect(store.getClientById).not.toHaveBeenCalled();
    expect(store.getSchedulesForVehicle).not.toHaveBeenCalled();
  });

  it('falha do cliente mantém a página e afeta só o cartão do cliente', async () => {
    store.getClientById.mockRejectedValue(new Error('timeout'));
    const { result } = renderHook(() => useVehicleRecord('v1'));
    await waitFor(() => expect(result.current.client.state).toBe('error'));
    await waitFor(() => expect(result.current.tag.state).toBe('ready'));
    expect(result.current.status).toBe('ready');
    expect(result.current.vehicle?.id).toBe('v1');

    store.getClientById.mockResolvedValue({ id: 'c1', name: 'Maria' });
    act(() => result.current.retry('client'));
    await waitFor(() => expect(result.current.client.state).toBe('ready'));
  });

  it('agendamentos negados pelo perfil ou pelo módulo viram denied, não error', async () => {
    store.getSchedulesForVehicle.mockRejectedValue(Object.assign(new Error('x'), { code: 'permission-denied' }));
    const { result } = renderHook(() => useVehicleRecord('v1'));
    await waitFor(() => expect(result.current.schedules.state).toBe('denied'));
    expect(result.current.status).toBe('ready');
  });

  it('sem cliente e sem tag vinculados não consulta e devolve null', async () => {
    store.getVehicleById.mockResolvedValue(vehicle({ clientId: undefined, tagId: undefined }));
    const { result } = renderHook(() => useVehicleRecord('v1'));
    await waitFor(() => expect(result.current.client.state).toBe('ready'));
    expect(result.current.client).toEqual({ state: 'ready', data: null });
    expect(result.current.tag).toEqual({ state: 'ready', data: null });
    expect(store.getClientById).not.toHaveBeenCalled();
    expect(store.getTagById).not.toHaveBeenCalled();
  });

  it('categorias ou empresas que não carregaram viram error, para a tela não dizer "não informado"', async () => {
    store.getCategories.mockImplementation(async () => { reportRead('categories', 'failed'); return []; });
    const { result } = renderHook(() => useVehicleRecord('v1'));
    await waitFor(() => expect(result.current.categories.state).toBe('error'));
    await waitFor(() => expect(result.current.companies.state).toBe('ready'));
  });

  describe('bloqueio', () => {
    it('sem rastreador: não chama a API', async () => {
      const { result } = renderHook(() => useVehicleRecord('v1'));
      await waitFor(() => expect(result.current.blocking.state).toBe('skipped'));
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('com rastreador: só GET no endpoint de consulta', async () => {
      store.getVehicleById.mockResolvedValue(vehicle({ trackerId: 'tr1', tagId: undefined }));
      fetchMock.mockResolvedValue(json(200, { ok: true, data: { online: true, lastCommand: { action: 'block', status: 'sent', sentAt: 1 }, scheduled: null } }));
      const { result } = renderHook(() => useVehicleRecord('v1'));
      await waitFor(() => expect(result.current.blocking.state).toBe('ready'));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith('/api/blocking/vehicles/v1');
      expect(result.current.blocking).toMatchObject({ data: { kind: 'ok', lastCommand: { action: 'block' } } });
    });

    it('403 devolve o motivo do servidor', async () => {
      store.getVehicleById.mockResolvedValue(vehicle({ trackerId: 'tr1' }));
      fetchMock.mockResolvedValue(json(403, { error: 'Empresa sem bloqueio.' }));
      const { result } = renderHook(() => useVehicleRecord('v1'));
      await waitFor(() => expect(result.current.blocking.state).toBe('ready'));
      expect(result.current.blocking).toEqual({ state: 'ready', data: { kind: 'reason', reason: 'Empresa sem bloqueio.' } });
    });

    it('falha de rede vira "indisponível" sem derrubar a página', async () => {
      store.getVehicleById.mockResolvedValue(vehicle({ trackerId: 'tr1' }));
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
      const { result } = renderHook(() => useVehicleRecord('v1'));
      await waitFor(() => expect(result.current.blocking.state).toBe('ready'));
      expect(result.current.blocking).toEqual({ state: 'ready', data: { kind: 'unavailable' } });
      expect(result.current.status).toBe('ready');
    });
  });

  describe('posições por fonte', () => {
    const positionsBody = { ok: true, data: {
      tag: { equipmentId: 't1', position: { lat: -8.05, lon: -34.9, timestamp: 1_800_000_000_000 } },
      tracker: { equipmentId: 'tr1', position: { lat: -8.05, lon: -34.9, timestamp: 1_800_000_001_000 } },
      current: 'tracker', divergence: { state: 'aligned', distanceM: 0, skewMs: 1000, toleranceM: 100 },
    } };
    const route = (positions: () => Response | Promise<Response>) => fetchMock.mockImplementation(async (url: string) => (
      url.includes('/positions') ? positions() : json(200, { ok: true, data: { online: true, lastCommand: null, scheduled: null } })));

    it('só com tag E rastreador: lê o endpoint somente leitura (GET) e entrega as duas fontes', async () => {
      store.getVehicleById.mockResolvedValue(vehicle({ trackerId: 'tr1' }));
      route(() => json(200, positionsBody));
      const { result } = renderHook(() => useVehicleRecord('v1'));
      await waitFor(() => expect(result.current.positions.state).toBe('ready'));
      expect(fetchMock).toHaveBeenCalledWith('/api/vehicles/v1/positions');
      expect(fetchMock.mock.calls.every(call => call.length === 1)).toBe(true);
      expect(result.current.positions).toMatchObject({ state: 'ready', data: { current: 'tracker', divergence: { state: 'aligned' } } });
    });

    it.each([['só tag', { trackerId: undefined }], ['só rastreador', { tagId: undefined, trackerId: 'tr1' }]])('%s: parte ignorada e nenhuma chamada a /positions', async (_name, patch) => {
      store.getVehicleById.mockResolvedValue(vehicle(patch));
      route(() => json(200, positionsBody));
      const { result } = renderHook(() => useVehicleRecord('v1'));
      await waitFor(() => expect(result.current.positions.state).toBe('skipped'));
      expect(fetchMock.mock.calls.some(call => String(call[0]).includes('/positions'))).toBe(false);
    });

    it('falha ou formato inesperado é error só dessa parte, e "tentar de novo" lê outra vez', async () => {
      store.getVehicleById.mockResolvedValue(vehicle({ trackerId: 'tr1' }));
      let calls = 0;
      route(() => (++calls === 1 ? json(500, { error: 'x' }) : json(200, positionsBody)));
      const { result } = renderHook(() => useVehicleRecord('v1'));
      await waitFor(() => expect(result.current.positions.state).toBe('error'));
      expect(result.current.status).toBe('ready');
      expect(result.current.client.state).toBe('ready');
      act(() => result.current.retry('positions'));
      await waitFor(() => expect(result.current.positions.state).toBe('ready'));
    });
  });

  describe('troca de rota e desmontagem', () => {
    it('resposta atrasada do veículo anterior não aparece', async () => {
      const first = deferred<unknown>();
      const second = deferred<unknown>();
      store.getVehicleById.mockImplementation((id: string) => (id === 'a' ? first.promise : second.promise));
      const { result, rerender } = renderHook(({ id }) => useVehicleRecord(id), { initialProps: { id: 'a' } });

      rerender({ id: 'b' });
      // Na troca, nunca mostra o veículo anterior.
      expect(result.current.vehicle).toBeNull();
      expect(result.current.status).toBe('loading');

      await act(async () => { first.resolve(vehicle({ id: 'a', plate: 'AAA1A11', clientId: undefined, tagId: undefined })); await first.promise; });
      expect(result.current.vehicle).toBeNull();
      expect(result.current.status).toBe('loading');
      expect(store.getSchedulesForVehicle).not.toHaveBeenCalled();

      await act(async () => { second.resolve(vehicle({ id: 'b', plate: 'BBB2B22', clientId: undefined, tagId: undefined })); await second.promise; });
      expect(result.current.vehicle?.plate).toBe('BBB2B22');
    });

    it('cliente atrasado do veículo anterior não cai no novo', async () => {
      const lateClient = deferred<unknown>();
      store.getVehicleById.mockImplementation(async (id: string) => vehicle({ id, plate: id === 'a' ? 'AAA1A11' : 'BBB2B22', clientId: id === 'a' ? 'ca' : 'cb' }));
      store.getClientById.mockImplementation((id: string) => (id === 'ca' ? lateClient.promise : Promise.resolve({ id: 'cb', name: 'Cliente B' })));
      const { result, rerender } = renderHook(({ id }) => useVehicleRecord(id), { initialProps: { id: 'a' } });
      await waitFor(() => expect(result.current.vehicle?.id).toBe('a'));

      rerender({ id: 'b' });
      await waitFor(() => expect(result.current.client).toEqual({ state: 'ready', data: { id: 'cb', name: 'Cliente B' } }));
      await act(async () => { lateClient.resolve({ id: 'ca', name: 'Cliente A' }); await lateClient.promise; });
      expect(result.current.client).toEqual({ state: 'ready', data: { id: 'cb', name: 'Cliente B' } });
      expect(result.current.vehicle?.id).toBe('b');
    });

    it('resposta depois de desmontar é ignorada, sem aviso do React', async () => {
      const pending = deferred<unknown>();
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      store.getVehicleById.mockReturnValue(pending.promise);
      const { unmount } = renderHook(() => useVehicleRecord('v1'));
      unmount();
      await act(async () => { pending.resolve(vehicle()); await pending.promise; });
      expect(store.getClientById).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
      error.mockRestore();
    });
  });
});
