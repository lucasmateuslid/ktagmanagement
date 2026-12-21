import { describe, expect, it } from 'vitest';
import { DEFAULT_OPERATIONAL_WINDOWS, type ResourceAvailability } from '@ktag/shared';
import {
  availableLabel, buildScheduleTimes, endTimeFrom, firstInvalidStep, fixedPointWindowOptions, isValidPlate, isWindowStillAvailable, localOsNumber,
  osPrefix, parseOsNumber, salesWindowOptions, validateScheduleRequest, validateStep, ScheduleRequestValues,
} from './scheduleRequestForm';

const ok: ScheduleRequestValues = {
  vehiclePlate: 'ABC1D23', vehicleModel: 'Fiat Strada', clientName: 'Ana', clientPhone: '84988880001',
  deviceType: 'Rastreador', serviceType: 'Instalação', needsInspection: false, paymentOnSite: true,
  place: 'volante', technicianId: '', locationAddress: 'Rua A, 10', preferredDate: '2026-11-30', preferredTime: '09:00',
};
const ctx = { requiresClientName: false, isEditing: false, today: new Date(2026, 10, 24) };

describe('formulário de solicitação', () => {
  it('aceita dados completos', () => expect(validateScheduleRequest(ok, ctx)).toEqual({}));

  it('valida placa antiga e Mercosul', () => {
    expect(isValidPlate('ABC1234')).toBe(true);
    expect(isValidPlate('ABC1D23')).toBe(true);
    expect(isValidPlate('AB12345')).toBe(false);
    expect(validateScheduleRequest({ ...ok, vehiclePlate: 'AB1' }, ctx).vehiclePlate).toMatch(/inválida/);
    expect(validateScheduleRequest({ ...ok, vehiclePlate: '' }, ctx).vehiclePlate).toMatch(/Informe/);
  });

  it('exige cliente só quando a empresa não tem SGA', () => {
    expect(validateScheduleRequest({ ...ok, clientName: '' }, ctx).clientName).toBeUndefined();
    expect(validateScheduleRequest({ ...ok, clientName: '' }, { ...ctx, requiresClientName: true }).clientName).toBeDefined();
  });

  it('valida telefone, dispositivo e respostas sim/não', () => {
    const e = validateScheduleRequest({ ...ok, clientPhone: '123', deviceType: undefined, needsInspection: undefined, paymentOnSite: undefined }, ctx);
    expect(Object.keys(e).sort()).toEqual(['clientPhone', 'deviceType', 'needsInspection', 'paymentOnSite']);
  });

  it('local volante exige endereço; ponto fixo exige técnico', () => {
    expect(validateScheduleRequest({ ...ok, locationAddress: ' ' }, ctx).locationAddress).toBeDefined();
    expect(validateScheduleRequest({ ...ok, place: 'ponto_fixo', locationAddress: '' }, ctx)).toEqual({ technicianId: expect.any(String) });
    expect(validateScheduleRequest({ ...ok, place: null }, ctx).place).toBeDefined();
  });

  it('rejeita data passada só ao criar e hora inválida', () => {
    expect(validateScheduleRequest({ ...ok, preferredDate: '2026-11-23' }, ctx).preferredDate).toMatch(/passado/);
    expect(validateScheduleRequest({ ...ok, preferredDate: '2026-11-23' }, { ...ctx, isEditing: true }).preferredDate).toBeUndefined();
    expect(validateScheduleRequest({ ...ok, preferredDate: '31/11/2026' }, ctx).preferredDate).toBe('Data inválida.');
    expect(validateScheduleRequest({ ...ok, preferredTime: '25:00' }, ctx).preferredTime).toBe('Horário inválido.');
    expect(validateScheduleRequest({ ...ok, preferredDate: '2026-11-24' }, ctx).preferredDate).toBeUndefined();
  });

  it('valida por passo e encontra o primeiro passo com erro', () => {
    const bad = { ...ok, vehicleModel: '', preferredTime: '' };
    expect(Object.keys(validateStep(1, bad, ctx))).toEqual(['vehicleModel']);
    expect(Object.keys(validateStep(2, bad, ctx))).toEqual([]);
    expect(firstInvalidStep(validateScheduleRequest(bad, ctx))).toBe(1);
    expect(firstInvalidStep({})).toBeNull();
  });
});

