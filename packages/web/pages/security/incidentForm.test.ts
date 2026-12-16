import { describe, expect, it } from 'vitest';
import type { SecurityVehicleLookup } from '@ktag/shared';
import { buildIncidentPayload, defaultLocation, lookupModel, suggestedValueCents, validateIncidentForm, type IncidentFormValues } from './incidentForm';
import { daysSince, matchesSearch, normalizePlateInput, periodStart, toTimestamp, urgencyOf } from './incidentUtils';

const NOW = Date.UTC(2026, 10, 24, 15, 0, 0);

const form = (overrides: Partial<IncidentFormValues> = {}): IncidentFormValues => ({
  plate: 'ABC1D23', manualModel: '', type: 'robbery', date: '2026-11-23', time: '22:00', policeReport: '', notes: '',
  valueCents: 4_641_500, valueTouched: false, location: { lat: -5.79, lon: -35.2, address: 'Rua A' }, ...overrides,
});

const lookup = (overrides: Partial<SecurityVehicleLookup> = {}): SecurityVehicleLookup => ({
  plate: 'ABC1D23', vehicle: null, sga: null, sgaError: null, value: null, openIncident: null, checkedAt: NOW, ...overrides,
});

const vehicle = (extra: object = {}) => ({
  id: 'v1', plate: 'ABC1D23', model: 'Fiat Mobi', status: 'active', clientId: 'c1', clientName: 'Fulano', companyId: null, companyName: null,
  tagId: 't1', hasTag: true, hasTracker: false, fipeValue: 40_000, lastPosition: { lat: -5.8, lon: -35.3, timestamp: NOW - 1000, address: 'Av. B' }, ...extra,
});

describe('validateIncidentForm', () => {
  it('aceita um formulário completo', () => {
    expect(validateIncidentForm(form(), lookup({ vehicle: vehicle() }), NOW)).toEqual({});
  });

  it('exige modelo quando a placa não está no cadastro nem no SGA', () => {
    expect(validateIncidentForm(form(), lookup(), NOW).model).toBeTruthy();
    expect(validateIncidentForm(form({ manualModel: 'Gol 1.0' }), lookup(), NOW).model).toBeUndefined();
  });

  it('bloqueia placa incompleta, valor zero, sem local e data futura', () => {
    const errors = validateIncidentForm(form({ plate: 'ABC', valueCents: 0, location: null, date: '2026-12-31' }), lookup(), NOW);
    expect(errors.plate).toBeTruthy();
    expect(errors.value).toBeTruthy();
    expect(errors.location).toBeTruthy();
    expect(errors.date).toBeTruthy();
  });

  it('impede duplicidade de ocorrência aberta', () => {
    const open = { id: 'i1', type: 'theft' as const, timestamp: NOW };
    expect(validateIncidentForm(form(), lookup({ vehicle: vehicle(), openIncident: open }), NOW).openIncident).toBeTruthy();
  });
});

describe('buildIncidentPayload', () => {
  it('usa o valor sugerido do SGA enquanto o operador não editar', () => {
    const data = lookup({ vehicle: vehicle(), value: { amount: 46_415, source: 'sga' } });
    expect(suggestedValueCents(data)).toBe(4_641_500);
    expect(buildIncidentPayload(form(), data, NOW)).toMatchObject({ vehicleId: 'v1', valueSource: 'sga', stolenValue: 46_415, source: 'ktag', clientName: 'Fulano' });
    expect(buildIncidentPayload(form({ valueTouched: true }), data, NOW).valueSource).toBe('manual');
  });

  it('marca origem SGA quando só o SGA conhece o veículo e envia o modelo informado', () => {
    const sga = { hinovaId: '1', plate: 'ABC1D23', chassis: '', model: 'VW Gol', year: '', color: '', fipeCode: '', fipeValue: 30_000, situation: null, clientName: 'Beltrano', clientPhone: '' };
    const payload = buildIncidentPayload(form(), lookup({ sga }), NOW);
    expect(payload).toMatchObject({ vehicleId: null, source: 'sga', vehicleModel: 'VW Gol', clientName: 'Beltrano' });
    expect(buildIncidentPayload(form({ manualModel: ' Corsa ' }), lookup(), NOW)).toMatchObject({ source: 'manual', vehicleModel: 'Corsa' });
  });

  it('usa a última posição do cadastro como local inicial', () => {
    expect(defaultLocation(lookup({ vehicle: vehicle() }))).toEqual({ lat: -5.8, lon: -35.3, address: 'Av. B' });
    expect(defaultLocation(lookup())).toBeNull();
    expect(lookupModel(lookup({ vehicle: vehicle({ model: '' }), sga: { hinovaId: null, plate: '', chassis: '', model: 'Do SGA', year: '', color: '', fipeCode: '', fipeValue: null, situation: null, clientName: '', clientPhone: '' } }))).toBe('Do SGA');
  });
});

describe('incidentUtils', () => {
  it('normaliza placa digitada', () => expect(normalizePlateInput(' abc-1d23x ')).toBe('ABC1D23'));

  it('calcula dias e urgência', () => {
    expect(daysSince(NOW - 8 * 86_400_000, NOW)).toBe(8);
    expect(urgencyOf({ timestamp: NOW - 8 * 86_400_000 }, NOW)?.label).toBe('Crítico');
    expect(urgencyOf({ timestamp: NOW - 4 * 86_400_000 }, NOW)?.label).toBe('Atenção');
    expect(urgencyOf({ timestamp: NOW - 86_400_000 }, NOW)).toBeNull();
  });

  it('busca ignora acento, hífen e caixa', () => {
    const incident = { vehiclePlate: 'RFZ4J50', vehicleModel: 'Fiat Mobi', clientName: 'JONATHAN MENDES', policeReport: 'BO-77', companyName: null } as any;
    expect(matchesSearch(incident, 'rfz-4j50')).toBe(true);
    expect(matchesSearch(incident, 'jonáthan')).toBe(true);
    expect(matchesSearch(incident, 'bo 77')).toBe(true);
    expect(matchesSearch(incident, 'xyz')).toBe(false);
  });

  it('converte data/hora local e períodos', () => {
    expect(toTimestamp('', '', NOW)).toBe(NOW);
    expect(toTimestamp('2026-11-23', '', NOW)).toBe(new Date('2026-11-23T12:00:00').getTime());
    expect(periodStart('all', NOW)).toBeUndefined();
    expect(periodStart('30d', NOW)).toBe(NOW - 30 * 86_400_000);
  });
});
