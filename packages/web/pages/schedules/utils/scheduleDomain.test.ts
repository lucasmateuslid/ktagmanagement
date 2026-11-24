import { describe, expect, it } from 'vitest';
import type { Schedule, Technician } from '../../../types';
import { applyKanbanMove, canMoveKanban, laneForSchedule } from './scheduleKanban';
import { countQueues, firstName, getDelayState, scheduleMatchesSearch, sortQueue, statusTone } from './scheduleDomain';
import { buildTechnicianWeek } from './technicianWeek';

const base = (over: Partial<Schedule> = {}): Schedule => ({
  id: 'a', requesterId: 'u', requesterName: 'Ana', vehiclePlate: 'AAA0A00', vehicleModel: 'Carro', fipeValue: '0',
  deviceType: 'Rastreador', serviceType: 'Instalação', preferredDate: '2026-11-24', preferredTime: '09:00',
  locationAddress: 'Rua', locationLat: 0, locationLng: 0, status: 'Confirmada', history: [], createdAt: 1000,
  confirmedDate: '2026-11-24', confirmedTime: '09:00', technicianId: 't1', ...over,
});
const at = (h: number, m = 0) => new Date(2026, 10, 24, h, m).getTime();

describe('atraso', () => {
  it('marca atraso só após o horário e fora de atendimento/final', () => {
    expect(getDelayState(base(), at(8, 30))).toMatchObject({ isOverdue: false, minutesToStart: 30 });
    expect(getDelayState(base(), at(9, 40))).toMatchObject({ isOverdue: true, overdueMinutes: 40 });
    expect(getDelayState(base({ status: 'Em andamento' }), at(11)).isOverdue).toBe(false);
    expect(getDelayState(base({ status: 'Concluída' }), at(11)).isOverdue).toBe(false);
    expect(getDelayState(base({ confirmedDate: undefined, confirmedTime: undefined }), at(11)).minutesToStart).toBeNull();
  });
  it('solicitação sem confirmação não conta como atraso', () => {
    expect(getDelayState(base({ status: 'Solicitada' }), at(12)).isOverdue).toBe(false);
  });
});

describe('fila', () => {
  const items = [base({ id: 'novo', createdAt: 3000, confirmedTime: '15:00' }), base({ id: 'velho', createdAt: 1000, confirmedTime: '14:00' }), base({ id: 'atrasado', createdAt: 2000, confirmedTime: '08:00' })];
  it('prioridade coloca atrasados primeiro', () => expect(sortQueue(items, 'priority', at(10)).map(i => i.id)).toEqual(['atrasado', 'velho', 'novo']));
  it('chegada ordena por criação', () => expect(sortQueue(items, 'arrival').map(i => i.id)).toEqual(['velho', 'atrasado', 'novo']));
  it('data ordena por horário', () => expect(sortQueue(items, 'date').map(i => i.id)).toEqual(['atrasado', 'velho', 'novo']));
  it('conta as filas', () => {
    const counts = countQueues([base(), base({ status: 'Solicitada', technicianId: undefined }), base({ status: 'Concluída' })], at(10));
    expect(counts).toEqual({ pending: 1, scheduled: 1, history: 1, overdue: 1, unassigned: 1 });
  });
  it('tom por status e nome seguro', () => {
    expect(statusTone('Cancelada')).toBe('red');
    expect(statusTone('qualquer')).toBe('neutral');
    expect(firstName(undefined)).toBe('Cliente');
    expect(firstName('  Maria Souza')).toBe('Maria');
  });
});

describe('quadro', () => {
  it('agendar exige técnico, data e hora', () => {
    expect(laneForSchedule(base({ status: 'Em análise' }))).toBe('solicitadas');
    expect(canMoveKanban(base({ status: 'Em análise' }), 'agendadas')).toBe(true);
    expect(canMoveKanban(base({ status: 'Em análise', technicianId: undefined }), 'agendadas')).toBe(false);
  });
  it('não pula etapas nem move para a mesma coluna', () => {
    expect(canMoveKanban(base({ status: 'Solicitada' }), 'em_servico')).toBe(false);
    expect(canMoveKanban(base(), 'agendadas')).toBe(false);
    expect(canMoveKanban(base({ status: 'Em andamento' }), 'concluidas')).toBe(true);
    expect(canMoveKanban(base({ status: 'Concluída' }), 'solicitadas')).toBe(false);
  });
  it('registra o movimento no histórico', () => {
    const moved = applyKanbanMove(base(), 'em_servico', 'Admin', 5);
    expect(moved.status).toBe('Em andamento');
    expect(moved.history[moved.history.length - 1]).toMatchObject({ actionBy: 'Admin', statusSnapshot: 'Em andamento' });
  });
});

