import { describe, expect, it } from 'vitest';
import type { GuardianTreatment } from '@ktag/shared';
import type { Client, Company, Tag, Vehicle } from '../types';
import {
  buildBands, buildGuardianRows, buildKanban, buildQueues, guardianExportRows, kanbanMove, guardianStats, lastSeenOf, matchesSearch,
  matchesView, normalizeThresholds, outageLabel, parseThresholds, silenceLabel,
} from './guardian';

const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);
const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;

const position = (ageMs: number | null) => (ageMs === null ? {} : { lastPosition: { timestamp: NOW - ageMs, lat: 0, lon: 0 } });
const tag = (id: string): Tag => ({ id, name: `K-TAG ${id}`, type: 'K_TAG', accessoryId: `ACC-${id}`, createdAt: 0 } as Tag);
// A posição fica no veículo (promovida da tag/rastreador), como no dashboard.
const vehicle = (id: string, tagId: string | undefined, ageMs: number | null, extra: Partial<Vehicle> = {}): Vehicle => ({
  id, plate: id.toUpperCase().padEnd(7, '0'), model: 'Fiat Mobi', tagId, clientId: 'c1', companyId: 'e1', status: 'active', createdAt: 0,
  ...position(ageMs), ...extra,
} as Vehicle);
const client = { id: 'c1', name: 'João da Silva' } as Client;
const company = { id: 'e1', name: 'Regional Natal' } as Company;
const treatment = (vehicleId: string, extra: Partial<GuardianTreatment> = {}): GuardianTreatment => ({
  id: `t-${vehicleId}`, vehicleId, vehiclePlate: vehicleId.toUpperCase(), vehicleModel: null, tagId: null, trackerId: null, clientId: null,
  clientName: null, companyId: null, companyName: null, status: 'pending', cause: null,
  actions: { smsSent: false, maintenanceDone: false, contact: 'not_tried' }, contactPhone: null, notes: '', assignedTo: null, assignedToName: null,
  outageSince: null, openedAt: NOW - HOUR, resolvedAt: null, createdBy: null, createdByName: null, updatedAt: NOW, ...extra,
});

const fleet = [
  ['a', 3 * MIN], ['b', 30 * HOUR], ['c', 40 * HOUR], ['d', 2 * DAY + HOUR], ['e', 5 * DAY], ['f', 9 * DAY], ['g', 20 * DAY], ['h', null],
] as const;
const build = (treatments: GuardianTreatment[] = [], thresholds = [3, 7, 15]) => buildGuardianRows(
  fleet.map(([id, age]) => vehicle(id, `t${id}`, age)), fleet.map(([id]) => tag(`t${id}`)), [client], [company], treatments, thresholds, NOW,
);
const byPlate = (rows: ReturnType<typeof build>, id: string) => rows.find(row => row.vehicle.id === id)!;

