import assert from 'node:assert/strict';
import test from 'node:test';
import type { SchedulingSchedule, SchedulingTechnician } from '@ktag/shared';
import {
  HttpError, clampSalesDays, commitRefusalCode, daysInclusive, formatOsNumber, isClockTime, isIsoDate, listDates, parseDuration, parseResource,
  parseScope, salesStatus, sanitizeOsPrefix, schedulesForScope, techniciansForScope, toScheduleView,
} from './schedulingRules';

const tech = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: id, active: true, ...extra }) as SchedulingTechnician;

test('datas e horas são validadas de verdade (31/02 não existe)', () => {
  assert.equal(isIsoDate('2026-11-24'), true);
  assert.equal(isIsoDate('2026-02-31'), false);
  assert.equal(isIsoDate('24/11/2026'), false);
  assert.equal(isIsoDate(20261124), false);
  assert.equal(isClockTime('09:05'), true);
  assert.equal(isClockTime('24:00'), false);
  assert.equal(isClockTime('9:00'), false);
  assert.equal(daysInclusive('2026-11-01', '2026-12-01'), 31);
  assert.deepEqual(listDates('2026-11-29', 3), ['2026-11-29', '2026-11-30', '2026-12-01']);
});

test('duração e escopo: aceitam vazio, rejeitam valores fora do limite', () => {
  assert.equal(parseDuration(undefined), undefined);
  assert.equal(parseDuration('90'), 90);
  assert.throws(() => parseDuration('4'), HttpError);
  assert.throws(() => parseDuration('abc'), HttpError);
  assert.equal(parseScope(undefined), 'home');
  assert.equal(parseScope('managed'), 'managed');
  assert.throws(() => parseScope('todos'), HttpError);
});

test('recurso: id simples, par gestora/membro e id composto', () => {
  assert.deepEqual(parseResource('t1', undefined), { technicianId: 't1', resourceId: 't1' });
  assert.deepEqual(parseResource('g1', 'm1'), { technicianId: 'g1', managedTechnicianId: 'm1', resourceId: 'manager:g1:m1' });
  assert.deepEqual(parseResource('manager:g1:m1', undefined), { technicianId: 'g1', managedTechnicianId: 'm1', resourceId: 'manager:g1:m1' });
  assert.throws(() => parseResource('manager:g1:m1', 'outro'), HttpError);
  assert.throws(() => parseResource('a/b', undefined), HttpError);
  assert.throws(() => parseResource(undefined, undefined), HttpError);
});

test('escopo de técnicos: domicílio, ponto fixo e gestoras', () => {
  const list = [
    tech('sem-tipo'), tech('dom', { serviceLocationType: 'Domicílio' }), tech('fixo', { serviceLocationType: 'Ponto Fixo' }),
    tech('ambos', { serviceLocationType: 'Ambos' }), tech('loja', { providerType: 'EQUIPMENT_COMPANY' }),
    tech('g1', { providerType: 'MANAGEMENT_COMPANY' }), tech('g2', { providerType: 'MANAGEMENT_COMPANY' }),
  ];
  assert.deepEqual(techniciansForScope(list, 'home').map(item => item.id), ['sem-tipo', 'dom', 'ambos', 'g1', 'g2']);
  assert.deepEqual(techniciansForScope(list, 'fixed').map(item => item.id), ['fixo', 'ambos', 'loja']);
  assert.deepEqual(techniciansForScope(list, 'managed').map(item => item.id), ['g1', 'g2']);
  assert.deepEqual(techniciansForScope(list, 'managed', 'g2').map(item => item.id), ['g2']);
});

test('serviços do escopo: atribuídos ao recurso e, no domicílio, os sem técnico', () => {
  const scoped = [tech('a')];
  const schedules: SchedulingSchedule[] = [
    { id: '1', status: 'Confirmada', technicianId: 'a' }, { id: '2', status: 'Confirmada', technicianId: 'b' },
    { id: '3', status: 'Solicitada' }, { id: '4', status: 'Solicitada', isRemoteLocation: false },
  ];
  assert.deepEqual(schedulesForScope(schedules, scoped, 'home').map(item => item.id), ['1', '3']);
  assert.deepEqual(schedulesForScope(schedules, scoped, 'fixed').map(item => item.id), ['1']);
});

test('visão do serviço não vaza histórico nem dados fora da lista', () => {
  const view = toScheduleView('s1', { status: 'Confirmada', history: [{ x: 1 }], clientPhone: '8199', checklist: [], confirmedDate: '2026-11-24' });
  assert.deepEqual(Object.keys(view).sort(), ['confirmedDate', 'id', 'status']);
});

test('número da OS: prefixo saneado e formato OS:PREFIXO/dd/mm/aa-NNNN', () => {
  assert.equal(sanitizeOsPrefix('ab-12 /x'), 'AB12X');
  assert.equal(sanitizeOsPrefix(undefined), 'GEN');
  assert.equal(sanitizeOsPrefix('%%%'), 'GEN');
  assert.equal(formatOsNumber('KT', '2026-11-24', 7), 'OS:KT/24/11/26-0007');
  assert.equal(formatOsNumber('KT', '2026-01-02', 12345), 'OS:KT/02/01/26-12345');
});

test('recusa da reserva: vaga tomada x regra que exige sobrescrita', () => {
  assert.equal(commitRefusalCode({ reasons: ['Conflito com outro serviço no mesmo horário'] }), 'SLOT_TAKEN');
  assert.equal(commitRefusalCode({ reasons: ['Sem vaga na janela'] }), 'SLOT_TAKEN');
  assert.equal(commitRefusalCode({ reasons: ['A janela Almoço não aceita agendamentos'] }), 'OPERATIONAL_OVERRIDE_REQUIRED');
});

test('vendas: status por vaga e limite de dias pela configuração', () => {
  assert.equal(salesStatus(0, 0), 'FULL');
  assert.equal(salesStatus(1, 0), 'LOW');
  assert.equal(salesStatus(3, 0), 'AVAILABLE');
  assert.equal(salesStatus(2, 2), 'CONDITIONAL');
  assert.equal(clampSalesDays(undefined, { nextAvailabilityDays: 30 }), 14);
  assert.equal(clampSalesDays(50, { nextAvailabilityDays: 10 }), 10);
  assert.equal(clampSalesDays(500, { nextAvailabilityDays: 90 }), 60);
  assert.throws(() => clampSalesDays(0, { nextAvailabilityDays: 30 }), HttpError);
});
