// @vitest-environment jsdom

import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocationHistory, Vehicle, VehicleCategory } from '../../../types';
import { indexFleetLocations } from '../utils/fleetView';
import { ClientFleetList } from './ClientFleetList';
import { ClientVehicleSheet, formatUpdatedAt } from './ClientVehicleSheet';

const NOW = Date.UTC(2026, 11, 22, 14, 0, 0);

vi.mock('../../../contexts/NotificationContext', () => ({ useNotification: () => ({ addNotification: vi.fn() }) }));
vi.mock('../../../components/VehicleBlockingControls', () => ({
  VehicleBlockingControls: () => <div data-testid="blocking" />,
}));

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const vehicle = (id: string, plate: string, extra: Partial<Vehicle> = {}) => ({ id, plate, model: 'HAOJUE DR160', type: 'cat-moto', tagId: `tag-${id}`, createdAt: 1, ...extra }) as Vehicle;
const categories = [{ id: 'cat-moto', name: 'Motos', fipeType: 'motos' }] as VehicleCategory[];
const location = (tagId: string, minutesAgo: number, extra: Partial<LocationHistory> = {}) => ({ id: `l-${tagId}`, tagId, lat: -5.8, lon: -35.2, conf: 1, status: 1, timestamp: NOW - minutesAgo * 60_000, isodatetime: '', ...extra }) as LocationHistory;

describe('ClientFleetList', () => {
  const vehicles = [vehicle('1', 'RQF6A40'), vehicle('2', 'ABC1D23'), vehicle('3', 'XYZ9K88')];
  const locations = [location('tag-1', 1), location('tag-2', 90), location('tag-3', 4000)];
  const baseProps = { categories, locations, locationIndex: indexFleetLocations(locations), now: NOW, search: '', onSearch: vi.fn(), onOpenVehicle: vi.fn() };

  it('mostra o status em palavras e nenhum código de equipamento', () => {
    render(<ClientFleetList {...baseProps} vehicles={vehicles} results={vehicles} />);
    expect(screen.getByText('Parado')).toBeTruthy();
    expect(screen.getByText('Sem atualização há 1 h')).toBeTruthy();
    expect(screen.getByText('Sem sinal há 2 dias')).toBeTruthy();
    expect(screen.queryByText(/tag-1/)).toBeNull();
    expect(screen.queryByText(/Online|Offline/)).toBeNull();
  });

  it('esconde a busca com poucos veículos e mostra com quatro ou mais', () => {
    const { rerender } = render(<ClientFleetList {...baseProps} vehicles={vehicles} results={vehicles} />);
    expect(screen.queryByLabelText('Buscar veículo')).toBeNull();
    const many = [...vehicles, vehicle('4', 'DDD4D44')];
    rerender(<ClientFleetList {...baseProps} vehicles={many} results={many} />);
    expect(screen.getByLabelText('Buscar veículo')).toBeTruthy();
  });

  it('abre o veículo pela posição mais recente', () => {
    const onOpenVehicle = vi.fn();
    render(<ClientFleetList {...baseProps} onOpenVehicle={onOpenVehicle} vehicles={vehicles} results={vehicles} />);
    fireEvent.click(screen.getByText('ABC1D23'));
    expect(onOpenVehicle).toHaveBeenCalledWith('tag-2');
  });

  it('avisa quando a busca não acha nada', () => {
    render(<ClientFleetList {...baseProps} vehicles={vehicles} results={[]} />);
    expect(screen.getByText('Nenhum veículo encontrado.')).toBeTruthy();
  });
});

