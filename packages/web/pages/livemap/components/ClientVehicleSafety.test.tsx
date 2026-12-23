// @vitest-environment jsdom

import * as React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientVehicleSafety, describeTriggered, type ServerAnchor } from './ClientVehicleSafety';
import { loadVehiclePrefs } from '../utils/clientVehiclePrefs';

const fetchMock = vi.fn();
vi.mock('../../../services/authenticatedFetch', () => ({ authenticatedFetch: (...args: unknown[]) => fetchMock(...args) }));

const position = { lat: -5.8, lon: -35.2, address: 'Rua das Flores, 100' };
const reply = (data: unknown, ok = true) => ({ ok, json: async () => (ok ? { ok: true, data } : data) });
const saved = (over: Partial<ServerAnchor> = {}): ServerAnchor => ({ status: 'armed', action: 'notify', radiusM: 300, centerLat: -5.81, centerLon: -35.21, armedAt: 1_000, ...over });
/** GET devolve `initial`; PUT devolve a âncora montada com o que a tela mandou; DELETE confirma. */
function api(initial: { anchor: ServerAnchor | null; supported?: boolean; reason?: string }) {
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') { const body = JSON.parse(String(init.body)); return reply({ anchor: saved({ radiusM: body.radiusM, action: body.action }), supported: true }); }
    if (init?.method === 'DELETE') return reply({ removed: true });
    return reply({ supported: true, ...initial });
  });
}

beforeEach(() => { window.localStorage.clear(); fetchMock.mockReset(); });
afterEach(cleanup);

