import { describe, expect, it } from 'vitest';
import { DEFAULT_OPERATIONAL_CONFIG, type OperationalConfig } from '@ktag/shared';
import {
  copyDay, defaultWeeklyPlan, orphanCodes, planUsesExtra, removeExtras, rulesFromWeeklyPlan, setDayTimes, toggleWindow,
  validateWeeklyPlan, weekVagas, weeklyPlanFromRules, weeklyRuleId,
} from './weeklyPlan';

const config: OperationalConfig = DEFAULT_OPERATIONAL_CONFIG;

describe('escala semanal', () => {
  it('padrão: seg a sex com as janelas regulares da empresa, fim de semana vazio', () => {
    const plan = defaultWeeklyPlan(config);
    expect(plan[0].windows).toEqual([]);
    expect(plan[1].windows).toEqual(['M1', 'M2', 'M3', 'M4', 'T1', 'T2', 'T3', 'T4']);
    expect(plan[1]).toMatchObject({ startTime: '08:00', endTime: '17:00' });
    expect(weekVagas(plan)).toBe(40);
  });

  it('usa as janelas da empresa, não códigos fixos', () => {
    const custom: OperationalConfig = { ...config, windows: [
      { code: 'A', name: 'A', startTime: '07:00', endTime: '09:00', durationMinutes: 120, acceptsAppointments: true, isBreak: false, isExtra: false, enabled: true, period: 'MORNING' },
      { code: 'B', name: 'B', startTime: '14:00', endTime: '16:00', durationMinutes: 120, acceptsAppointments: true, isBreak: false, isExtra: false, enabled: true, period: 'AFTERNOON' },
    ] };
    const plan = defaultWeeklyPlan(custom);
    expect(plan[2]).toEqual({ startTime: '07:00', endTime: '16:00', windows: ['A', 'B'] });
  });

  it('gera uma regra por dia com id estável, pausas da empresa e dia vazio desabilitado', () => {
    const rules = rulesFromWeeklyPlan('tec-1', defaultWeeklyPlan(config), config);
    expect(rules).toHaveLength(7);
    expect(rules[1]).toMatchObject({ id: weeklyRuleId('tec-1', 1), scope: 'WEEKLY', dayOfWeek: 1, enabled: true });
    expect(rules[1].id).toBe('tec-1-w1');
    expect(rules[1].breaks).toEqual([{ startTime: '12:00', endTime: '13:00', name: 'Almoço' }]);
    expect(rules[0]).toMatchObject({ enabled: false, allowedWindows: [] });
  });

  it('lê as regras salvas e informa se havia escala cadastrada', () => {
    expect(weeklyPlanFromRules([], 'x', config).registered).toBe(false);
    const rules = rulesFromWeeklyPlan('tec-1', setDayTimes(defaultWeeklyPlan(config), 6, { startTime: '08:00', endTime: '12:00' }), config);
    const read = weeklyPlanFromRules(rules, 'tec-1', config);
    expect(read.registered).toBe(true);
    expect(read.plan[1].windows).toHaveLength(8);
    expect(read.plan[0].windows).toEqual([]);
  });

  it('marcar uma janela amplia o expediente; desmarcar remove', () => {
    let plan = defaultWeeklyPlan(config);
    plan = toggleWindow(plan, 1, 'EN1', config);
    expect(plan[1].windows[plan[1].windows.length - 1]).toBe('EN1');
    expect(plan[1].endTime).toBe('19:20');
    expect(planUsesExtra(plan, config)).toBe(true);
    plan = toggleWindow(plan, 1, 'EN1', config);
    expect(plan[1].windows).not.toContain('EN1');
    expect(planUsesExtra(plan, config)).toBe(false);
  });

  it('marcar a primeira janela de um dia vazio ajusta o expediente à janela', () => {
    const plan = toggleWindow(defaultWeeklyPlan(config), 6, 'T2', config);
    expect(plan[6]).toMatchObject({ startTime: '14:00', endTime: '15:00', windows: ['T2'] });
  });

  it('copia um dia para seg a sex sem mutar o original', () => {
    const base = toggleWindow(defaultWeeklyPlan(config), 6, 'M1', config);
    const copied = copyDay(base, 6, [1, 2, 3, 4, 5]);
    expect(copied[3].windows).toEqual(['M1']);
    expect(base[3].windows).toHaveLength(8);
    copied[3].windows.push('x');
    expect(copied[2].windows).toEqual(['M1']);
  });

  it('remove janelas extras de todos os dias', () => {
    const plan = toggleWindow(toggleWindow(defaultWeeklyPlan(config), 1, 'EN1', config), 2, 'EN2', config);
    expect(removeExtras(plan, config).every(day => !day.windows.some(code => code.startsWith('EN')))).toBe(true);
  });

  it('valida expediente e janelas fora do expediente', () => {
    expect(validateWeeklyPlan(defaultWeeklyPlan(config), config)).toBe('');
    expect(validateWeeklyPlan(setDayTimes(defaultWeeklyPlan(config), 1, { endTime: '07:00' }), config)).toMatch(/Seg: o fim/);
    expect(validateWeeklyPlan(setDayTimes(defaultWeeklyPlan(config), 2, { startTime: '09:30' }), config)).toMatch(/Ter: a janela M1/);
  });

  it('acusa códigos marcados que a empresa removeu', () => {
    const plan = defaultWeeklyPlan(config);
    plan[1].windows = [...plan[1].windows, 'ZZ'];
    expect(orphanCodes(plan, config)).toEqual(['ZZ']);
  });
});