describe('grade semanal da equipe', () => {
  const techs: Technician[] = [
    { id: 't1', name: 'Zeca', phone: '', active: true, unavailableDates: ['2026-11-25'] },
    { id: 't2', name: 'Ana', phone: '', active: true },
    { id: 't3', name: 'Inativo', phone: '', active: false },
  ];
  it('monta segunda a domingo, ordenado por nome, com indisponibilidade e sem técnico', () => {
    const week = buildTechnicianWeek(techs, [base(), base({ id: 'b', technicianId: undefined, confirmedDate: '2026-11-26' }), base({ id: 'c', status: 'Cancelada' }), base({ id: 'd', confirmedDate: '2026-12-07' })], new Date(2026, 10, 24));
    expect(week.days[0]).toBe('2026-11-23');
    expect(week.days).toHaveLength(7);
    expect(week.rows.map(r => r.technician.name)).toEqual(['Ana', 'Zeca']);
    const zeca = week.rows[1];
    expect(zeca.total).toBe(1);
    expect(zeca.cells[1].schedules).toHaveLength(1);
    expect(zeca.cells[2].unavailable).toBe(true);
    expect(week.unassigned[3].schedules).toHaveLength(1);
  });
});

describe('busca', () => {
  it('encontra por placa, cliente e telefone e tolera campos ausentes', () => {
    const s = base({ clientName: 'Maria Souza', clientPhone: '84988880001', clientId: undefined, locationAddress: undefined as unknown as string });
    expect(scheduleMatchesSearch(s, 'aaa0')).toBe(true);
    expect(scheduleMatchesSearch(s, 'maria')).toBe(true);
    expect(scheduleMatchesSearch(s, '(84) 98888')).toBe(true);
    expect(scheduleMatchesSearch(s, 'zzz')).toBe(false);
    expect(scheduleMatchesSearch(s, '')).toBe(true);
  });
});

import { eventsByDay, monthCells } from './calendarGrid';

describe('calendário', () => {
  it('mês em semanas completas começando na segunda', () => {
    const cells = monthCells(new Date(2026, 10, 24));
    expect(cells).toHaveLength(42);
    expect(cells[0]).toEqual({ date: '2026-10-26', inMonth: false });
    expect(cells.filter(c => c.inMonth)).toHaveLength(30);
  });
  it('agrupa por dia só serviços com data e status de calendário, ordenados por hora', () => {
    const map = eventsByDay([base({ id: 'b', confirmedTime: '10:00' }), base({ id: 'a', confirmedTime: '08:00' }), base({ id: 'c', status: 'Cancelada' }), base({ id: 'd', status: 'Solicitada' }), base({ id: 'e', confirmedDate: undefined, preferredDate: 'x' })]);
    expect(map.get('2026-11-24')?.map(s => s.id)).toEqual(['a', 'b']);
    expect(map.size).toBe(1);
  });
});

import { completionMissing } from './scheduleDomain';

describe('pendências de conclusão', () => {
  it('lista o que falta só em serviços executados de instalação e manutenção', () => {
    expect(completionMissing(base({ status: 'Concluída', deviceType: 'Rastreador + Tag' }))).toEqual(['rastreador vinculado', 'tag vinculada', 'assinatura da OS']);
    expect(completionMissing(base({ status: 'Aguardando Vínculo', deviceType: 'Tag' }))).toEqual(['tag vinculada']);
    expect(completionMissing(base({ status: 'Concluída', installedImei: '1', osSignature: 'x' }))).toEqual([]);
    expect(completionMissing(base({ status: 'Concluída', serviceType: 'Retirada' }))).toEqual([]);
    expect(completionMissing(base({ status: 'Confirmada' }))).toEqual([]);
  });
});
