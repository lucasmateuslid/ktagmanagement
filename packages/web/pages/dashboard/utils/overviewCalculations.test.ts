import { describe, expect, it } from 'vitest';
import type { Schedule } from '../../../types';
import {
  buildAttentionItems, computeMonthIndicators, computeTodayAgenda, monthLabel, percentChange, scheduleDay, scheduleHour, upcomingWithinHour,
} from './overviewCalculations';

const NOW = new Date(2026, 11, 20, 14, 0, 0); // 20/12/2026, local
const sched = (id: string, date: string, time: string, status: Schedule['status'] = 'Confirmada', extra: Partial<Schedule> = {}): Schedule => ({
  id, preferredDate: date, preferredTime: time, status, createdAt: NOW.getTime(), ...extra,
} as Schedule);

describe('agenda do dia', () => {
  const schedules = [
    sched('a', '2026-12-20', '08:30'),
    sched('b', '2026-12-20', '09:00', 'Concluída'),
    sched('c', '2026-12-20', '09:45', 'Em andamento'),
    sched('d', '2026-12-20', '15:00', 'Solicitada'),
    sched('e', '2026-12-20', '10:00', 'Cancelada'),
    sched('f', '2026-12-21', '09:00'),
    sched('g', '2026-12-19', '09:00'),
    sched('h', '2026-12-20', '22:30'),
    sched('i', '2026-12-20', 'sem hora'),
    sched('j', '2026-12-18', '09:00', 'Confirmada', { confirmedDate: '2026-12-20', confirmedTime: '11:15' }),
  ];
  const agenda = computeTodayAgenda(schedules, NOW);

  it('conta só hoje, sem cancelados, e prefere a data confirmada', () => {
    expect(agenda.total).toBe(7); // a b c d h i j
    expect(agenda.completed).toBe(1);
    expect(agenda.pending).toBe(6);
  });

  it('distribui por hora entre 08h e 20h, empurrando horários fora da janela para as pontas', () => {
    expect(agenda.hours.map(item => item.hour)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    const at = (hour: number) => agenda.hours.find(item => item.hour === hour)!.count;
    expect([at(8), at(9), at(11), at(15), at(20)]).toEqual([1, 2, 1, 1, 1]);
    expect(agenda.peak).toEqual({ hour: 9, count: 2 });
  });

  it('lista os próximos em aberto por horário e ignora quem não tem hora no fim', () => {
    expect(agenda.upcoming.map(item => item.id)).toEqual(['a', 'c', 'j', 'd', 'h']);
  });

  it('sem serviços não há pico', () => {
    expect(computeTodayAgenda([], NOW)).toMatchObject({ total: 0, pending: 0, peak: null, upcoming: [] });
  });

  it('lê data e hora com tolerância', () => {
    expect(scheduleDay({ preferredDate: '2026-12-20T00:00:00Z' } as Schedule)).toBe('2026-12-20');
    expect(scheduleDay({ preferredDate: '20/12/2026' } as Schedule)).toBeNull();
    expect(scheduleHour({ preferredTime: '7:05' } as Schedule)).toBe(7);
    expect(scheduleHour({ preferredTime: '25:00' } as Schedule)).toBeNull();
  });
});

describe('indicadores do mês', () => {
  const schedules = [
    sched('1', '2026-12-02', '09:00', 'Concluída'), sched('2', '2026-12-05', '09:00', 'Confirmada'), sched('3', '2026-12-09', '09:00', 'Frustrada'),
    sched('4', '2026-12-10', '09:00', 'Cancelada'), sched('5', '2026-12-11', '09:00', 'Solicitada'),
    sched('6', '2026-11-30', '09:00', 'Concluída'), sched('7', '2026-11-03', '09:00', 'Concluída'), sched('8', '2026-11-04', '09:00', 'Cancelada'),
    sched('9', '2026-10-31', '09:00', 'Concluída'),
  ];
  it('compara o mês atual com o anterior', () => {
    const { current, previous } = computeMonthIndicators(schedules, NOW);
    expect(current).toEqual({ requested: 5, scheduled: 1, completed: 1, frustrated: 1, cancelled: 1 });
    expect(previous).toEqual({ requested: 3, scheduled: 0, completed: 2, frustrated: 0, cancelled: 1 });
  });

  it('em janeiro o mês anterior é dezembro do ano passado', () => {
    const jan = new Date(2027, 0, 15);
    const { previous } = computeMonthIndicators([sched('x', '2026-12-31', '10:00', 'Concluída')], jan);
    expect(previous.completed).toBe(1);
  });

  it('variação percentual só existe com base de comparação', () => {
    expect(percentChange(5, 3)).toBe(67);
    expect(percentChange(1, 4)).toBe(-75);
    expect(percentChange(2, 0)).toBeNull();
    expect(monthLabel('2026-07')).toBe('jul');
  });
});

describe('precisa de atenção agora', () => {
  it('ordena do mais grave ao menos grave e omite o que está zerado', () => {
    const items = buildAttentionItems({ guardian: { untreated: 8, newToday: 2, pendingReview: 1 }, openIncidents: 3, pendingToday: 4, vehiclesWithoutTag: 6 });
    expect(items.map(item => item.key)).toEqual(['incidents', 'new-offline', 'untreated', 'review', 'today', 'no-tag']);
    expect(items.find(item => item.key === 'untreated')!.to).toBe('/guardian?tab=base&view=untreated');
    expect(buildAttentionItems({ guardian: { untreated: 0, newToday: 0, pendingReview: 0 }, openIncidents: 0, pendingToday: 0, vehiclesWithoutTag: 0 })).toEqual([]);
  });

  it('sem permissão no Guardião ou na Segurança, esses itens nem aparecem', () => {
    const items = buildAttentionItems({ guardian: null, openIncidents: null, pendingToday: 1, vehiclesWithoutTag: 0 });
    expect(items.map(item => item.key)).toEqual(['today']);
  });
});

describe('serviços próximos (menos de 1 h)', () => {
  const at = (h: number, m: number) => new Date(2026, 11, 20, h, m, 0).getTime();
  const schedules = [
    sched('soon', '2026-12-20', '14:30'),
    sched('sooner', '2026-12-20', '14:10', 'Reagendada'),
    sched('exactly-1h', '2026-12-20', '15:00'),
    sched('past', '2026-12-20', '13:59'),
    sched('running', '2026-12-20', '14:20', 'Em andamento'),
    sched('requested', '2026-12-20', '14:20', 'Solicitada'),
    sched('tomorrow', '2026-12-21', '14:20'),
    sched('no-time', '2026-12-20', ''),
  ];
  it('só entram os confirmados de hoje que começam dentro da próxima hora, do mais próximo ao mais distante', () => {
    const result = upcomingWithinHour(schedules, at(14, 0));
    expect(result.map(item => item.schedule.id)).toEqual(['sooner', 'soon']);
    expect(result.map(item => Math.round(item.minutesToStart))).toEqual([10, 30]);
  });
  it('as 14h exatas, 15h00 ainda não conta (limite aberto) e quem já passou sai', () => {
    expect(upcomingWithinHour(schedules, at(14, 0)).some(item => item.schedule.id === 'exactly-1h')).toBe(false);
    expect(upcomingWithinHour(schedules, at(14, 1)).some(item => item.schedule.id === 'exactly-1h')).toBe(true);
    expect(upcomingWithinHour(schedules, at(14, 11)).map(item => item.schedule.id)).toEqual(['soon', 'exactly-1h']);
  });
});
