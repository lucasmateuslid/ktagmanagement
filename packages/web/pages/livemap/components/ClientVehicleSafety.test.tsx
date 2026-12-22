// @vitest-environment jsdom

import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientVehicleSafety } from './ClientVehicleSafety';
import { loadVehiclePrefs } from '../utils/clientVehiclePrefs';

const position = { lat: -5.8, lon: -35.2, address: 'Rua das Flores, 100' };
beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

const open = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('âncora, link e alertas', () => {
  it('começa com os três blocos fechados e resumidos', () => {
    render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock hasTracker />);
    expect(screen.getByRole('button', { name: /Âncora.*Desativada/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Link temporário.*Indisponível/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Alertas do veículo.*0 de 6/ })).toBeTruthy();
  });

  it('manda a área da âncora para o mapa: tracejada ao editar, cheia depois de salva, some ao sair', () => {
    const onAnchorZone = vi.fn();
    const { unmount } = render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock hasTracker onAnchorZone={onAnchorZone} />);
    expect(onAnchorZone).toHaveBeenLastCalledWith(null);
    open(/^Âncora/);
    expect(onAnchorZone).toHaveBeenLastCalledWith({ lat: -5.8, lon: -35.2, radiusM: 300, saved: false });
    fireEvent.click(screen.getByRole('button', { name: '500 m' }));
    expect(onAnchorZone).toHaveBeenLastCalledWith(expect.objectContaining({ radiusM: 500, saved: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar âncora' }));
    open(/^Âncora/);
    expect(onAnchorZone).toHaveBeenLastCalledWith({ lat: -5.8, lon: -35.2, radiusM: 500, saved: true });
    unmount();
    expect(onAnchorZone).toHaveBeenLastCalledWith(null);
  });

  it('salva a âncora neste aparelho e avisa que ainda não há vigilância', () => {
    render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock hasTracker />);
    open(/^Âncora/);
    fireEvent.click(screen.getByRole('button', { name: '500 m' }));
    fireEvent.click(screen.getByRole('button', { name: 'Avisar e bloquear' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar âncora' }));
    expect(screen.getByText(/Âncora salva neste aparelho, em Rua das Flores, 100/)).toBeTruthy();
    expect(screen.getByRole('note').textContent).toMatch(/Ainda não vigiamos/);
    expect(loadVehiclePrefs('v1').anchor).toMatchObject({ enabled: true, radiusM: 500, action: 'notify_block', centerLat: -5.8 });
    fireEvent.click(screen.getByRole('button', { name: 'Remover' }));
    expect(loadVehiclePrefs('v1').anchor.enabled).toBe(false);
  });

  it('sem bloqueio no veículo, a âncora só avisa e diz por quê', () => {
    render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock={false} hasTracker={false} />);
    open(/^Âncora/);
    expect((screen.getByRole('button', { name: 'Avisar e bloquear' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Bloquear só é possível em veículo com rastreador/)).toBeTruthy();
  });

  it('o link temporário mostra o prazo escolhido, mas o botão fica desligado e explica o que falta', () => {
    render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock hasTracker />);
    open(/^Link temporário/);
    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Unidade de tempo'), { target: { value: 'days' } });
    expect(screen.getByText('O link valeria por 3 dias.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Gerar link' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('note').textContent).toMatch(/Falta o serviço/);
  });

  it('alertas: liga e desliga por veículo; o que o equipamento não faz fica travado', () => {
    render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock={false} hasTracker={false} />);
    open(/^Alertas do veículo/);
    fireEvent.click(screen.getByRole('switch', { name: 'Ficou sem comunicar' }));
    expect(loadVehiclePrefs('v1').alerts.offline).toBe(true);
    expect((screen.getByRole('switch', { name: 'Ignição ligada ou desligada' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('switch', { name: 'Bloqueio e desbloqueio' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('note').textContent).toMatch(/ainda não envia estes avisos/);
    expect(loadVehiclePrefs('v2').alerts.offline).toBe(false);
  });
});
