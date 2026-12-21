import { describe, expect, it } from 'vitest';
import type { CommunicationBand, ManagedTracker, TrackerStatusEntry } from '@ktag/shared';
import {
  activeFilterCount, bandCounts, bandGroupOf, buildRows, DEFAULT_COLUMNS, emptyFilters, filterRows, formatRelative,
  paginateRows, parseColumnPrefs, sortRows, type TrackerFilters,
} from './trackerList';

const make = (n: number, extra: Partial<ManagedTracker> = {}): ManagedTracker => ({
  id: `8601000000000${n}`, imei: `8601000000000${n}`, modelId: n % 2 ? 'm1' : 'm2', modelName: n % 2 ? 'FMB920' : 'ST340U', manufacturer: n % 2 ? 'Teltonika' : 'Suntech',
  status: 'disponível', stockId: n % 2 ? 'Natal' : 'Recife', batch: `L-${n}`, createdAt: 1, updatedAt: 1, ...extra,
});
const entry = (id: string, band: CommunicationBand, lastConnectionAt: number | null = null): TrackerStatusEntry =>
  ({ id, band, lastConnectionAt, lastPositionAt: null, ignition: null, blocked: null, charging: null, batteryLevel: null, powerVoltage: null, source: 'cache' });

const trackers = [make(1, { vehicleId: 'v1', simCardId: 's1' }), make(2, { active: false }), make(3, { supplierId: 'f1' }), make(4), make(5)];
const statuses = new Map([
  [trackers[0].id, entry(trackers[0].id, 'online', 5000)], [trackers[1].id, entry(trackers[1].id, 'over_36h', 1000)],
  [trackers[2].id, entry(trackers[2].id, 'never')], [trackers[3].id, entry(trackers[3].id, 'up_to_24h', 3000)], [trackers[4].id, entry(trackers[4].id, 'unknown')],
]);
const rows = buildRows(trackers, statuses, [{ id: 'v1', plate: 'ABC1D23', model: 'Strada' }], [{ id: 's1', iccid: '8955010000000000001', phoneNumber: '84999990001', provider: 'arqia' }], [{ id: 'f1', name: 'Rastro' }]);
const f = (patch: Partial<TrackerFilters> = {}): TrackerFilters => ({ ...emptyFilters, activity: 'all', ...patch });

describe('trackerList', () => {
  it('agrupa never com over_36h e deixa unknown fora dos cartões', () => {
    expect(bandGroupOf('never')).toBe('over_36h'); expect(bandGroupOf('unknown')).toBeNull();
    expect(bandCounts(rows, f())).toEqual({ online: 1, up_to_24h: 1, up_to_36h: 0, over_36h: 2, unknown: 1 });
  });
  it('a contagem de cada cartão ignora o filtro de faixa mas respeita os demais', () => {
    expect(bandCounts(rows, f({ band: 'online', vehicle: 'unlinked' })).online).toBe(0);
    expect(bandCounts(rows, f({ band: 'online', vehicle: 'linked' })).online).toBe(1);
    expect(filterRows(rows, f({ band: 'over_36h' })).map(r => r.tracker.id)).toEqual([trackers[1].id, trackers[2].id]);
  });
  it('filtra ativos por padrão, veículo, modelo, estoque, lote e fornecedor', () => {
    expect(filterRows(rows, { ...emptyFilters })).toHaveLength(4);
    expect(filterRows(rows, f({ activity: 'inactive' })).map(r => r.tracker.id)).toEqual([trackers[1].id]);
    expect(filterRows(rows, f({ vehicle: 'linked' }))).toHaveLength(1);
    expect(filterRows(rows, f({ modelId: 'm2' }))).toHaveLength(2);
    expect(filterRows(rows, f({ stockId: 'Natal', batch: 'L-3' })).map(r => r.tracker.id)).toEqual([trackers[2].id]);
    expect(filterRows(rows, f({ supplierId: 'f1' }))).toHaveLength(1);
    expect(activeFilterCount({ ...emptyFilters })).toBe(0);
    expect(activeFilterCount(f({ vehicle: 'linked', batch: 'L-1' }))).toBe(3);
  });
  it('busca por IMEI, modelo, chip, placa e ignora acentos e caixa', () => {
    expect(filterRows(rows, f({ search: '860100000000 3' })).length).toBe(0);
    expect(filterRows(rows, f({ search: '86010000000003' })).map(r => r.tracker.id)).toEqual([trackers[2].id]);
    expect(filterRows(rows, f({ search: 'fmb920' }))).toHaveLength(3);
    expect(filterRows(rows, f({ search: '(84) 99999-0001' })).map(r => r.tracker.id)).toEqual([trackers[0].id]);
    expect(filterRows(rows, f({ search: 'abc1d23' }))).toHaveLength(1);
    expect(filterRows(rows, f({ search: 'recife' }))).toHaveLength(2);
  });
  it('ordena com vazios sempre no fim', () => {
    const asc = sortRows(rows, { key: 'lastConnection', direction: 'asc' }).map(r => r.status?.lastConnectionAt ?? 0);
    expect(asc).toEqual([1000, 3000, 5000, 0, 0]);
    const desc = sortRows(rows, { key: 'lastConnection', direction: 'desc' }).map(r => r.status?.lastConnectionAt ?? 0);
    expect(desc).toEqual([5000, 3000, 1000, 0, 0]);
    expect(sortRows(rows, { key: 'vehicle', direction: 'desc' })[0].vehicle?.plate).toBe('ABC1D23');
    expect(sortRows(rows, { key: 'model', direction: 'asc' })[0].tracker.manufacturer).toBe('Suntech');
  });
  it('pagina e corrige página fora do intervalo', () => {
    const page = paginateRows([1, 2, 3, 4, 5, 6, 7], 2, 3);
    expect(page).toMatchObject({ items: [4, 5, 6], page: 2, pageCount: 3, total: 7, from: 4, to: 6 });
    expect(paginateRows([1, 2, 3], 9, 2).page).toBe(2);
    expect(paginateRows([], 1, 10)).toMatchObject({ items: [], pageCount: 1, from: 0, to: 0 });
  });
  it('preferências de colunas: padrão, filtragem e colunas travadas', () => {
    expect(parseColumnPrefs(null)).toEqual(DEFAULT_COLUMNS);
    expect(parseColumnPrefs('lixo')).toEqual(DEFAULT_COLUMNS);
    expect(parseColumnPrefs('{"a":1}')).toEqual(DEFAULT_COLUMNS);
    expect(parseColumnPrefs('["status","inexistente"]')).toEqual(['model', 'imei', 'status']);
    expect(parseColumnPrefs('["code","vehicle"]')).toEqual(['code', 'model', 'imei', 'vehicle']);
    expect(DEFAULT_COLUMNS).not.toContain('code');
  });
  it('formata tempo relativo', () => {
    const now = 10_000_000_000;
    expect(formatRelative(null, now)).toBe('Sem registro');
    expect(formatRelative(now - 30_000, now)).toBe('Agora');
    expect(formatRelative(now - 5 * 60_000, now)).toBe('Há 5 min');
    expect(formatRelative(now - 5 * 3_600_000, now)).toBe('Há 5 h');
    expect(formatRelative(now - 5 * 86_400_000, now)).toBe('Há 5 dias');
  });
});
