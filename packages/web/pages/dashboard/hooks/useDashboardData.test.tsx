// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Handlers = { onUpdate: (schedules: unknown[]) => void; onError?: (error: Error) => void; unsubscribe: ReturnType<typeof vi.fn> };
const mocks = vi.hoisted(() => ({
  subscriptions: [] as Handlers[],
  getTechnicians: vi.fn(),
  getTags: vi.fn(),
  getVehicles: vi.fn(),
  getCompanies: vi.fn(),
  getCategories: vi.fn(),
  getSettings: vi.fn(),
  getClients: vi.fn(),
}));

vi.mock('../../../services/storage', () => ({
  storage: {
    getTechnicians: mocks.getTechnicians,
    getTags: mocks.getTags,
    getVehicles: mocks.getVehicles,
    getCompanies: mocks.getCompanies,
    getCategories: mocks.getCategories,
    getSettings: mocks.getSettings,
    getClients: mocks.getClients,
    subscribeToSchedules: (_role: string, _id: string, onUpdate: Handlers['onUpdate'], onError?: Handlers['onError']) => {
      const unsubscribe = vi.fn();
      mocks.subscriptions.push({ onUpdate, onError, unsubscribe });
      return unsubscribe;
    },
  },
  SETTINGS_SAVED_EVENT: 'ktag:settings-saved',
}));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: USER }) }));

const USER = { id: 'u1', role: 'admin', email: 'a@b.c' };

import { useDashboardData } from './useDashboardData';

const active = () => mocks.subscriptions.filter(item => item.unsubscribe.mock.calls.length === 0).length;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.subscriptions.length = 0;
  mocks.getTechnicians.mockResolvedValue([]);
  for (const name of ['getTags', 'getVehicles', 'getCompanies', 'getCategories', 'getClients'] as const) mocks[name].mockResolvedValue([]);
  mocks.getSettings.mockResolvedValue({});
});
afterEach(() => cleanup());

describe('useDashboardData', () => {
  it('a agenda só conta como carregada na primeira resposta, e um erro da assinatura aparece como estado', async () => {
    const { result } = renderHook(() => useDashboardData());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.schedulesLoaded).toBe(false);
    expect(result.current.schedulesError).toBe(false);

    act(() => mocks.subscriptions[0].onUpdate([{ id: 's1' }]));
    expect(result.current.schedulesLoaded).toBe(true);

    act(() => mocks.subscriptions[0].onError?.(new Error('conexão perdida')));
    expect(result.current.schedulesError).toBe(true);
  });

  it('assinatura negada por permissão não é erro: o papel só não vê a agenda', async () => {
    const { result } = renderHook(() => useDashboardData());
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => mocks.subscriptions[0].onError?.(Object.assign(new Error('sem permissão'), { code: 'permission-denied' })));
    expect(result.current.schedulesDenied).toBe(true);
    expect(result.current.schedulesError).toBe(false);
  });

  it('reload refaz a assinatura que falhou sem deixar duas ativas', async () => {
    const { result } = renderHook(() => useDashboardData());
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => mocks.subscriptions[0].onError?.(new Error('falha')));
    expect(result.current.schedulesError).toBe(true);

    await act(async () => { await result.current.reload(); });

    expect(mocks.subscriptions).toHaveLength(2);
    expect(mocks.subscriptions[0].unsubscribe).toHaveBeenCalledTimes(1);
    expect(active()).toBe(1);
    expect(result.current.schedulesError).toBe(false);
    expect(mocks.getTags).toHaveBeenCalledTimes(2);
    expect(mocks.getVehicles).toHaveBeenCalledTimes(2);
  });

  it('recarregar duas vezes seguidas mantém uma só assinatura', async () => {
    const { result } = renderHook(() => useDashboardData());
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { await Promise.all([result.current.reload(), result.current.reload()]); });
    expect(active()).toBe(1);
  });

  it('desmontar antes de os técnicos chegarem não deixa assinatura para trás', async () => {
    let release: (value: unknown[]) => void = () => {};
    mocks.getTechnicians.mockReturnValue(new Promise(resolve => { release = resolve; }));
    const { unmount } = renderHook(() => useDashboardData());
    unmount();
    await act(async () => { release([]); });
    expect(active()).toBe(0);
  });

  it('uma lista que lança só marca aquela lista, sem apagar as outras', async () => {
    mocks.getVehicles.mockResolvedValue([{ id: 'v1' }]);
    mocks.getClients.mockRejectedValue(new Error('decifrar'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useDashboardData());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.listErrors).toEqual(['clients']);
    expect(result.current.vehicles).toHaveLength(1);
  });
});
