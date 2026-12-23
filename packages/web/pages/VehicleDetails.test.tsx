// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetReadHealth } from '../lib/readHealth';

const store = vi.hoisted(() => ({
  getVehicleById: vi.fn(),
  getClientById: vi.fn(),
  getTagById: vi.fn(),
  getSchedulesForVehicle: vi.fn(),
  getCategories: vi.fn(),
  getCompanies: vi.fn(),
}));
const fetchMock = vi.hoisted(() => vi.fn());
vi.mock('../services/storage', () => ({ storage: store }));
vi.mock('../services/authenticatedFetch', () => ({ authenticatedFetch: fetchMock }));

import { VehicleDetails } from './VehicleDetails';

const NOW = Date.now();
const json = (status: number, body: unknown) => ({ status, ok: status < 400, json: async () => body }) as Response;
const vehicle = (patch: Record<string, unknown> = {}) => ({
  id: 'v1', plate: 'ABC1D23', model: 'Onix', year: '2022', clientId: 'c1', tagId: 't1', createdAt: NOW - 86_400_000,
  lastPosition: { timestamp: NOW - 3 * 60_000, communicatedAt: NOW - 2 * 60_000, address: 'Rua das Flores, 14', provider: 'traccar', battery: { level: 87, label: '87%', color: '' } },
  ...patch,
});

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname}{location.search}</p>;
}

const renderPage = () => render(
  <MemoryRouter initialEntries={['/vehicles/v1']}>
    <Routes>
      <Route path="/vehicles/:id" element={<VehicleDetails />} />
      <Route path="*" element={<Where />} />
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  resetReadHealth();
  Object.values(store).forEach(mock => mock.mockReset());
  fetchMock.mockReset();
  store.getVehicleById.mockResolvedValue(vehicle());
  store.getClientById.mockResolvedValue({ id: 'c1', name: 'Maria Souza', cpf: '12345678909', phone: '84999990000', email: 'maria@x.test' });
  store.getTagById.mockResolvedValue({ id: 't1', accessoryId: 'TAG-001', type: 'K_TAG' });
  store.getSchedulesForVehicle.mockResolvedValue([]);
  store.getCategories.mockResolvedValue([]);
  store.getCompanies.mockResolvedValue([]);
});
afterEach(() => cleanup());