const open = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('âncora (servidor), link e alertas', () => {
  it('começa com os três blocos fechados e resumidos', async () => {
    api({ anchor: null });
    render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock hasTracker />);
    expect(await screen.findByRole('button', { name: /Âncora.*Desativada/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Link temporário.*Indisponível/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Alertas do veículo.*0 de 6/ })).toBeTruthy();
  });

  it('ativa a âncora no servidor com o raio e a ação escolhidos', async () => {
    api({ anchor: null });
    render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock hasTracker />);
    await screen.findByRole('button', { name: /Âncora.*Desativada/ });
    open(/^Âncora/);
    fireEvent.click(screen.getByRole('button', { name: '500 m' }));
    fireEvent.click(screen.getByRole('button', { name: 'Avisar e bloquear' }));
    expect(screen.getByText(/mesmo com o veículo em movimento/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ativar âncora' }));
    expect(await screen.findByText(/Âncora ativa\. Se o veículo sair/)).toBeTruthy();
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')!;
    expect(put[0]).toBe('/api/anchors/vehicles/v1');
    expect(JSON.parse(put[1].body)).toEqual({ radiusM: 500, action: 'notify_block', centerLabel: 'Rua das Flores, 100' });
    expect(screen.getByRole('button', { name: /Âncora.*500 m · avisa e bloqueia · vigiando/ })).toBeTruthy();
  });

  it('âncora que já existe no servidor aparece armada, no mapa e removível', async () => {
    api({ anchor: saved({ radiusM: 500, action: 'notify_block' }) });
    const onAnchorZone = vi.fn();
    const { unmount } = render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock hasTracker onAnchorZone={onAnchorZone} />);
    expect(await screen.findByRole('button', { name: /Âncora.*500 m · avisa e bloqueia · vigiando/ })).toBeTruthy();
    expect(onAnchorZone).toHaveBeenLastCalledWith({ lat: -5.81, lon: -35.21, radiusM: 500, saved: true });
    open(/^Âncora/);
    fireEvent.click(screen.getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Âncora.*Desativada/ })).toBeTruthy());
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true);
    unmount();
    expect(onAnchorZone).toHaveBeenLastCalledWith(null);
  });

  it('a âncora guardada só neste aparelho no modelo antigo é ignorada: nada aparece armado', async () => {
    window.localStorage.setItem('monitora360:veiculo:v1', JSON.stringify({ anchor: { enabled: true, radiusM: 500, action: 'notify_block', centerLat: -5.8, centerLon: -35.2 } }));
    api({ anchor: null });
    render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock hasTracker />);
    expect(await screen.findByRole('button', { name: /Âncora.*Desativada/ })).toBeTruthy();
  });

  it('âncora disparada mostra o que aconteceu e permite armar de novo', async () => {
    api({ anchor: saved({ status: 'triggered', action: 'notify_block', triggeredAt: Date.UTC(2026, 11, 22, 15, 0), distanceM: 420, blockOutcome: 'sent' }) });
    render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock hasTracker />);
    expect(await screen.findByRole('button', { name: /Âncora.*Disparou: saiu do raio/ })).toBeTruthy();
    open(/^Âncora/);
    expect(screen.getByRole('alert').textContent).toMatch(/Saiu do raio.*a 420 m do ponto.*Bloqueio solicitado/);
    expect(screen.getByRole('button', { name: 'Armar de novo' })).toBeTruthy();
  });

  it('veículo sem aparelho integrado: âncora indisponível, com o motivo', async () => {
    api({ anchor: null, supported: false, reason: 'A âncora precisa de rastreador ou K-TAG integrado ao servidor.' });
    render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock={false} hasTracker={false} />);
    expect(await screen.findByRole('button', { name: /Âncora.*Indisponível/ })).toBeTruthy();
    open(/^Âncora/);
    expect(screen.getByText(/precisa de rastreador ou K-TAG/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Ativar âncora' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('erro do servidor ao ativar aparece na tela e a âncora não fica armada', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => init?.method === 'PUT'
      ? reply({ ok: false, error: 'Sem posição válida para ancorar.' }, false) : reply({ anchor: null, supported: true }));
    render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock hasTracker />);
    await screen.findByRole('button', { name: /Âncora.*Desativada/ });
    open(/^Âncora/);
    fireEvent.click(screen.getByRole('button', { name: 'Ativar âncora' }));
    expect(await screen.findByText('Sem posição válida para ancorar.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Âncora.*Desativada/ })).toBeTruthy();
  });

  it('sem bloqueio no veículo, a âncora só avisa e diz por quê', async () => {
    api({ anchor: null });
    render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock={false} hasTracker={false} />);
    await screen.findByRole('button', { name: /Âncora.*Desativada/ });
    open(/^Âncora/);
    expect((screen.getByRole('button', { name: 'Avisar e bloquear' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Exige rastreador com bloqueio/)).toBeTruthy();
  });

  it('o link temporário mostra o prazo escolhido, mas o botão fica desligado e explica o que falta', async () => {
    api({ anchor: null });
    render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock hasTracker />);
    await screen.findByRole('button', { name: /Âncora.*Desativada/ });
    open(/^Link temporário/);
    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Unidade de tempo'), { target: { value: 'days' } });
    expect(screen.getByText('Valeria por 3 dias.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Gerar link' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('note').textContent).toMatch(/Ainda não funciona/);
  });

  it('alertas: liga e desliga por veículo; o que o equipamento não faz fica travado', async () => {
    api({ anchor: null });
    render(<ClientVehicleSafety vehicleId="v1" position={position} canBlock={false} hasTracker={false} />);
    await screen.findByRole('button', { name: /Âncora.*Desativada/ });
    open(/^Alertas do veículo/);
    fireEvent.click(screen.getByRole('switch', { name: 'Ficou sem comunicar' }));
    expect(loadVehiclePrefs('v1').alerts.offline).toBe(true);
    expect((screen.getByRole('switch', { name: 'Ignição ligada ou desligada' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('switch', { name: 'Bloqueio e desbloqueio' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('note').textContent).toMatch(/ainda não são enviados/);
    expect(loadVehiclePrefs('v2').alerts.offline).toBe(false);
  });
});

describe('describeTriggered', () => {
  it('conta o resultado do bloqueio, inclusive quando ficou na fila ou foi recusado', () => {
    expect(describeTriggered(saved({ status: 'triggered', blockOutcome: 'queued' }))).toMatch(/Bloqueio na fila/);
    expect(describeTriggered(saved({ status: 'triggered', blockOutcome: 'refused', blockNote: 'Bloqueio desativado neste equipamento.' }))).toMatch(/Bloqueio não feito\. Bloqueio desativado/);
    expect(describeTriggered(saved({ status: 'triggered', action: 'notify', blockOutcome: 'none' }))).not.toMatch(/Bloqueio/);
  });
});