describe('ClientVehicleSheet', () => {
  const props = {
    vehicle: vehicle('1', 'RQF6A40', { color: 'Preta', year: '2024' }),
    category: categories[0],
    resolvedAddress: 'Rua das Flores, 100 - Natal',
    isExpanded: true,
    toggleExpanded: vi.fn(),
    onBack: vi.fn(),
    onFetchHistory: vi.fn(),
    onRefresh: vi.fn().mockResolvedValue({ status: 'updated' }),
  };

  it('mostra placa, status em palavras, endereço e as quatro ações', () => {
    render(<ClientVehicleSheet {...props} lastLoc={location('tag-1', 1, { provider: 'traccar', speed: 20 })} />);
    expect(screen.getByText('RQF6A40')).toBeTruthy();
    expect(screen.getByText('Em movimento · 37 km/h')).toBeTruthy();
    expect(screen.getByText('Rua das Flores, 100 - Natal')).toBeTruthy();
    for (const label of ['Histórico', 'Ver no mapa', 'Compartilhar', 'Abrir no Maps', 'Ver a rua']) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.queryByText(/Latitude|Longitude|selecionado/)).toBeNull();
  });

  it('comunicação atrasada explica o que fazer', () => {
    render(<ClientVehicleSheet {...props} lastLoc={location('tag-1', 300)} />);
    expect(screen.getByText('Sem atualização há 5 h')).toBeTruthy();
    expect(screen.getByText(/Pode ser garagem, túnel/)).toBeTruthy();
  });

  it('sem posição não oferece compartilhar nem abrir no Maps', () => {
    render(<ClientVehicleSheet {...props} />);
    expect(screen.getByText('Sem posição')).toBeTruthy();
    expect((screen.getByText('Compartilhar').closest('button') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText('Abrir no Maps').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('o botão Histórico abre o histórico e voltar leva à lista', () => {
    render(<ClientVehicleSheet {...props} lastLoc={location('tag-1', 1)} />);
    fireEvent.click(screen.getByText('Histórico'));
    expect(props.onFetchHistory).toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('Voltar para a lista de veículos'));
    expect(props.onBack).toHaveBeenCalled();
  });

  it('o painel aparece sempre; sem dado mostra o motivo e ganha valores quando o dado chega', () => {
    const { rerender } = render(<ClientVehicleSheet {...props} lastLoc={location('tag-1', 1)} />);
    const panel = screen.getByLabelText('Painel do veículo');
    expect(panel.textContent).toMatch(/Ignição/);
    expect(panel.textContent).toMatch(/A K-TAG só localiza/);
    expect(panel.textContent).toMatch(/Falta calcular pelo histórico do dia/);
    rerender(<ClientVehicleSheet {...props} vehicle={{ ...props.vehicle, trackerId: 'tr-1' }} lastLoc={location('tag-1', 1)} extras={{ ignition: true, voltageV: 13.6, odometerKm: 12345 }} />);
    expect(screen.getByText('Ligada')).toBeTruthy();
    expect(screen.getByText('13,6 V')).toBeTruthy();
    expect(screen.getByText('12.345 km')).toBeTruthy();
  });

  it('usa a foto quando o veículo tiver e não desenha espaço vazio quando não tiver', () => {
    const { rerender } = render(<ClientVehicleSheet {...props} lastLoc={location('tag-1', 1)} />);
    expect(screen.queryByRole('img')).toBeNull();
    rerender(<ClientVehicleSheet {...props} vehicle={{ ...props.vehicle, photoUrl: 'https://exemplo.test/foto.jpg' }} lastLoc={location('tag-1', 1)} />);
    expect(screen.getByRole('img').getAttribute('src')).toBe('https://exemplo.test/foto.jpg');
  });

  it('o bloqueio só aparece em veículo com rastreador; K-TAG e veículo sem bloqueio nem mostram o item', () => {
    const { rerender } = render(<ClientVehicleSheet {...props} lastLoc={location('tag-1', 1)} />);
    expect(screen.queryByTestId('blocking')).toBeNull();
    rerender(<ClientVehicleSheet {...props} vehicle={{ ...props.vehicle, trackerId: 'tr-1', clientBlockingAllowed: false }} lastLoc={location('tag-1', 1)} />);
    expect(screen.queryByTestId('blocking')).toBeNull();
    rerender(<ClientVehicleSheet {...props} vehicle={{ ...props.vehicle, trackerId: 'tr-1' }} lastLoc={location('tag-1', 1)} />);
    expect(screen.getByTestId('blocking')).toBeTruthy();
    expect(screen.queryByText(/Bloqueio/)).toBeNull();
  });

  it('âncora, link temporário e alertas ficam na ficha, mesmo sem serviço no servidor', () => {
    render(<ClientVehicleSheet {...props} lastLoc={location('tag-1', 1)} />);
    for (const name of ['Âncora', 'Link temporário', 'Alertas do veículo']) expect(screen.getByRole('button', { name: new RegExp(name) })).toBeTruthy();
  });

  it('formata a hora da atualização: hoje só a hora, outro dia com data', () => {
    const today = formatUpdatedAt(NOW - 5 * 60_000, NOW);
    expect(today.startsWith('às ')).toBe(true);
    expect(formatUpdatedAt(NOW - 3 * 86_400_000, NOW).startsWith('em ')).toBe(true);
  });
});
