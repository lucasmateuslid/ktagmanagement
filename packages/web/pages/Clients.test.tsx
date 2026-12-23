// @vitest-environment jsdom

import * as React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reportRead, resetReadHealth } from '../lib/readHealth';

const getClients = vi.fn();
const getVehicles = vi.fn();

vi.mock('../services/storage', () => ({
  storage: {
    getClients: () => getClients(),
    getVehicles: () => getVehicles(),
  },
}));
vi.mock('../services/authenticatedFetch', () => ({ authenticatedFetch: vi.fn() }));
vi.mock('../contexts/NotificationContext', () => ({ useNotification: () => ({ addNotification: vi.fn() }) }));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'admin', cpf: '' }, customRoles: [] }),
}));

import { Clients } from './Clients';

beforeEach(() => {
  resetReadHealth();
  getVehicles.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  resetReadHealth();
  vi.clearAllMocks();
});

describe('Clients', () => {
  it('leitura falha não aparece como "nenhum cliente cadastrado"', async () => {
    getClients.mockImplementation(async () => {
      reportRead('clients', 'failed');
      return [];
    });
    render(<MemoryRouter><Clients /></MemoryRouter>);

    await waitFor(() => expect(screen.getByText('Não foi possível carregar os clientes.')).toBeTruthy());
    expect(screen.getByText('Não foi possível carregar os dados')).toBeTruthy();
    expect(screen.queryByText('Nenhum cliente cadastrado')).toBeNull();
  });
});
