import { describe, expect, it } from 'vitest';
import { zonedTimeToMs } from '@ktag/shared';
import type { Schedule } from '../../types';
import { upcomingSchedules } from './upcoming';

const TZ = 'America/Sao_Paulo';
const job = (id: string, time: string, over: Partial<Schedule> = {}) => ({ id, status: 'Confirmada', confirmedDate: '2026-11-24', confirmedTime: time, ...over }) as Schedule;

describe('serviços próximos', () => {
  const now = zonedTimeToMs('2026-11-24', '09:00', TZ);
  it('lista só os confirmados que começam em até 1h, do mais próximo ao mais distante', () => {
    const result = upcomingSchedules([job('b', '09:50'), job('a', '09:20'), job('c', '10:30'), job('d', '08:30'), job('e', '09:30', { status: 'Concluída' }), job('f', '09:30', { status: 'Solicitada' })], now, TZ);
    expect(result.map(item => item.schedule.id)).toEqual(['a', 'b']);
    expect(Math.round(result[0].minutesToStart)).toBe(20);
  });

  it('respeita o fuso da empresa', () => {
    expect(upcomingSchedules([job('a', '09:20')], now, 'America/Manaus')).toEqual([]);
  });
});
