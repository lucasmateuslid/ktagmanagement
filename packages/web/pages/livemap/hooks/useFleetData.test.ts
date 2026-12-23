// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../../../types';

const getTags = vi.fn();
const getCategories = vi.fn();
const getClients = vi.fn();
const subscribeVehicles = vi.fn();
const unsubscribe = vi.fn();
const authenticatedFetch = vi.fn();

vi.mock('../../../services/storage', () => ({
  storage: {
    getTags: () => getTags(),
    getCategories: () => getCategories(),
    getClients: () => getClients(),
    subscribeVehicles: (cb: (vehicles: unknown[]) => void, onError: () => void) => subscribeVehicles(cb, onError),
  },
}));
vi.mock('../../../services/authenticatedFetch', () => ({
  authenticatedFetch: (url: string) => authenticatedFetch(url),
}));

import { useFleetData } from './useFleetData';

const staff = { id: 'u1', role: 'admin', cpf: '' } as unknown as User;
const client = { id: 'u2', role: 'client', cpf: '' } as unknown as User;

beforeEach(() => {
  getTags.mockResolvedValue([]);
  getCategories.mockResolvedValue([]);
  getClients.mockResolvedValue([]);
  subscribeVehicles.mockReturnValue(unsubscribe);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('useFleetData', () => {
  it('falha na leitura da equipe define loadError, encerra o carregamento e não inscreve veículos', async () => {
    getTags.mockRejectedValueOnce(new Error('rede'));
    const { result } = renderHook(() => useFleetData(staff));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.loadError).toMatch(/Não foi possível carregar a frota/);
    expect(subscribeVehicles).not.toHaveBeenCalled();
  });

  it('falha no perfil cliente define loadError em vez de deixar a promessa sem tratamento', async () => {
    authenticatedFetch.mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Servidor fora' }) });
    const { result } = renderHook(() => useFleetData(client));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.loadError).toMatch(/Não foi possível carregar a frota/);
    expect(result.current.vehicles).toEqual([]);
  });

  it('recarregar após falha limpa o erro, carrega os dados e cria uma única inscrição', async () => {
    getTags.mockRejectedValueOnce(new Error('rede'));
    const { result } = renderHook(() => useFleetData(staff));
    await waitFor(() => expect(result.current.loadError).not.toBeNull());

    await act(async () => { result.current.reload(); });
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.loadError).toBeNull();
    expect(getTags).toHaveBeenCalledTimes(2);
    expect(subscribeVehicles).toHaveBeenCalledTimes(1);
    expect(unsubscribe).not.toHaveBeenCalled();
  });

  it('escuta encerrada por erro mostra a falha e recarregar cria uma nova escuta', async () => {
    const { result } = renderHook(() => useFleetData(staff));
    await waitFor(() => expect(subscribeVehicles).toHaveBeenCalledTimes(1));

    act(() => { subscribeVehicles.mock.calls[0][1](); });
    expect(result.current.loadError).toMatch(/Não foi possível carregar a frota/);

    await act(async () => { result.current.reload(); });
    await waitFor(() => expect(subscribeVehicles).toHaveBeenCalledTimes(2));
    expect(result.current.loadError).toBeNull();
  });

  it('recarregar com sucesso não cria outra inscrição nem derruba a atual; desmontar a encerra', async () => {
    const { result, unmount } = renderHook(() => useFleetData(staff));
    await waitFor(() => expect(subscribeVehicles).toHaveBeenCalledTimes(1));

    await act(async () => { result.current.reload(); });
    await act(async () => { result.current.reload(); });
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(getTags).toHaveBeenCalledTimes(3);
    expect(subscribeVehicles).toHaveBeenCalledTimes(1);
    expect(unsubscribe).not.toHaveBeenCalled();

    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