describe('faixas', () => {
  it('particiona a base: recentes, atrasadas, 36 h a 3 dias, alertas e nunca', () => {
    const rows = build();
    expect(byPlate(rows, 'a').band.id).toBe('recent');
    expect(byPlate(rows, 'b').band.id).toBe('delayed');
    expect(byPlate(rows, 'c').band.id).toBe('early');
    expect(byPlate(rows, 'd').band.id).toBe('early');
    expect(byPlate(rows, 'e').band.id).toBe('alert-3');
    expect(byPlate(rows, 'f').band.id).toBe('alert-7');
    expect(byPlate(rows, 'g').band.id).toBe('alert-15');
    expect(byPlate(rows, 'h').band.id).toBe('never');
    const stats = guardianStats(rows, [3, 7, 15]);
    expect(stats.bands.reduce((sum, item) => sum + item.count, 0)).toBe(rows.length);
  });

  it('rotula as faixas pelos limites configurados e normaliza entradas inválidas', () => {
    expect(buildBands([3, 7, 15]).filter(band => band.kind === 'alert').map(band => band.label)).toEqual(['3 a 6 dias', '7 a 14 dias', '15 dias ou mais']);
    expect(buildBands([1, 2]).filter(band => band.kind === 'alert').map(band => band.label)).toEqual(['1 dia', '2 dias ou mais']);
    expect(normalizeThresholds([15, 3, 3, 0, -1, 'x'])).toEqual([3, 15]);
    expect(normalizeThresholds([])).toEqual([3, 7, 15]);
    expect(parseThresholds('2; 5, 10 5')).toEqual([2, 5, 10]);
  });

  it('o piso de 36 h é exato: 35 h 59 min não é offline, 36 h é', () => {
    const rows = buildGuardianRows(
      [vehicle('vx', 'x', 36 * HOUR - MIN), vehicle('vy', 'y', 36 * HOUR)], [tag('x'), tag('y')], [], [], [], [3, 7, 15], NOW,
    );
    expect(rows.find(row => row.vehicle.id === 'vx')!.offline).toBe(false);
    expect(rows.find(row => row.vehicle.id === 'vy')!.offline).toBe(true);
  });
});

describe('linhas', () => {
  it('ordena nunca comunicou primeiro e depois quem está calado há mais tempo', () => {
    expect(build().map(row => row.vehicle.id)).toEqual(['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a']);
  });

  it('ignora veículo sem equipamento e veículo roubado; inclui quem só tem rastreador', () => {
    const rows = buildGuardianRows(
      [vehicle('v1', 't1', DAY), vehicle('v2', 't2', DAY, { status: 'stolen' }), vehicle('v3', undefined, DAY), vehicle('v4', undefined, DAY, { trackerId: 'trk-1' })],
      [tag('t1'), tag('t2')], [], [], [], [3], NOW,
    );
    expect(rows.map(row => [row.vehicle.id, row.equipment]).sort()).toEqual([['v1', 'tag'], ['v4', 'tracker']]);
  });

  it('lê timestamp em ms ou ISO e trata ausente, zero e lixo como nunca', () => {
    expect(lastSeenOf({ lastPosition: { timestamp: NOW } })).toBe(NOW);
    expect(lastSeenOf({ lastPosition: { timestamp: new Date(NOW).toISOString() } })).toBe(NOW);
    expect(lastSeenOf({})).toBeNull();
    expect(lastSeenOf({ lastPosition: { timestamp: 0 } })).toBeNull();
    expect(lastSeenOf({ lastPosition: { timestamp: 'abc' } })).toBeNull();
  });

  it('usa a leitura mais nova entre o veículo e a própria tag', () => {
    expect(lastSeenOf({ lastPosition: { timestamp: NOW - 5 * DAY } }, { lastPosition: { timestamp: NOW - HOUR } })).toBe(NOW - HOUR);
    expect(lastSeenOf({ lastPosition: { timestamp: NOW - HOUR } }, { lastPosition: { timestamp: NOW - 5 * DAY } })).toBe(NOW - HOUR);
    expect(lastSeenOf({}, { lastPosition: { timestamp: NOW - HOUR } })).toBe(NOW - HOUR);
  });

  it('data no futuro (relógio adiantado) conta como comunicando agora', () => {
    const rows = buildGuardianRows([vehicle('v1', 't1', -5 * MIN)], [tag('t1')], [], [], [], [3], NOW);
    expect(rows[0].ageMs).toBe(0);
    expect(rows[0].offline).toBe(false);
  });
});

