// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reportRead, resetReadHealth } from '../../lib/readHealth';

const mocks = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  extras: {} as Record<string, unknown>,
}));

vi.mock('../../services/storage', () => ({ storage: {}, SETTINGS_SAVED_EVENT: 'ktag:settings-saved' }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'admin' }, customRoles: [] }) }));
vi.mock('../../contexts/LanguageContext', () => ({ useLanguage: () => ({ t: () => 'Visão geral' }) }));
vi.mock('../../contexts/ConnectionContext', () => ({ useConnection: () => ({ lastSync: null }) }));
vi.mock('../../components/UpdateTagsModal', () => ({ UpdateTagsModal: () => null }));
vi.mock('../TechnicianDashboard', () => ({ TechnicianDashboard: () => null }));
vi.mock('../../utils/permissions', () => ({ hasPermission: () => false, PERMISSIONS: { GUARDIAN: 'guardian', SECURITY: 'security' } }));
vi.mock('./hooks/useDashboardData', () => ({ useDashboardData: () => mocks.data }));
vi.mock('./hooks/useOverviewExtras', () => ({ useOverviewExtras: () => mocks.extras }));

import { Dashboard } from '../Dashboard';

const baseData = () => ({
  tags: [], vehicles: [], companies: [], categories: [], settings: null, schedules: [], technicians: [], clients: [],
  loading: false, listErrors: [], schedulesLoaded: true, schedulesError: false, reload: vi.fn().mockResolvedValue(undefined),
});

const renderDashboard = () => render(<MemoryRouter><Dashboard /></MemoryRouter>);

beforeEach(() => {
  resetReadHealth();
  mocks.data = baseData();
  mocks.extras = { rows: [], stats: null, guardianReady: false, guardianError: false, thefts: null, theftsReady: false, theftsError: false, reload: vi.fn().mockResolvedValue(undefined) };
});
afterEach(() => cleanup());

describe('Dashboard', () => {
  it('tudo lido e sem pendência: diz que a operação está em dia e mostra os números', () => {
    renderDashboard();
    expect(screen.getByText('Nada pendente agora. A operação está em dia.')).toBeTruthy();
    expect(screen.queryByText('Não foi possível carregar os dados')).toBeNull();
    expect(screen.getByRole('link', { name: /Total de veículos/ }).textContent).toContain('0');
  });

  it('veículos falharam: alerta de leitura, KPIs "—", atenção sem "em dia" e nenhuma seção de veículos sem tag', () => {
    reportRead('vehicles', 'failed');
    renderDashboard();
    expect(screen.getByText('Não foi possível carregar os dados')).toBeTruthy();
    expect(screen.queryByText(/em dia/i)).toBeNull();
    expect(screen.getByText('Não foi possível verificar tudo')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Total de veículos/ }).textContent).toContain('—');
    // Clientes não dependem de veículos: o número continua confiável.
    expect(screen.getByRole('link', { name: /Total de clientes/ }).textContent).toContain('0');
  });

  it('assinatura da agenda com erro: aviso próprio, "—" nos serviços, atenção incompleta', () => {
    mocks.data = { ...baseData(), schedulesLoaded: false, schedulesError: true };
    renderDashboard();
    expect(screen.getByText('Parte da operação não carregou')).toBeTruthy();
    expect(screen.getByText(/Sem resposta para: agendamentos/)).toBeTruthy();
    expect(within(screen.getByRole('link', { name: /Serviços abertos/ })).getByText('—')).toBeTruthy();
    expect(screen.getByText(/Não foi possível carregar a agenda de hoje/)).toBeTruthy();
    expect(screen.queryByText(/em dia/i)).toBeNull();
  });

  it('lista que lançou ao carregar (fora do registro de leituras) também tem aviso e "Tentar novamente"', () => {
    mocks.data = { ...baseData(), listErrors: ['clients'] };
    renderDashboard();
    expect(screen.getByText('Parte da operação não carregou')).toBeTruthy();
    expect(screen.getByText(/Sem resposta para: clientes/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Tentar novamente/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Total de clientes/ }).textContent).toContain('—');
  });

  it('agenda negada por permissão segue como hoje: sem aviso de falha, números em 0', () => {
    mocks.data = { ...baseData(), schedulesLoaded: false, schedulesDenied: true };
    renderDashboard();
    expect(screen.queryByText('Parte da operação não carregou')).toBeNull();
    expect(screen.getByRole('link', { name: /Serviços abertos/ }).textContent).toContain('0');
  });

  it('carregando: sem zeros nem "em dia", só Skeleton e "verificando"', () => {
    mocks.data = { ...baseData(), loading: true, schedulesLoaded: false };
    renderDashboard();
    expect(screen.queryByText(/em dia/i)).toBeNull();
    expect(screen.getByRole('status', { name: 'Verificando a operação' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Total de veículos/ }).textContent).not.toMatch(/\d/);
  });

  it('"Análises" começa recolhida', () => {
    renderDashboard();
    expect(screen.getByRole('button', { name: /Análises/ }).getAttribute('aria-expanded')).toBe('false');
  });
});
