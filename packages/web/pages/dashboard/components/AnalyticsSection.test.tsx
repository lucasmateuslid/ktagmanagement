// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Tag, Vehicle } from '../../../types';
import type { SourceStatuses } from '../utils/overviewReadiness';

vi.mock('../../../services/storage', () => ({ storage: {}, SETTINGS_SAVED_EVENT: 'ktag:settings-saved' }));

import { AnalyticsSection } from './AnalyticsSection';

beforeAll(() => {
  // O Recharts mede o contêiner com ResizeObserver, que o jsdom não tem.
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  // No jsdom o contêiner mede 0 x 0 e o Recharts reclama a cada gráfico: ruído sem relação com o teste.
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => cleanup());

const statuses = (override: Partial<SourceStatuses> = {}): SourceStatuses => ({
  tags: 'ok', vehicles: 'ok', companies: 'ok', categories: 'ok', technicians: 'ok', clients: 'ok',
  schedules: 'ok', guardian: 'off', thefts: 'off', ...override,
});

const data = (override: Partial<SourceStatuses> = {}) => ({
  tags: [{ id: 't1' }, { id: 't2' }, { id: 't3' }] as Tag[],
  vehicles: [{ id: 'v1', tagId: 't1' }] as Vehicle[],
  companies: [], categories: [], schedules: [], technicians: [], settings: null,
  now: new Date(2026, 11, 22, 12).getTime(), canGuardian: false, statuses: statuses(override),
});

const renderSection = (override: Partial<SourceStatuses> = {}) => render(<MemoryRouter><AnalyticsSection data={data(override)} /></MemoryRouter>);

describe('AnalyticsSection', () => {
  it('começa recolhida: botão com aria-expanded=false e nenhum gráfico montado', () => {
    renderSection();
    const button = screen.getByRole('button', { name: /Análises/ });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    const panel = document.getElementById(button.getAttribute('aria-controls') as string);
    expect(panel).not.toBeNull();
    expect(panel?.hasAttribute('hidden')).toBe(true);
    expect(screen.queryByText('Ativações (últimos 7 dias)')).toBeNull();
    expect(screen.queryByText('Serviços e métricas')).toBeNull();
    expect(document.querySelector('.recharts-responsive-container')).toBeNull();
  });

  it('ao abrir, monta os gráficos; ao recolher, desmonta de novo', () => {
    renderSection();
    const button = screen.getByRole('button', { name: /Análises/ });

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById(button.getAttribute('aria-controls') as string)?.hasAttribute('hidden')).toBe(false);
    expect(screen.getByText('Ativações (últimos 7 dias)')).toBeTruthy();
    expect(screen.getByText('Demanda (últimos 10 dias)')).toBeTruthy();
    expect(document.querySelector('.recharts-responsive-container')).not.toBeNull();

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Ativações (últimos 7 dias)')).toBeNull();
  });

  it('o botão tem pelo menos 40 px de altura', () => {
    renderSection();
    expect(screen.getByRole('button', { name: /Análises/ }).className).toMatch(/min-h-(1[0-9]|[2-9][0-9])/);
  });

  it('com fonte falha, o número grande vira "—" e o gráfico diz que não carregou', () => {
    renderSection({ tags: 'failed' });
    fireEvent.click(screen.getByRole('button', { name: /Análises/ }));
    const total = screen.getByRole('region', { name: 'Total de equipamentos' });
    expect(total.textContent).toContain('—');
    expect(total.textContent).not.toMatch(/\b3\b/);
    expect(screen.getAllByText('Não foi possível carregar estes dados.').length).toBeGreaterThan(0);
  });

  it('ativas x inativas tem legenda em texto, sem emoji', () => {
    renderSection();
    fireEvent.click(screen.getByRole('button', { name: /Análises/ }));
    const card = screen.getByRole('region', { name: 'Ativas x inativas' });
    expect(card.textContent).toContain('Ativas:');
    expect(card.textContent).toContain('Inativas:');
    expect(card.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