describe('situação da ficha e filas', () => {
  const treatments = [
    treatment('e', { status: 'contacting' }),
    treatment('a', { status: 'pending' }),
    treatment('g', { status: 'resolved', resolvedAt: NOW - 2 * DAY }),
    treatment('f', { status: 'resolved', resolvedAt: NOW - 20 * DAY }),
  ];

  it('classifica sem tratativa, em tratativa, análise pendente e em dia', () => {
    const rows = build(treatments);
    expect(byPlate(rows, 'e').state).toBe('in_treatment');
    expect(byPlate(rows, 'a').state).toBe('pending_review');
    expect(byPlate(rows, 'b').state).toBe('ok');
    expect(byPlate(rows, 'g').state).toBe('untreated');
    expect(byPlate(rows, 'h').state).toBe('untreated');
  });

  it('prefere a ficha aberta à resolvida do mesmo veículo', () => {
    const rows = build([treatment('e', { id: 'old', status: 'resolved', resolvedAt: NOW - DAY, openedAt: NOW - 9 * DAY }), treatment('e', { id: 'open', status: 'pending' })]);
    expect(byPlate(rows, 'e').treatment?.id).toBe('open');
  });

  it('novo hoje: cruzou 36 h nas últimas 24 h e ainda sem ficha', () => {
    const rows = build();
    // d (49 h) e c (40 h) cruzaram as 36 h há menos de 24 h; e (5 dias) já estava offline antes.
    expect(rows.filter(row => row.newToday).map(row => row.vehicle.id)).toEqual(['d', 'c']);
  });

  it('monta as filas e a ficha aberta tira o veículo de "sem tratativa" e de "novo hoje"', () => {
    const rows = build([treatment('c', { status: 'contacting' }), ...treatments]);
    const queues = buildQueues(rows, [...treatments], NOW);
    expect(queues.newToday.map(row => row.vehicle.id)).toEqual(['d']);
    expect(queues.untreated.map(row => row.vehicle.id)).toEqual(['h', 'g', 'f', 'd']);
    expect(queues.inTreatment.map(row => row.vehicle.id)).toEqual(['e', 'c']);
    expect(queues.pendingReview.map(row => row.vehicle.id)).toEqual(['a']);
    expect(queues.reconnected.map(item => item.vehicleId)).toEqual(['g']);
  });

  it('estatísticas e filtros de visão', () => {
    const rows = build(treatments);
    const stats = guardianStats(rows, [3, 7, 15]);
    expect(stats).toMatchObject({ total: 8, offline: 6, never: 1, inTreatment: 1, pendingReview: 1 });
    expect(stats.untreated).toBe(5); // c, d, f, g, h: só o e tem ficha aberta
    expect(stats.offlinePercent).toBeCloseTo(75);
    expect(rows.filter(row => matchesView(row, 'offline')).length).toBe(6);
    expect(rows.filter(row => matchesView(row, 'untreated')).length).toBe(5);
    expect(rows.filter(row => matchesView(row, 'never')).length).toBe(1);
    expect(rows.filter(row => matchesView(row, 'band:alert-7')).map(row => row.vehicle.id)).toEqual(['f']);
    expect(guardianStats([], [3]).offlinePercent).toBe(0);
  });
});

describe('busca e rótulos', () => {
  const rows = build();
  it('acha por placa em qualquer grafia, sem acento e por cliente/empresa', () => {
    const first = rows[0];
    expect(matchesSearch(first, first.vehicle.plate.toLowerCase().replace(/(...)(.*)/, '$1-$2'))).toBe(true);
    expect(matchesSearch(first, 'joao')).toBe(true);
    expect(matchesSearch(first, 'regional natal')).toBe(true);
    expect(matchesSearch(first, 'zzz')).toBe(false);
    expect(matchesSearch(first, '   ')).toBe(true);
  });

  it('rotula o tempo sem comunicar', () => {
    expect(silenceLabel(byPlate(rows, 'a'))).toBe('3 min');
    expect(silenceLabel(byPlate(rows, 'b'))).toBe('30 h');
    expect(silenceLabel(byPlate(rows, 'e'))).toBe('5 dias');
    expect(silenceLabel(byPlate(rows, 'h'))).toBe('Nunca');
    expect(outageLabel(byPlate(rows, 'd'))).toBe('2 dias e 1 h');
    expect(outageLabel(byPlate(rows, 'c'))).toBe('1 dia e 16 h');
    expect(outageLabel(byPlate(rows, 'h'))).toBe('Nunca comunicou');
  });

  it('exporta uma linha por tag com a situação em português', () => {
    const exported = guardianExportRows(rows, row => (row.offline ? 'Offline' : 'Em dia'), NOW);
    expect(exported).toHaveLength(8);
    expect(exported[0]).toMatchObject({ Placa: rows[0].vehicle.plate, 'Última comunicação': 'Nunca', 'Tempo sem comunicar': 'Nunca comunicou', Situação: 'Offline' });
    expect(Object.keys(exported[0])).toContain('Dias sem comunicar');
  });
});

