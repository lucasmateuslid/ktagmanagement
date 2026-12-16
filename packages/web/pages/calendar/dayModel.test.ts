import { describe, expect, it } from 'vitest';
import { resolveOperationalConfig, zonedTimeToMs, type ScheduleBlock, type TechnicianAvailabilityRule } from '@ktag/shared';
import type { Schedule, Technician } from '../../types';
import { buildDayModel, buildTimeline, eventsForDate, UNASSIGNED_ID, type CalendarData } from './dayModel';

const DATE = '2026-11-24'; // terça
const config = resolveOperationalConfig();
const tech = (id: string, over: Partial<Technician> = {}): Technician => ({ id, name: `Técnico ${id}`, phone: '', active: true, color: '#3b82f6', ...over });
const job = (id: string, time: string, over: Partial<Schedule> = {}): Schedule => ({
  id, requesterId: 'u', requesterName: 'Ana', vehiclePlate: 'AAA0A00', vehicleModel: 'Carro', fipeValue: '0', deviceType: 'Rastreador', serviceType: 'Instalação',
  preferredDate: DATE, preferredTime: time, confirmedDate: DATE, confirmedTime: time, locationAddress: 'Rua A', locationLat: 0, locationLng: 0,
  status: 'Confirmada', technicianId: 'a', history: [], createdAt: 1, ...over,
});
const data = (over: Partial<CalendarData> = {}, extra: { blocks?: ScheduleBlock[]; rules?: TechnicianAvailabilityRule[] } = {}): CalendarData => ({
  technicians: [tech('a'), tech('b')],
  schedules: [],
  context: { config, regions: [], rules: extra.rules || [], plans: [], blocks: extra.blocks || [] },
  spec: { kind: 'home' },
  nowMs: zonedTimeToMs('2026-11-20', '10:00', config.timezone),
  ...over,
});

describe('modelo do dia', () => {
  it('lista os técnicos do escopo como colunas e soma a capacidade pelo motor', () => {
    const model = buildDayModel(data(), DATE);
    expect(model.columns.map(column => column.id)).toEqual(['a', 'b']);
    expect(model.availability.capacity.available).toBe(16);
  });

  it('serviço sem técnico vira a coluna "Aguardando técnico"', () => {
    const model = buildDayModel(data({ schedules: [job('1', '09:00', { technicianId: undefined, status: 'Solicitada' })] }), DATE);
    expect(model.columns[model.columns.length - 1]).toMatchObject({ id: UNASSIGNED_ID, name: 'Aguardando técnico' });
  });

  it('detecta serviços sobrepostos do mesmo técnico como inviáveis (no seguinte)', () => {
    const model = buildDayModel(data({ schedules: [job('1', '09:00'), job('2', '09:30')] }), DATE);
    expect(model.unfeasible.map(item => item.event.id)).toEqual(['2']);
    expect(model.unfeasible[0].conflict.reasons[0]).toContain('Conflito');
  });

  it('cancelado não aparece e libera a vaga', () => {
    expect(eventsForDate(data({ schedules: [job('1', '09:00', { status: 'Cancelada' })] }), DATE)).toEqual([]);
  });

  it('hoje: vagas que já passaram viram PAST; dia passado não oferece nenhuma', () => {
    const afternoon = zonedTimeToMs(DATE, '10:30', config.timezone);
    const today = buildDayModel(data({ nowMs: afternoon }), DATE);
    const slots = today.columns[0].availability!.slots!;
    expect(slots.find(slot => slot.windowCode === 'M1')?.status).toBe('PAST');
    expect(slots.find(slot => slot.windowCode === 'T1')?.status).toBe('FREE');
    const past = buildDayModel(data({ nowMs: zonedTimeToMs('2026-11-25', '08:00', config.timezone) }), DATE);
    expect(past.availability.capacity.available).toBe(0);
  });

  it('gestora: uma coluna por membro, com filtro opcional', () => {
    const manager = tech('g', { providerType: 'MANAGEMENT_COMPANY', managedTechnicians: [{ id: 'm1', name: 'Membro 1' }, { id: 'm2', name: 'Membro 2' }] });
    const base = { technicians: [manager], schedules: [job('1', '09:00', { technicianId: 'g', managedTechnicianId: 'm1' })] };
    const all = buildDayModel(data({ ...base, spec: { kind: 'managed', managerId: 'g' } }), DATE);
    expect(all.columns.map(column => column.name)).toEqual(['Membro 1', 'Membro 2']);
    const one = buildDayModel(data({ ...base, spec: { kind: 'managed', managerId: 'g', memberId: 'm2' } }), DATE);
    expect(one.columns.map(column => column.name)).toEqual(['Membro 2']);
    expect(one.events).toEqual([]);
  });

  it('bloqueio gravado tira o técnico do dia (dia inteiro)', () => {
    const blocks: ScheduleBlock[] = [{ id: 'b', technicianId: 'a', date: DATE, period: 'FULL_DAY', reason: 'Férias' }];
    const model = buildDayModel(data({}, { blocks }), DATE);
    expect(model.columns[0].availability).toMatchObject({ working: false, conflicts: ['Férias'] });
    expect(model.columns[1].availability?.working).toBe(true);
  });

  it('a linha do tempo cobre as janelas e se amplia para serviços fora delas', () => {
    expect(buildTimeline(config, [])).toMatchObject({ startTime: '08:00', endTime: '20:40', startMinute: 480 });
    expect(buildTimeline(config, [job('1', '06:30')]).startMinute).toBe(360);
  });
});
