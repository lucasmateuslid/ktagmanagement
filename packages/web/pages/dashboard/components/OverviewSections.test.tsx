// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AttentionItem } from '../utils/overviewCalculations';

vi.mock('../../../services/storage', () => ({ storage: {}, SETTINGS_SAVED_EVENT: 'ktag:settings-saved' }));

import { AttentionPanel, MonthIndicatorsCard, OverviewKpis } from './OverviewSections';

afterEach(() => cleanup());

const item = (key: string, count: number): AttentionItem => ({ key, label: `Item ${key}`, hint: 'dica', count, tone: 'warning', to: '/schedules' });
const inRouter = (node: React.ReactNode) => render(<MemoryRouter>{node}</MemoryRouter>);
const EM_DIA = /em dia/i;

describe('AttentionPanel', () => {
  it('tudo lido e sem pendência: diz que a operação está em dia', () => {
    inRouter(<AttentionPanel items={[]} readiness="ready" />);
    expect(screen.getByText('Nada pendente agora. A operação está em dia.')).toBeTruthy();
  });

  it('com falha e sem itens: avisa que não deu para verificar e nunca diz "em dia"', () => {
    inRouter(<AttentionPanel items={[]} readiness="failed" />);
    expect(screen.getByText('Não foi possível verificar tudo')).toBeTruthy();
    expect(screen.queryByText(EM_DIA)).toBeNull();
    expect(screen.queryByText(/Nada pendente agora/)).toBeNull();
  });

  it('com falha e itens calculados: mantém os itens e acrescenta o aviso', () => {
    inRouter(<AttentionPanel items={[item('today', 4)]} readiness="failed" />);
    expect(screen.getByText('Item today')).toBeTruthy();
    expect(screen.getByText('4')).toBeTruthy();
    expect(screen.getByText('Não foi possível verificar tudo')).toBeTruthy();
    expect(screen.queryByText(EM_DIA)).toBeNull();
  });

  it('carregando: não afirma nada, só indica que está verificando', () => {
    inRouter(<AttentionPanel items={[]} readiness="loading" />);
    expect(screen.getByRole('status', { name: 'Verificando a operação' })).toBeTruthy();
    expect(screen.queryByText(EM_DIA)).toBeNull();
    expect(screen.queryByText('Não foi possível verificar tudo')).toBeNull();
  });
});

describe('OverviewKpis', () => {
  const input = (readiness: Partial<Record<'vehicles' | 'clients' | 'servicesOpen' | 'servicesCompleted', 'loading' | 'ready' | 'failed'>>) => ({
    vehicles: 0, clients: 0, servicesOpen: 0, servicesCompleted: 0,
    readiness: { vehicles: 'ready', clients: 'ready', servicesOpen: 'ready', servicesCompleted: 'ready', ...readiness } as const,
  });

  it('KPI com fonte falha mostra "—" e diz que não carregou, e continua levando ao módulo', () => {
    inRouter(<OverviewKpis input={input({ vehicles: 'failed' })} />);
    const link = screen.getByRole('link', { name: /Total de veículos/ });
    expect(link.getAttribute('href')).toBe('/vehicles');
    expect(link.textContent).toContain('—');
    expect(link.textContent).toContain('Não foi possível carregar');
    expect(link.textContent).not.toMatch(/\d/);
  });

  it('KPI confiável com zero mostra 0; carregando não mostra número', () => {
    inRouter(<OverviewKpis input={input({ clients: 'loading' })} />);
    expect(screen.getByRole('link', { name: /Total de veículos/ }).textContent).toContain('0');
    expect(screen.getByRole('link', { name: /Total de clientes/ }).textContent).not.toMatch(/\d/);
  });
});

describe('MonthIndicatorsCard', () => {
  const zero = { requested: 0, scheduled: 0, completed: 0, frustrated: 0, cancelled: 0 };
  it('com a agenda falha não mostra zeros como se fossem dados', () => {
    inRouter(<MonthIndicatorsCard current={zero} previous={zero} readiness="failed" />);
    expect(screen.getAllByText('—')).toHaveLength(5);
    expect(screen.getAllByText('Não foi possível carregar')).toHaveLength(5);
  });
});
