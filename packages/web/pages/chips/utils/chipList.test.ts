import { describe, expect, it } from 'vitest';
import type { SimCard } from '../../../types';
import { buildChipRows, chipCounts, emptyChipFilters, filterChipRows, mapChipsToExportData, parseChipColumnPrefs, sortChipRows, DEFAULT_CHIP_COLUMNS } from './chipList';

const sim = (id: string, extra: Partial<SimCard> = {}): SimCard => ({ id, iccid: `89551700000000000${id.padStart(2, '0')}`, provider: 'arqia', monthlyCost: 10, status: 'in_stock', stockEnteredAt: 1, createdAt: 1, updatedAt: 1, ...extra });
const sims = [sim('11', { phoneNumber: '84999990001', dataMb: 500, trackerId: 't1', status: 'reserved' }), sim('12', { provider: 'algar', monthlyCost: 25, supplierId: 'b1' }), sim('13', { phoneNumber: '84988880003', dataMb: 100 })];
const rows = buildChipRows(sims, [{ id: 't1', imei: '490154203237518', simCardId: '11' }], [{ id: 'b1', name: 'Broker Um' }]);

describe('buildChipRows', () => {
  it('associa pelos dois lados e traz o nome do broker', () => {
    expect(rows[0].tracker?.imei).toBe('490154203237518'); expect(rows[1].tracker).toBeUndefined(); expect(rows[1].supplierName).toBe('Broker Um');
    expect(buildChipRows([sim('14', { trackerId: 't2' })], [{ id: 't2', imei: '356938035643809' }], [])[0].tracker?.imei).toBe('356938035643809');
  });
});
describe('filtros', () => {
  it('busca por número, ICCID, operadora e IMEI', () => {
    expect(filterChipRows(rows, { ...emptyChipFilters, search: '9999-0001' })).toHaveLength(1);
    expect(filterChipRows(rows, { ...emptyChipFilters, search: 'algar' })).toHaveLength(1);
    expect(filterChipRows(rows, { ...emptyChipFilters, search: '490154203237518' })).toHaveLength(1);
  });
  it('filtra por associação, operadora, MBytes mínimo e valor máximo', () => {
    expect(filterChipRows(rows, { ...emptyChipFilters, association: 'linked' }).map(r => r.sim.id)).toEqual(['11']);
    expect(filterChipRows(rows, { ...emptyChipFilters, association: 'unlinked' })).toHaveLength(2);
    expect(filterChipRows(rows, { ...emptyChipFilters, provider: 'algar' })).toHaveLength(1);
    expect(filterChipRows(rows, { ...emptyChipFilters, minDataMb: '200' }).map(r => r.sim.id)).toEqual(['11']);
    expect(filterChipRows(rows, { ...emptyChipFilters, maxValue: '15' })).toHaveLength(2);
  });
  it('contagens dos cartões ignoram só o filtro de associação', () => {
    expect(chipCounts(rows, emptyChipFilters)).toEqual({ linked: 1, unlinked: 2, total: 3 });
    expect(chipCounts(rows, { ...emptyChipFilters, association: 'linked', provider: 'algar' })).toEqual({ linked: 0, unlinked: 1, total: 1 });
  });
});
describe('ordenação, colunas e exportação', () => {
  it('ordena com vazios no fim', () => {
    expect(sortChipRows(rows, { key: 'dataMb', direction: 'desc' }).map(r => r.sim.id)).toEqual(['11', '13', '12']);
    expect(sortChipRows(rows, { key: 'dataMb', direction: 'asc' }).map(r => r.sim.id)).toEqual(['13', '11', '12']);
  });
  it('preferências de colunas: inválido volta ao padrão e travadas ficam', () => {
    expect(parseChipColumnPrefs('lixo')).toEqual(DEFAULT_CHIP_COLUMNS);
    expect(parseChipColumnPrefs('["status"]')).toEqual(['number', 'iccid', 'status']);
  });
  it('exportação traz equipamento e status por extenso', () => {
    const [first] = mapChipsToExportData(rows, () => 'Reservado');
    expect(first).toMatchObject({ 'Equipamento': '490154203237518', 'Status': 'Reservado', 'Operadora': 'Arqia' });
  });
});