describe('kanban da central de tratativas', () => {
  const treatments = [
    treatment('e', { status: 'contacting' }), treatment('c', { status: 'awaiting_client' }), treatment('a', { status: 'pending' }),
    treatment('g', { status: 'resolved', resolvedAt: NOW - 2 * DAY }), treatment('f', { status: 'resolved', resolvedAt: NOW - 20 * DAY }),
    treatment('b', { status: 'resolved', resolvedAt: NOW - DAY }),
  ];
  const columns = buildKanban(build(treatments), treatments, NOW);
  const ids = (id: string) => columns.find(column => column.id === id)!.rows.map(row => row.vehicle.id);

  it('espalha cada veículo em exatamente uma coluna, na ordem do processo', () => {
    expect(columns.map(column => column.id)).toEqual(['untreated', 'pending', 'contacting', 'awaiting_client', 'scheduled', 'no_contact', 'review', 'resolved']);
    expect(ids('untreated')).toEqual(['h', 'g', 'f', 'd']);
    expect(ids('contacting')).toEqual(['e']);
    expect(ids('awaiting_client')).toEqual(['c']);
    expect(ids('review')).toEqual(['a']); // ficha aberta, mas a tag já voltou
    expect(ids('pending')).toEqual([]);
    const placed = columns.flatMap(column => column.rows.map(row => row.vehicle.id));
    expect(new Set(placed).size).toBe(placed.length);
  });

  it('resolvidos: só dos últimos 7 dias e só quem está online; o offline já está em Sem tratativa', () => {
    expect(columns.find(column => column.id === 'resolved')!.resolved!.map(item => item.vehicleId)).toEqual(['b']);
    expect(ids('untreated')).toContain('g'); // g tem ficha resolvida há 2 dias, mas voltou a precisar de atenção
  });

  it('regras de movimento entre colunas', () => {
    expect(kanbanMove('untreated', 'contacting')).toEqual({ kind: 'open', status: 'contacting' });
    expect(kanbanMove('contacting', 'scheduled')).toEqual({ kind: 'status', status: 'scheduled' });
    expect(kanbanMove('contacting', 'resolved')).toEqual({ kind: 'status', status: 'resolved' });
    expect(kanbanMove('contacting', 'resolved', { offline: true })).toBeNull(); // ainda offline: voltaria para Sem tratativa
    expect(kanbanMove('contacting', 'scheduled', { offline: true })).toEqual({ kind: 'status', status: 'scheduled' });
    expect(kanbanMove('review', 'resolved')).toEqual({ kind: 'confirm' });
    expect(kanbanMove('review', 'contacting')).toBeNull(); // já voltou a comunicar: só confirmar a reconexão
    expect(kanbanMove('resolved', 'pending')).toEqual({ kind: 'reopen', status: 'pending' });
    expect(kanbanMove('untreated', 'resolved')).toBeNull();
    expect(kanbanMove('contacting', 'untreated')).toBeNull();
    expect(kanbanMove('contacting', 'review')).toBeNull();
    expect(kanbanMove('contacting', 'contacting')).toBeNull();
  });
});
