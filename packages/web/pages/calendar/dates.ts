import { addDaysISO, dayOfWeek } from '@ktag/shared';

/** Datas da agenda como texto `AAAA-MM-DD` (sem fuso do navegador). Domingo é o primeiro dia, como no Lock. */

export type RangeMode = 'month' | 'week' | 'day' | 'team';

export const WEEKDAY_SHORT = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'] as const;

const utcNoon = (date: string) => { const [y, m, d] = date.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, 12)); };

export const daysInMonth = (date: string): number => { const [y, m] = date.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };

export const monthStart = (date: string): string => `${date.slice(0, 7)}-01`;

export const weekStart = (date: string): string => addDaysISO(date, -dayOfWeek(date));

export const weekDates = (date: string): string[] => { const start = weekStart(date); return Array.from({ length: 7 }, (_, index) => addDaysISO(start, index)); };

/** Dias do mês e quantas células vazias vêm antes do dia 1 (domingo = 0). */
export function monthGrid(date: string): { leading: number; days: string[] } {
  const first = monthStart(date);
  return { leading: dayOfWeek(first), days: Array.from({ length: daysInMonth(date) }, (_, index) => addDaysISO(first, index)) };
}

/** Anda um mês, uma semana ou um dia, mantendo o dia do mês quando possível. */
export function shiftDate(date: string, mode: RangeMode, direction: -1 | 1): string {
  if (mode === 'day') return addDaysISO(date, direction);
  if (mode === 'week' || mode === 'team') return addDaysISO(date, 7 * direction);
  const [y, m, d] = date.split('-').map(Number);
  const target = `${new Date(Date.UTC(y, m - 1 + direction, 1)).toISOString().slice(0, 7)}-01`;
  return addDaysISO(target, Math.min(d, daysInMonth(target)) - 1);
}

const format = (date: string, options: Intl.DateTimeFormatOptions) => utcNoon(date).toLocaleDateString('pt-BR', { ...options, timeZone: 'UTC' });

export const formatBr = (date: string) => date.split('-').reverse().join('/');

/** "TERÇA-FEIRA, 24 DE NOVEMBRO", "NOVEMBRO DE 2026" ou "22 NOV – 28 NOV 2026". */
export function rangeTitle(date: string, mode: RangeMode): string {
  if (mode === 'day') return format(date, { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();
  if (mode === 'month') return format(date, { month: 'long', year: 'numeric' }).toUpperCase();
  const days = weekDates(date);
  const short = (value: string) => `${dayOfMonth(value)} ${format(value, { month: 'short' }).replace(/\./g, '')}`;
  return `${short(days[0])} – ${short(days[6])} ${days[6].slice(0, 4)}`.toUpperCase();
}

export const weekdayLong = (date: string) => format(date, { weekday: 'long' });
export const dayOfMonth = (date: string) => Number(date.slice(8));