describe('VehicleDetails', () => {
  it('mostra a faixa com comunicação, bateria, comando de bloqueio e próximo serviço, e a última posição', async () => {
    store.getVehicleById.mockResolvedValue(vehicle({ trackerId: 'tr1' }));
    fetchMock.mockResolvedValue(json(200, { ok: true, data: { online: true, lastCommand: { action: 'block', status: 'sent', sentAt: Date.now() - 2 * 3_600_000 }, scheduled: null } }));
    renderPage();
    const strip = await screen.findByRole('region', { name: 'Situação do veículo' });
    await waitFor(() => expect(within(strip).getByText('Bloqueio enviado há 2 h')).toBeTruthy());
    expect(within(strip).getByText('Online há 2 min')).toBeTruthy();
    expect(within(strip).getByText('87%')).toBeTruthy();
    expect(within(strip).getByText('Nenhum serviço agendado')).toBeTruthy();
    expect(within(strip).getByText(/Rua das Flores, 14/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith('/api/blocking/vehicles/v1');
  });

  it('mantém o que a ficha mostrava: editar, dados, equipamento, cliente e data de cadastro', async () => {
    renderPage();
    expect(await screen.findByRole('button', { name: /Editar veículo/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'ABC1D23' })).toBeTruthy();
    await screen.findByText('Maria Souza');
    expect(screen.getByText('Dados do veículo')).toBeTruthy();
    expect(screen.getByText('Equipamento e cadastro')).toBeTruthy();
    expect(screen.getByText('Cadastrado em')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Abrir ficha do cliente' })).toBeTruthy();
    await screen.findByText('TAG-001');
    expect(screen.getByText('Sem rastreador')).toBeTruthy();
  });

  it('sem rastreador não chama a API de bloqueio e não há botão que envie comando', async () => {
    renderPage();
    await screen.findByText('Maria Souza');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /^(Bloquear|Desbloquear|Agendar|Cancelar)/ })).toBeNull();
  });

  it('erro de rede ao ler o veículo não diz "não encontrado": mostra o erro e tenta de novo', async () => {
    store.getVehicleById.mockRejectedValueOnce(new Error('Sem conexão'));
    renderPage();
    expect(await screen.findByText('Não foi possível carregar o veículo')).toBeTruthy();
    expect(screen.queryByText(/não encontrado/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByRole('button', { name: /Editar veículo/ })).toBeTruthy();
    expect(store.getVehicleById).toHaveBeenCalledTimes(2);
  });

  it('veículo que o servidor confirmou que não existe mostra "não encontrado"', async () => {
    store.getVehicleById.mockResolvedValue(null);
    renderPage();
    expect(await screen.findByText('Veículo não encontrado')).toBeTruthy();
    expect(screen.queryByText('Não foi possível carregar o veículo')).toBeNull();
  });

  it('sem permissão para o veículo: aviso próprio, sem "tentar novamente"', async () => {
    store.getVehicleById.mockRejectedValue(Object.assign(new Error('x'), { code: 'permission-denied' }));
    renderPage();
    expect(await screen.findByText('Sem permissão para ver este veículo')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).toBeNull();
  });

  it('falha do cliente mantém a página e afeta só o cartão do cliente', async () => {
    store.getClientById.mockRejectedValueOnce(new Error('timeout'));
    renderPage();
    expect(await screen.findByText('Não foi possível carregar o cliente')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Editar veículo/ })).toBeTruthy();
    expect(screen.getByText('Dados do veículo')).toBeTruthy();
    expect(screen.queryByText(/não encontrado/i)).toBeNull();
    await screen.findByText('TAG-001');

    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText('Maria Souza')).toBeTruthy();
  });

  it('cliente vinculado que não existe mais é dito, diferente de "nenhum cliente"', async () => {
    store.getClientById.mockResolvedValue(null);
    renderPage();
    expect(await screen.findByText(/não foi encontrado\. Ele pode ter sido removido/)).toBeTruthy();
    expect(screen.queryByText('Nenhum cliente vinculado a este veículo.')).toBeNull();
  });

  it('veículo sem cliente: "Nenhum cliente vinculado"', async () => {
    store.getVehicleById.mockResolvedValue(vehicle({ clientId: undefined }));
    renderPage();
    expect(await screen.findByText('Nenhum cliente vinculado a este veículo.')).toBeTruthy();
  });

  it('agendamentos negados ao perfil: o item diz Sem informação, a ficha segue inteira', async () => {
    store.getSchedulesForVehicle.mockRejectedValue(Object.assign(new Error('x'), { code: 'permission-denied' }));
    renderPage();
    const strip = await screen.findByRole('region', { name: 'Situação do veículo' });
    await waitFor(() => expect(within(strip).getByText(/Agendamentos não estão disponíveis/)).toBeTruthy());
    expect(screen.getByRole('button', { name: /Editar veículo/ })).toBeTruthy();
  });

  it('falha ao consultar o bloqueio por rede: "Não foi possível consultar" e a ficha segue', async () => {
    store.getVehicleById.mockResolvedValue(vehicle({ trackerId: 'tr1' }));
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    renderPage();
    const strip = await screen.findByRole('region', { name: 'Situação do veículo' });
    await waitFor(() => expect(within(strip).getByText('Não foi possível consultar')).toBeTruthy());
    expect(within(strip).getByRole('button', { name: 'Tentar novamente' })).toBeTruthy();
  });

  it('403 do bloqueio mostra o motivo devolvido pelo servidor', async () => {
    store.getVehicleById.mockResolvedValue(vehicle({ trackerId: 'tr1' }));
    fetchMock.mockResolvedValue(json(409, { error: 'Modelo sem perfil de bloqueio.' }));
    renderPage();
    expect(await screen.findByText('Modelo sem perfil de bloqueio.')).toBeTruthy();
  });

  it('data de cadastro inválida mostra "Não informado"', async () => {
    store.getVehicleById.mockResolvedValue(vehicle({ createdAt: 'ontem' }));
    renderPage();
    await screen.findByText('Maria Souza');
    const row = screen.getByText('Cadastrado em').closest('div');
    expect(row?.textContent).toContain('Não informado');
  });

  it('Abrir no mapa e Histórico usam os links reais do mapa', async () => {
    renderPage();
    await screen.findByText('Maria Souza');
    fireEvent.click(screen.getAllByRole('button', { name: /Abrir no mapa/ })[0]);
    expect((await screen.findByTestId('where')).textContent).toBe('/map?tagId=t1');
  });

  it('Histórico abre o mapa com history=1', async () => {
    renderPage();
    await screen.findByText('Maria Souza');
    fireEvent.click(screen.getAllByRole('button', { name: /Histórico/ })[0]);
    expect((await screen.findByTestId('where')).textContent).toBe('/map?tagId=t1&history=1');
  });

  it('posição sem horário plausível diz Sem informação', async () => {
    store.getVehicleById.mockResolvedValue(vehicle({ lastPosition: { timestamp: 1_766_000_000, address: 'Rua X' } }));
    renderPage();
    const strip = await screen.findByRole('region', { name: 'Situação do veículo' });
    expect(within(strip).getAllByText('Sem informação').length).toBeGreaterThanOrEqual(1);
    expect(within(strip).queryByText(/Online|Offline/)).toBeNull();
  });

  describe('posição por equipamento', () => {
    const body = (divergence: Record<string, unknown>) => ({ ok: true, data: {
      tag: { equipmentId: 't1', position: { lat: -8.05, lon: -34.9, timestamp: NOW - 60_000, address: 'Rua da Tag, 1' } },
      tracker: { equipmentId: 'tr1', position: { lat: -8.06, lon: -34.9, timestamp: NOW - 120_000, address: 'Rua do Rastreador, 2' } },
      current: 'tracker', divergence,
    } });
    const route = (positions: Response) => fetchMock.mockImplementation(async (url: string) => (url.includes('/positions') ? positions
      : json(200, { ok: true, data: { online: true, lastCommand: null, scheduled: null } })));

    it('com tag e rastreador mostra as duas posições, qual é a atual e o alerta de divergência', async () => {
      store.getVehicleById.mockResolvedValue(vehicle({ trackerId: 'tr1' }));
      route(json(200, body({ state: 'diverged', distanceM: 1112, skewMs: 60_000, toleranceM: 100 })));
      renderPage();
      const card = await screen.findByRole('list', { name: 'Posição por equipamento' });
      expect(within(card).getByText('Tag')).toBeTruthy();
      expect(within(card).getByText('Rastreador')).toBeTruthy();
      expect(within(card).getByText('Rua da Tag, 1')).toBeTruthy();
      expect(within(card).getByText('Rua do Rastreador, 2')).toBeTruthy();
      expect(within(card).getAllByText('Posição do veículo')).toHaveLength(1);
      expect(within(card).getByText('Principal')).toBeTruthy();
      expect(within(card).getByText('Redundância')).toBeTruthy();
      const labels = within(card).getAllByText(/^(Tag|Rastreador)$/).map(node => node.textContent);
      expect(labels).toEqual(['Rastreador', 'Tag']);
      expect(await screen.findByText('Tag e rastreador divergem em 1,1 km')).toBeTruthy();
    });

    it('contingência: com a tag como posição atual avisa que ela assumiu e marca o rastreador como sem comunicar', async () => {
      store.getVehicleById.mockResolvedValue(vehicle({ trackerId: 'tr1' }));
      const payload = body({ state: 'inactive', distanceM: 900, skewMs: 1_200_000, toleranceM: null });
      (payload.data as any).current = 'tag';
      (payload.data.tracker.position as any).timestamp = NOW - 20 * 60_000;
      route(json(200, payload));
      renderPage();
      const card = await screen.findByRole('list', { name: 'Posição por equipamento' });
      expect(await screen.findByText('A tag assumiu como posição principal')).toBeTruthy();
      expect(within(card).getByText('Sem comunicar')).toBeTruthy();
      expect(within(card).getByText('Principal')).toBeTruthy();
      expect(within(card).queryByText('Redundância')).toBeNull();
      expect(within(card).getAllByText('Posição do veículo')).toHaveLength(1);
    });

    it('sem contingência não mostra o aviso de que a tag assumiu', async () => {
      store.getVehicleById.mockResolvedValue(vehicle({ trackerId: 'tr1' }));
      route(json(200, body({ state: 'aligned', distanceM: 12, skewMs: 60_000, toleranceM: 100 })));
      renderPage();
      await screen.findByRole('list', { name: 'Posição por equipamento' });
      expect(screen.queryByText('A tag assumiu como posição principal')).toBeNull();
      expect(screen.queryByText('Sem comunicar')).toBeNull();
    });

    it('sem divergência não mostra alerta, só a nota de coerência', async () => {
      store.getVehicleById.mockResolvedValue(vehicle({ trackerId: 'tr1' }));
      route(json(200, body({ state: 'aligned', distanceM: 12, skewMs: 60_000, toleranceM: 100 })));
      renderPage();
      await screen.findByRole('list', { name: 'Posição por equipamento' });
      expect(screen.queryByText(/divergem em/)).toBeNull();
      expect(screen.getByText(/Tag e rastreador coerentes/)).toBeTruthy();
    });

    it('veículo com uma fonte só não tem o cartão e não chama /positions', async () => {
      renderPage();
      await screen.findByRole('region', { name: 'Situação do veículo' });
      expect(screen.queryByRole('list', { name: 'Posição por equipamento' })).toBeNull();
      expect(fetchMock.mock.calls.some(call => String(call[0]).includes('/positions'))).toBe(false);
    });

    it('falha ao carregar mostra erro só no cartão, com "Tentar novamente"', async () => {
      store.getVehicleById.mockResolvedValue(vehicle({ trackerId: 'tr1' }));
      route(json(500, { error: 'x' }));
      renderPage();
      expect(await screen.findByText('Não foi possível carregar as posições')).toBeTruthy();
      expect(screen.getByRole('region', { name: 'Situação do veículo' })).toBeTruthy();
    });
  });
});
