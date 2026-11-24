import { describe, expect, it } from 'vitest';
import { addDays, formatBrDate, formatBrl, formatDuration, normalizeTime, parseISODate, scheduleDateKey, scheduleStartMs, startOfWeek, toLocalISODate } from './scheduleDates';

describe('scheduleDates', () => {
  it('converte data local sem deslocar o dia', () => {
    expect(toLocalISODate(new Date(2026, 10, 24, 23, 30))).toBe('2026-11-24');
    expect(toLocalISODate(new Date('invalid'))).toBe('');
  });

  it('valida datas reais', () => {
    expect(parseISODate('2026-02-30')).toBeNull();
    expect(parseISODate('24/11/2026')).toBeNull();
    expect(parseISODate(undefined)).toBeNull();
    expect(parseISODate('2026-11-24')?.getDate()).toBe(24);
  });

  it('formata em pt-BR e nunca devolve "Invalid Date"', () => {
    expect(formatBrDate('2026-11-24')).toBe('24/11/2026');
    expect(formatBrDate('2026-11-24T10:00:00Z')).toBe('24/11/2026');
    expect(formatBrDate('lixo')).toBe('—');
    expect(formatBrDate(undefined, 'Sem data')).toBe('Sem data');
    expect(formatBrDate(new Date(2026, 0, 5, 12).getTime())).toBe('05/01/2026');
  });

  it('semana começa na segunda', () => {
    expect(toLocalISODate(startOfWeek(new Date(2026, 10, 24)))).toBe('2026-11-23');
    expect(toLocalISODate(startOfWeek(new Date(2026, 10, 22)))).toBe('2026-11-16');
    expect(toLocalISODate(addDays(new Date(2026, 10, 30), 1))).toBe('2026-12-01');
  });

  it('usa a data confirmada antes da preferida', () => {
    expect(scheduleDateKey({ confirmedDate: '2026-11-25', preferredDate: '2026-11-24' })).toBe('2026-11-25');
    expect(scheduleDateKey({ preferredDate: '2026-11-24' })).toBe('2026-11-24');
    expect(scheduleDateKey({ preferredDate: 'x' })).toBe('');
  });

  it('calcula o início do serviço', () => {
    expect(scheduleStartMs({ confirmedDate: '2026-11-24', confirmedTime: '9:05' })).toBe(new Date(2026, 10, 24, 9, 5).getTime());
    expect(scheduleStartMs({ confirmedDate: '2026-11-24' })).toBeNull();
    expect(scheduleStartMs({ confirmedDate: '2026-11-24', confirmedTime: '25:00' })).toBeNull();
    expect(normalizeTime('8:30')).toBe('08:30');
  });

  it('formata duração e moeda', () => {
    expect(formatDuration(0)).toBe('agora');
    expect(formatDuration(35)).toBe('35min');
    expect(formatDuration(125)).toBe('2h 05min');
    expect(formatDuration(120)).toBe('2h');
    expect(formatDuration(60 * 50)).toBe('2d 2h');
    expect(formatBrl(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50');
  });
});
