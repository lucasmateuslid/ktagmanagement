import { describe, expect, it } from 'vitest';
import {
  aggregateHeatmap, analyzeInterestPoints, areaLabel, estimateAreaFromAddress, formatDuration, metersBetween,
  neighborhoodFromRaw, neighborhoodOf, parseIncidentFilters, recoveryDurationMs, selectRecentRoutePoints,
  summarizeIncidents, type SecurityIncident,
} from '@ktag/shared';

const DAY = 86_400_000;
const HOUR = 3_600_000;

const incident = (overrides: Partial<SecurityIncident> = {}): SecurityIncident => ({
  id: 'i1', vehicleId: 'v1', vehiclePlate: 'ABC1D23', vehicleModel: 'Fiat Mobi', clientId: null, clientName: null,
  companyId: 'c1', companyName: 'Filial Natal', source: 'manual', tagId: null, hasTracker: false, hasTag: false,
  type: 'robbery', status: 'open', timestamp: Date.UTC(2026, 9, 1), createdAt: 0, updatedAt: 0,
  occurrenceLocation: { lat: -5.79, lon: -35.2, address: 'Rua A, 10 - Potengi, Natal - RN, 59000-000', neighborhood: 'Potengi', city: 'Natal' },
  location: null, policeReport: null, notes: null, stolenValue: 10_000, recoveredValue: null, valueSource: 'manual',
  recoveredAt: null, lostAt: null, cancelledAt: null, cancellationReason: null, lastAnalyzedAt: null,
  interestPointCount: 0, createdByName: null, ...overrides,
});

describe('endereço e bairro', () => {
  it('extrai bairro e cidade de endereços no formato Google', () => {
    expect(areaLabel('Rua A, 10 - Potengi, Natal - RN, 59000-000')).toBe('Potengi, Natal');
    expect(areaLabel('')).toBe('Sem endereço');
  });

  it('não confunde cidade/estado com bairro e ignora texto sentinela', () => {
    expect(estimateAreaFromAddress('Rua X, 123, Fortaleza, Ceará')).toEqual({});
    expect(estimateAreaFromAddress('Última posição conhecida')).toEqual({});
    expect(estimateAreaFromAddress('-5.79, -35.2')).toEqual({});
  });

  it('lê payloads crus do Google e do Nominatim', () => {
    expect(neighborhoodFromRaw({ address_components: [
      { types: ['sublocality_level_1'], long_name: 'Potengi' },
      { types: ['administrative_area_level_2'], long_name: 'Natal' },
      { types: ['administrative_area_level_1'], short_name: 'RN' },
    ] })).toEqual({ neighborhood: 'Potengi', city: 'Natal', state: 'RN' });
    expect(neighborhoodFromRaw({ address: { suburb: 'Lagoa Azul', city: 'Natal', state: 'Rio Grande do Norte' } }))
      .toEqual({ neighborhood: 'Lagoa Azul', city: 'Natal', state: 'Rio Grande do Norte' });
  });

  it('prioriza o bairro estruturado da ocorrência', () => {
    expect(neighborhoodOf(incident())).toBe('Potengi, Natal');
    expect(neighborhoodOf(incident({ occurrenceLocation: null }))).toBeNull();
  });
});

describe('tempo de recuperação', () => {
  it('só conta recuperações coerentes', () => {
    const start = Date.UTC(2026, 9, 1);
    expect(recoveryDurationMs(incident({ status: 'recovered', timestamp: start, recoveredAt: start + 3 * DAY }))).toBe(3 * DAY);
    expect(recoveryDurationMs(incident({ status: 'recovered', timestamp: start, recoveredAt: start - 1 }))).toBeNull();
    expect(recoveryDurationMs(incident({ status: 'recovered', timestamp: start, recoveredAt: start + 800 * DAY }))).toBeNull();
    expect(recoveryDurationMs(incident({ status: 'open' }))).toBeNull();
  });

  it('formata durações', () => {
    expect(formatDuration(30_000)).toBe('< 1 min');
    expect(formatDuration(95 * 60_000)).toBe('1 h 35 min');
    expect(formatDuration(3 * DAY + 12 * HOUR)).toBe('3 d 12 h');
    expect(formatDuration(null)).toBe('—');
  });
});

