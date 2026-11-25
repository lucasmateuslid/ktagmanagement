import { describe, expect, it } from 'vitest';
import type { Schedule, Technician } from '../../../types';
import { KANBAN_LANES, applyKanbanMove, canMoveKanban, emptyKanbanFilters, filterKanban, kanbanConsultants, laneForSchedule, moveBlockedReason } from './scheduleKanban';
import { countQueues, firstName, getDelayState, scheduleMatchesSearch, statusTone } from './scheduleDomain';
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
  it('mapeia os status do app nas 5 raias do Lock (pelo motor canônico)', () => {
    expect(laneForSchedule(base({ status: 'Solicitada' }))).toBe('solicitadas');
    expect(laneForSchedule(base({ status: 'Em análise' }))).toBe('solicitadas');
    expect(laneForSchedule(base({ status: 'Autorizada' }))).toBe('solicitadas');
    expect(laneForSchedule(base({ status: 'Confirmada' }))).toBe('agendadas');
    expect(laneForSchedule(base({ status: 'Reagendada' }))).toBe('agendadas');
    expect(laneForSchedule(base({ status: 'Técnico no local' }))).toBe('em_servico');
    expect(laneForSchedule(base({ status: 'Em andamento' }))).toBe('em_servico');
    expect(laneForSchedule(base({ status: 'Aguardando Vínculo' }))).toBe('concluidas');
    expect(laneForSchedule(base({ status: 'Concluída' }))).toBe('finalizadas');
    expect(laneForSchedule(base({ status: 'Cancelada' }))).toBeNull();
    expect(KANBAN_LANES.map(l => l.id)).toEqual(['solicitadas', 'agendadas', 'em_servico', 'concluidas', 'finalizadas']);
  });
  it('agendar exige técnico, data e hora', () => {
    expect(canMoveKanban(base({ status: 'Em análise' }), 'agendadas')).toBe(true);
    expect(canMoveKanban(base({ status: 'Em análise', technicianId: undefined }), 'agendadas')).toBe(false);
    expect(moveBlockedReason(base({ status: 'Em análise', technicianId: undefined }), 'agendadas')).toMatch(/técnico, data e horário/);
  });
  it('regras do Lock: volta para solicitadas, equipamento passa por concluídas, finalizadas não voltam', () => {
    expect(canMoveKanban(base(), 'solicitadas')).toBe(true);
    expect(canMoveKanban(base(), 'em_servico')).toBe(true);
    expect(canMoveKanban(base(), 'finalizadas')).toBe(false);
    expect(canMoveKanban(base({ status: 'Solicitada' }), 'em_servico')).toBe(false);
    expect(canMoveKanban(base(), 'agendadas')).toBe(false);
    expect(canMoveKanban(base({ status: 'Em andamento' }), 'concluidas')).toBe(true);
    expect(canMoveKanban(base({ status: 'Em andamento' }), 'finalizadas')).toBe(false);
    expect(canMoveKanban(base({ status: 'Em andamento', deviceType: 'Não precisa' }), 'finalizadas')).toBe(true);
    expect(canMoveKanban(base({ status: 'Em andamento', deviceType: 'Não precisa' }), 'concluidas')).toBe(false);
    expect(canMoveKanban(base({ status: 'Aguardando Vínculo' }), 'finalizadas')).toBe(true);
    expect(canMoveKanban(base({ status: 'Aguardando Vínculo' }), 'solicitadas')).toBe(false);
    expect(canMoveKanban(base({ status: 'Concluída' }), 'solicitadas')).toBe(false);
    expect(canMoveKanban(base({ status: 'Cancelada' }), 'solicitadas')).toBe(false);
  });
  it('registra o movimento no histórico e carimba confirmação/conclusão', () => {
    const moved = applyKanbanMove(base(), 'em_servico', 'Admin', 5);
    expect(moved.status).toBe('Em andamento');
    expect(moved.history[moved.history.length - 1]).toMatchObject({ actionBy: 'Admin', statusSnapshot: 'Em andamento' });
    expect(applyKanbanMove(base({ status: 'Em análise' }), 'agendadas', 'Admin', 7)).toMatchObject({ status: 'Confirmada', firstConfirmedAt: 7 });
    expect(applyKanbanMove(base({ status: 'Aguardando Vínculo' }), 'finalizadas', 'Admin', 9)).toMatchObject({ status: 'Concluída', completedAt: 9 });
  });
  it('filtra por período, técnico, consultor (por chave), serviço, instalação e busca', () => {
    const rows = [
      base({ id: '1', confirmedDate: '2026-11-24', responsibleAdmin: 'u1', responsibleName: 'Ana' }),
      base({ id: '2', confirmedDate: '2026-11-26', technicianId: 't2', serviceType: 'Manutenção' }),
      base({ id: '3', confirmedDate: '2026-12-02', deviceType: 'Tag', osNumber: 'OS-9' }),
    ];
    const f = emptyKanbanFilters('2026-11-24');
    expect(filterKanban(rows, f)).toHaveLength(3);
    expect(filterKanban(rows, { ...f, period: 'day' }).map(r => r.id)).toEqual(['1']);
    expect(filterKanban(rows, { ...f, period: 'week' }).map(r => r.id)).toEqual(['1', '2']);
    expect(filterKanban(rows, { ...f, period: 'month' }).map(r => r.id)).toEqual(['1', '2']);
    expect(filterKanban(rows, { ...f, technicianId: 't2' }).map(r => r.id)).toEqual(['2']);
    expect(filterKanban(rows, { ...f, consultantKey: 'u1' }).map(r => r.id)).toEqual(['1']);
    expect(filterKanban(rows, { ...f, serviceType: 'Manutenção' }).map(r => r.id)).toEqual(['2']);
    expect(filterKanban(rows, { ...f, installationType: 'Tag' }).map(r => r.id)).toEqual(['3']);
    expect(filterKanban(rows, { ...f, search: 'os-9' }).map(r => r.id)).toEqual(['3']);
    expect(kanbanConsultants(rows)).toEqual([['u1', 'Ana']]);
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
