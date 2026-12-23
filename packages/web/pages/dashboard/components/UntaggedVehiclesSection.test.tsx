// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Vehicle } from '../../../types';

const { updateVehicleFields, saveVehicle } = vi.hoisted(() => ({ updateVehicleFields: vi.fn(), saveVehicle: vi.fn() }));
vi.mock('../../../services/storage', () => ({ storage: { updateVehicleFields, saveVehicle }, SETTINGS_SAVED_EVENT: 'ktag:settings-saved' }));

import { UntaggedVehiclesSection } from './UntaggedVehiclesSection';

const NOW = new Date(2026, 11, 22, 12).getTime();
const vehicle = (id: string, extra: Partial<Vehicle> = {}) => ({
  id, plate: `ABC${id}`, model: 'Fiorino', createdAt: NOW - 86_400_000, createdByName: 'Maria', ...extra,
}) as Vehicle;

const renderSection = (vehicles: Vehicle[], props: Partial<React.ComponentProps<typeof UntaggedVehiclesSection>> = {}) => render(
  <MemoryRouter><UntaggedVehiclesSection vehicles={vehicles} now={NOW} canAlert readiness="ready" {...props} /></MemoryRouter>,
);

beforeEach(() => { updateVehicleFields.mockReset(); saveVehicle.mockReset(); });
afterEach(() => cleanup());

describe('Alertar responsável', () => {
  it('grava só o campo alterado, sem reescrever o veículo, e só então confirma', async () => {
    let finish: () => void = () => {};
    updateVehicleFields.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
    renderSection([vehicle('1')]);

    fireEvent.click(screen.getByRole('button', { name: /Alertar responsável/i }));

    expect(updateVehicleFields).toHaveBeenCalledTimes(1);
    expect(updateVehicleFields).toHaveBeenCalledWith('1', { requiresTagReview: true });
    expect(saveVehicle).not.toHaveBeenCalled();
    // Ainda gravando: nada de sucesso, botão ocupado.
    expect(screen.queryByText(/foi alertado|alertado com sucesso/i)).toBeNull();
    expect(screen.getByRole('button', { name: /Alertar responsável/i }).getAttribute('aria-busy')).toBe('true');

    finish();
    await waitFor(() => expect(screen.getByText(/Responsável por ABC1 alertado/)).toBeTruthy());
    expect(screen.getByText('Alertado')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Alertar responsável/i })).toBeNull();
  });

  it('se a gravação falha, diz que falhou e mantém o botão para tentar de novo', async () => {
    updateVehicleFields.mockRejectedValue(new Error('rede'));
    renderSection([vehicle('1')]);

    fireEvent.click(screen.getByRole('button', { name: /Alertar responsável/i }));

    await waitFor(() => expect(screen.getByText(/Não foi possível alertar o responsável por ABC1/)).toBeTruthy());
    expect(screen.queryByText(/Responsável por ABC1 alertado/)).toBeNull();
    expect(screen.getByRole('button', { name: /Alertar responsável/i })).toBeTruthy();
  });

  it('só quem pode alertar vê o botão; já alertado e "resolvendo" mostram o estado', () => {
    renderSection([
      vehicle('1', { requiresTagReview: true }),
      vehicle('2', { tagReviewUrgentUntil: NOW + 10 * 60_000 }),
      vehicle('3'),
    ], { canAlert: false });
    expect(screen.queryByRole('button', { name: /Alertar responsável/i })).toBeNull();
    expect(screen.getByText('Alertado')).toBeTruthy();
    expect(screen.getByText('Resolvendo')).toBeTruthy();
    expect(screen.getByText(/10 min/)).toBeTruthy();
  });
});

describe('lista de veículos sem tag', () => {
  it('mostra os primeiros, com contagem, e leva para a lista de veículos', () => {
    renderSection(Array.from({ length: 8 }, (_, index) => vehicle(String(index + 1))));
    expect(screen.getByText('ABC5')).toBeTruthy();
    expect(screen.queryByText('ABC6')).toBeNull();
    expect(screen.getByText(/Mostrando 5 de 8/)).toBeTruthy();
    const link = screen.getByRole('link', { name: /Abrir veículos/i });
    expect(link.getAttribute('href')).toBe('/vehicles');
    fireEvent.click(screen.getByRole('button', { name: /Mostrar todos/i }));
    expect(screen.getByText('ABC8')).toBeTruthy();
  });

  it('sem nenhum veículo sem tag não desenha a seção; com falha de leitura não afirma que está tudo certo', () => {
    const { container, rerender } = renderSection([]);
    expect(container.firstChild).toBeNull();
    rerender(<MemoryRouter><UntaggedVehiclesSection vehicles={[]} now={NOW} canAlert readiness="failed" /></MemoryRouter>);
    expect(screen.getByText(/Não foi possível verificar os veículos sem tag/)).toBeTruthy();
  });

  it('data de cadastro inválida não vira "Invalid Date"', () => {
    renderSection([vehicle('1', { createdAt: Number.NaN })]);
    expect(screen.queryByText(/Invalid Date/)).toBeNull();
    expect(screen.getByText('Não informado')).toBeTruthy();
  });
});