describe('summarizeIncidents', () => {
  const start = Date.UTC(2026, 9, 1);
  const records = [
    incident({ id: 'a', status: 'open' }),
    incident({ id: 'b', status: 'recovered', timestamp: start, recoveredAt: start + DAY, stolenValue: 20_000, recoveredValue: 20_000, type: 'theft' }),
    incident({ id: 'c', status: 'lost', stolenValue: 30_000, companyId: 'c2', companyName: 'Filial Mossoró' }),
    incident({ id: 'd', status: 'cancelled', stolenValue: 999_999 }),
  ];
  const context = { companies: [{ id: 'c1', name: 'Filial Natal' }, { id: 'c2', name: 'Filial Mossoró' }] };

  it('exclui cancelados de todas as contas e calcula taxas', () => {
    const summary = summarizeIncidents(records, context);
    expect(summary.total).toBe(3);
    expect(summary.cancelled).toBe(1);
    expect(summary.kpis.open).toEqual({ count: 1, value: 10_000 });
    expect(summary.kpis.recovered.count).toBe(1);
    expect(summary.kpis.lost).toEqual({ count: 1, value: 30_000 });
    expect(summary.kpis.recoveryRateByCount).toBe(50);
    expect(summary.kpis.recoveryRateByValue).toBe(40);
    expect(summary.recovery.meanMs).toBe(DAY);
    expect(summary.byCompany.map(company => company.label)).toEqual(['Filial Natal', 'Filial Mossoró']);
  });

  it('aplica filtros de tipo, status e período', () => {
    expect(summarizeIncidents(records, context, { type: 'theft' }).total).toBe(1);
    expect(summarizeIncidents(records, context, { status: 'lost' }).total).toBe(1);
    expect(summarizeIncidents(records, context, { from: start + 10 * DAY }).total).toBe(0);
  });
});

describe('mapa de calor', () => {
  it('agrupa registros do mesmo quarteirão e conta os sem localização', () => {
    const records = [
      incident({ id: 'a' }),
      incident({ id: 'b', occurrenceLocation: { lat: -5.7901, lon: -35.2001, address: 'Rua B, 5 - Potengi, Natal - RN' } }),
      incident({ id: 'c', occurrenceLocation: { lat: -6.1, lon: -36.1, address: 'Mossoró' } }),
      incident({ id: 'd', occurrenceLocation: null, location: null }),
      incident({ id: 'e', status: 'cancelled' }),
    ];
    const result = aggregateHeatmap(records);
    expect(result.total).toBe(3);
    expect(result.withoutLocation).toBe(1);
    expect(result.points[0].count).toBe(2);
    expect(result.points[0].incidentIds).toEqual(['a', 'b']);
    expect(result.areas[0]).toEqual({ label: 'Potengi, Natal', count: 2 });
  });

  it('interpreta filtros da query em fuso -03:00', () => {
    const filters = parseIncidentFilters({ from: '2026-10-01', to: '2026-10-01', type: 'robbery', status: 'bogus' });
    expect(filters.from).toBe(Date.parse('2026-10-01T00:00:00.000-03:00'));
    expect(filters.to).toBe(Date.parse('2026-10-01T23:59:59.999-03:00'));
    expect(filters.type).toBe('robbery');
    expect(filters.status).toBeUndefined();
  });
});

describe('inteligência de recuperação', () => {
  const t0 = Date.UTC(2026, 9, 10, 12);
  const at = (minutes: number, lat = -5.79, lon = -35.2) => ({ lat, lon, timestamp: t0 + minutes * 60_000 });

  it('calcula distância em metros', () => {
    expect(metersBetween({ lat: -5.79, lon: -35.2 }, { lat: -5.79, lon: -35.2 })).toBe(0);
    expect(Math.round(metersBetween({ lat: 0, lon: 0 }, { lat: 0, lon: 0.001 }))).toBeGreaterThan(100);
  });

  it('detecta permanência de 15 minutos ou mais', () => {
    const route = [at(0), at(10), at(20), at(30), at(300, -5.9, -35.3)];
    const points = analyzeInterestPoints(route);
    expect(points).toHaveLength(1);
    expect(points[0].totalDwellMs).toBe(30 * 60_000);
    expect(points[0].radiusMeters).toBe(75);
    expect(points[0].pointCount).toBe(4);
  });

  it('detecta recorrência (2 visitas) mesmo com permanência curta', () => {
    const route = [at(0), at(5), at(120, -5.9, -35.3), at(240), at(245)];
    const points = analyzeInterestPoints(route);
    const first = points.find(point => Math.abs(point.lat - -5.79) < 0.001)!;
    expect(first.visitCount).toBe(2);
  });

  it('ignora passagens isoladas e pontos inválidos', () => {
    const route = [at(0), at(60, -5.8, -35.21), at(120, -5.81, -35.22), { lat: 0, lon: 0, timestamp: t0 }, { lat: 200, lon: 0, timestamp: t0 }];
    expect(analyzeInterestPoints(route)).toEqual([]);
  });

  it('seleciona as últimas posições distintas', () => {
    const route = [at(0), at(1), at(2, -5.8), at(3, -5.81)];
    const recent = selectRecentRoutePoints(route, 2);
    expect(recent.map(point => point.timestamp)).toEqual([t0 + 3 * 60_000, t0 + 2 * 60_000]);
  });
});
