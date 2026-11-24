import { describe, expect, it } from 'vitest';
import { firstInvalidStep, isValidPlate, validateScheduleRequest, validateStep, ScheduleRequestValues } from './scheduleRequestForm';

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
