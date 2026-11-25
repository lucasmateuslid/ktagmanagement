import { describe, expect, it } from 'vitest';
import { daysInMonth, monthGrid, rangeTitle, shiftDate, weekDates, weekStart } from './dates';

describe('datas da agenda', () => {
  it('semana começa no domingo', () => {
    expect(weekStart('2026-11-24')).toBe('2026-11-22');
    expect(weekDates('2026-11-24')).toHaveLength(7);
    expect(weekDates('2026-11-24')[6]).toBe('2026-11-28');
  });

  it('grade do mês: células vazias antes do dia 1 e dias do mês', () => {
    const grid = monthGrid('2026-11-24');
    expect(grid.leading).toBe(0); // 1/11/2026 é domingo
    expect(grid.days).toHaveLength(30);
    expect(monthGrid('2026-12-10').leading).toBe(2);
    expect(daysInMonth('2028-02-10')).toBe(29);
  });

  it('navega mês, semana e dia sem estourar o fim do mês', () => {
    expect(shiftDate('2026-11-24', 'day', 1)).toBe('2026-11-25');
    expect(shiftDate('2026-11-24', 'week', -1)).toBe('2026-11-17');
    expect(shiftDate('2026-01-31', 'month', 1)).toBe('2026-02-28');
    expect(shiftDate('2026-01-15', 'month', -1)).toBe('2025-12-15');
  });

  it('títulos em caixa-alta', () => {
    expect(rangeTitle('2026-11-24', 'day')).toBe('TERÇA-FEIRA, 24 DE NOVEMBRO');
    expect(rangeTitle('2026-11-24', 'month')).toBe('NOVEMBRO DE 2026');
    expect(rangeTitle('2026-11-24', 'week')).toBe('22 NOV – 28 NOV 2026');
  });
});
