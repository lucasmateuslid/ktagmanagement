// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ treatments: vi.fn(), settings: vi.fn(), theftSummary: vi.fn() }));
vi.mock('../../../services/guardianApi', () => ({ guardianApi: { treatments: mocks.treatments, settings: mocks.settings } }));
vi.mock('../../../services/securityApi', () => ({ securityApi: { theftSummary: mocks.theftSummary } }));

import { useOverviewExtras } from './useOverviewExtras';

const data = { vehicles: [], tags: [], clients: [], companies: [] };
const summary = { total: 0, open: 0, months: [] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.treatments.mockResolvedValue([]);
  mocks.settings.mockResolvedValue({ thresholdsDays: [1, 3, 7] });
  mocks.theftSummary.mockResolvedValue(summary);
});
afterEach(() => cleanup());

describe('useOverviewExtras', () => {
  it('módulo desligado não consulta nada nem marca falha', () => {
    const { result } = renderHook(() => useOverviewExtras(data, { guardian: false, security: false }, 0));
    expect(mocks.treatments).not.toHaveBeenCalled();
    expect(mocks.theftSummary).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ guardianReady: false, guardianError: false, theftsReady: false, theftsError: false });
  });

  it('falha nas fichas do Guardião fica registrada, e recarregar tenta de novo e limpa o erro', async () => {
    mocks.treatments.mockRejectedValueOnce(new Error('503'));
    const { result } = renderHook(() => useOverviewExtras(data, { guardian: true, security: false }, 0));
    await waitFor(() => expect(result.current.guardianReady).toBe(true));
    expect(result.current.guardianError).toBe(true);

    await act(async () => { await result.current.reload(); });
    expect(mocks.treatments).toHaveBeenCalledTimes(2);
    expect(result.current.guardianError).toBe(false);
  });

  it('falha nos roubos e furtos fica registrada em vez de sumir em silêncio', async () => {
    mocks.theftSummary.mockRejectedValueOnce(new Error('500'));
    const { result } = renderHook(() => useOverviewExtras(data, { guardian: false, security: true }, 0));
    await waitFor(() => expect(result.current.theftsReady).toBe(true));
    expect(result.current.theftsError).toBe(true);
    expect(result.current.thefts).toBeNull();
  });

  it('falha só nos limites do Guardião não derruba a leitura: vale o padrão', async () => {
    mocks.settings.mockRejectedValue(new Error('404'));
    const { result } = renderHook(() => useOverviewExtras(data, { guardian: true, security: false }, 0));
    await waitFor(() => expect(result.current.guardianReady).toBe(true));
    expect(result.current.guardianError).toBe(false);
  });
});