describe('escolha de janela', () => {
  const windowCtx = { ...ctx, windowMode: true };

  it('em modo janela exige a janela escolhida em vez do horário livre', () => {
    expect(validateScheduleRequest({ ...ok, preferredTime: '', windowCode: undefined }, windowCtx).preferredTime).toBe('Escolha uma janela com vaga.');
    expect(validateScheduleRequest({ ...ok, preferredTime: '09:00', windowCode: undefined }, windowCtx).preferredTime).toBeDefined();
    expect(validateScheduleRequest({ ...ok, preferredTime: '09:00', windowCode: 'M2' }, windowCtx)).toEqual({});
  });

  it('sem modo janela (API fora ou edição) mantém o horário livre', () => {
    expect(validateScheduleRequest({ ...ok, preferredTime: '' }, ctx).preferredTime).toBe('Informe o horário.');
    expect(validateScheduleRequest({ ...ok, preferredTime: '09:00', windowCode: undefined }, { ...ctx, windowMode: false })).toEqual({});
  });

  it('não cobra janela enquanto o local não foi escolhido', () => {
    const e = validateScheduleRequest({ ...ok, place: null, preferredTime: '' }, windowCtx);
    expect(e.place).toBeDefined();
    expect(e.preferredTime).toBeUndefined();
  });

  it('janelas de vendas: lotadas ficam desabilitadas e rotuladas', () => {
    const [free, full] = salesWindowOptions([
      { code: 'M1', name: 'M1', startTime: '08:00', endTime: '09:00', available: 2, status: 'AVAILABLE' },
      { code: 'M2', name: 'M2', startTime: '09:00', endTime: '10:00', available: 0, status: 'FULL' },
    ]);
    expect(free).toMatchObject({ disabled: false, available: 2 });
    expect(availableLabel(free)).toBe('2 vagas');
    expect(full).toMatchObject({ disabled: true, reason: 'Lotada' });
    expect(availableLabel(full)).toBe('Lotada');
    expect(isWindowStillAvailable([free, full], 'M1')).toBe(true);
    expect(isWindowStillAvailable([free, full], 'M2')).toBe(false);
    expect(isWindowStillAvailable([free, full], undefined)).toBe(false);
    expect(salesWindowOptions(undefined)).toEqual([]);
  });

  it('janelas do ponto fixo: só as bookáveis da empresa, livres conforme os intervalos do técnico', () => {
    const resource: ResourceAvailability = {
      technicianId: 't', technicianName: 'T', working: true, serviceCount: 0, remainingCapacity: 2, conflicts: [],
      availableIntervals: [
        { start: '09:00', end: '10:00', windowCode: 'M2', risk: 'VIABLE' },
        { start: '10:00', end: '11:00', windowCode: 'M3', risk: 'UNFEASIBLE' },
      ],
    };
    const options = fixedPointWindowOptions(resource, DEFAULT_OPERATIONAL_WINDOWS);
    expect(options.map(item => item.code)).toEqual(['M1', 'M2', 'M3', 'M4', 'T1', 'T2', 'T3', 'T4', 'EN1', 'EN2']);
    expect(options.find(item => item.code === 'M2')).toMatchObject({ disabled: false, startTime: '09:00', available: 1 });
    expect(options.find(item => item.code === 'M3')).toMatchObject({ disabled: true, reason: 'Lotada' });
    expect(options.find(item => item.code === 'EN1')?.extra).toBe(true);
  });

  it('técnico fora da escala deixa tudo desabilitado com o motivo', () => {
    const off: ResourceAvailability = { technicianId: 't', technicianName: 'T', working: false, serviceCount: 0, remainingCapacity: 0, availableIntervals: [], conflicts: ['Férias'] };
    expect(fixedPointWindowOptions(off, DEFAULT_OPERATIONAL_WINDOWS).every(item => item.disabled && item.reason === 'Férias')).toBe(true);
    expect(fixedPointWindowOptions(undefined, DEFAULT_OPERATIONAL_WINDOWS)[0]).toMatchObject({ disabled: true, reason: 'Sem dados' });
  });
});

describe('horários e número da OS', () => {
  it('converte data e hora no fuso da empresa', () => {
    expect(buildScheduleTimes('2026-11-30', '09:00', 60, 'America/Fortaleza')).toEqual({ scheduledStart: '2026-11-30T12:00:00.000Z', scheduledEnd: '2026-11-30T13:00:00.000Z' });
    expect(buildScheduleTimes('2026-11-30', '09:00', 90, 'America/Manaus')).toEqual({ scheduledStart: '2026-11-30T13:00:00.000Z', scheduledEnd: '2026-11-30T14:30:00.000Z' });
    expect(buildScheduleTimes('2026-11-30', '', 60, 'America/Fortaleza')).toBeNull();
    expect(buildScheduleTimes('30/11/2026', '09:00', 60, 'America/Fortaleza')).toBeNull();
    expect(endTimeFrom('09:00', 90)).toBe('10:30');
  });

  it('mantém o formato OS:{prefixo}/dd/mm/aa-NNNN', () => {
    const now = new Date(2026, 10, 25);
    expect(osPrefix('ACME', now)).toBe('OS:ACME/25/11/26-');
    expect(osPrefix(undefined, now)).toBe('OS:GEN/25/11/26-');
    expect(localOsNumber('ACME', now, [])).toBe('OS:ACME/25/11/26-0001');
    expect(localOsNumber('ACME', now, [{ osNumber: 'OS:ACME/25/11/26-0001' }, { osNumber: 'OS:XYZ/25/11/26-0001' }])).toBe('OS:ACME/25/11/26-0002');
  });

  it('aceita as respostas da API de numeração e rejeita lixo', () => {
    expect(parseOsNumber({ osNumber: 'OS:ACME/25/11/26-0007' })).toBe('OS:ACME/25/11/26-0007');
    expect(parseOsNumber('OS:ACME/25/11/26-0007')).toBe('OS:ACME/25/11/26-0007');
    expect(parseOsNumber({})).toBe('');
    expect(parseOsNumber({ osNumber: '12' })).toBe('');
    expect(parseOsNumber(null)).toBe('');
  });
});
