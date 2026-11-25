import { timeToMinutes, type OperationalConfig, type OperationalWindow, type TechnicianAvailabilityRule } from '@ktag/shared';

/**
 * Escala semanal do técnico: um item por dia da semana (0 = domingo … 6 = sábado).
 * Cada janela marcada vale 1 vaga. As janelas vêm da configuração da empresa (nada fixo por empresa).
 */
export interface DayPlan { startTime: string; endTime: string; windows: string[] }
export type WeeklyPlan = DayPlan[];

export const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const WEEKDAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const BUSINESS_DAYS = [1, 2, 3, 4, 5];

/** Janelas que entram na grade: ativas e que aceitam agendamento. */
export const planWindows = (config: Pick<OperationalConfig, 'windows'>): OperationalWindow[] =>
  config.windows.filter(window => window.enabled && window.acceptsAppointments && !window.isBreak);

export const regularWindows = (config: Pick<OperationalConfig, 'windows'>) => planWindows(config).filter(window => !window.isExtra);
export const extraWindows = (config: Pick<OperationalConfig, 'windows'>) => planWindows(config).filter(window => window.isExtra);

export const weeklyRuleId = (technicianId: string, dayOfWeek: number) => `${technicianId}-w${dayOfWeek}`;

const sortCodes = (codes: string[], config: Pick<OperationalConfig, 'windows'>) => {
  const order = config.windows.map(window => window.code);
  return [...new Set(codes)].sort((a, b) => order.indexOf(a) - order.indexOf(b));
};

const bounds = (windows: OperationalWindow[], config: OperationalConfig): { start: string; end: string } => {
  if (!windows.length) return { start: config.defaultWorkdayStart, end: config.defaultWorkdayEnd };
  const start = windows.reduce((min, window) => (timeToMinutes(window.startTime) < timeToMinutes(min) ? window.startTime : min), windows[0].startTime);
  const end = windows.reduce((max, window) => (timeToMinutes(window.endTime) > timeToMinutes(max) ? window.endTime : max), windows[0].endTime);
  return { start, end };
};

const emptyDay = (config: OperationalConfig): DayPlan => ({ startTime: config.defaultWorkdayStart, endTime: config.defaultWorkdayEnd, windows: [] });

/** Segunda a sexta com todas as janelas regulares; fim de semana vazio. */
export function defaultWeeklyPlan(config: OperationalConfig): WeeklyPlan {
  const regular = regularWindows(config);
  const { start, end } = bounds(regular, config);
  return Array.from({ length: 7 }, (_, day) => (BUSINESS_DAYS.includes(day)
    ? { startTime: start, endTime: end, windows: regular.map(window => window.code) }
    : emptyDay(config)));
}

/** Lê as regras semanais salvas. `registered` indica se o técnico já tinha escala cadastrada. */
export function weeklyPlanFromRules(rules: TechnicianAvailabilityRule[], technicianId: string, config: OperationalConfig): { plan: WeeklyPlan; registered: boolean } {
  const weekly = rules.filter(rule => rule.technicianId === technicianId && rule.scope === 'WEEKLY');
  if (!weekly.length) return { plan: defaultWeeklyPlan(config), registered: false };
  return {
    registered: true,
    plan: Array.from({ length: 7 }, (_, day) => {
      const rule = weekly.find(item => Number(item.dayOfWeek) === day);
      if (!rule || !rule.enabled) return emptyDay(config);
      return { startTime: rule.startTime || config.defaultWorkdayStart, endTime: rule.endTime || config.defaultWorkdayEnd, windows: sortCodes(rule.allowedWindows || [], config) };
    }),
  };
}

/**
 * Uma regra por dia. Dia sem janelas vira regra desabilitada (sobrescreve o que estava salvo).
 * As pausas vêm dos intervalos configurados pela empresa que caem dentro do expediente do dia.
 */
export function rulesFromWeeklyPlan(technicianId: string, plan: WeeklyPlan, config: OperationalConfig): TechnicianAvailabilityRule[] {
  const breaks = config.windows.filter(window => window.enabled && window.isBreak);
  return plan.map((day, dayOfWeek) => ({
    id: weeklyRuleId(technicianId, dayOfWeek),
    technicianId,
    scope: 'WEEKLY' as const,
    dayOfWeek,
    startTime: day.startTime,
    endTime: day.endTime,
    enabled: day.windows.length > 0,
    breaks: breaks
      .filter(item => timeToMinutes(item.startTime) >= timeToMinutes(day.startTime) && timeToMinutes(item.endTime) <= timeToMinutes(day.endTime))
      .map(item => ({ startTime: item.startTime, endTime: item.endTime, name: item.name })),
    allowedWindows: sortCodes(day.windows, config),
  }));
}

export const dayVagas = (day: DayPlan) => day.windows.length;
export const weekVagas = (plan: WeeklyPlan) => plan.reduce((sum, day) => sum + dayVagas(day), 0);
export const planUsesExtra = (plan: WeeklyPlan, config: OperationalConfig) => {
  const extras = new Set(extraWindows(config).map(window => window.code));
  return plan.some(day => day.windows.some(code => extras.has(code)));
};

/** Marca ou desmarca uma janela; ao marcar, amplia o expediente do dia para a janela caber. */
export function toggleWindow(plan: WeeklyPlan, dayOfWeek: number, code: string, config: OperationalConfig): WeeklyPlan {
  return plan.map((day, index) => {
    if (index !== dayOfWeek) return day;
    if (day.windows.includes(code)) return { ...day, windows: day.windows.filter(item => item !== code) };
    const window = config.windows.find(item => item.code === code);
    const wasEmpty = day.windows.length === 0;
    return {
      startTime: window && (wasEmpty || timeToMinutes(window.startTime) < timeToMinutes(day.startTime)) ? window.startTime : day.startTime,
      endTime: window && (wasEmpty || timeToMinutes(window.endTime) > timeToMinutes(day.endTime)) ? window.endTime : day.endTime,
      windows: sortCodes([...day.windows, code], config),
    };
  });
}

export function setDayTimes(plan: WeeklyPlan, dayOfWeek: number, patch: Partial<Pick<DayPlan, 'startTime' | 'endTime'>>): WeeklyPlan {
  return plan.map((day, index) => (index === dayOfWeek ? { ...day, ...patch } : day));
}

export function copyDay(plan: WeeklyPlan, from: number, targets: number[]): WeeklyPlan {
  return plan.map((day, index) => (targets.includes(index) && index !== from ? { ...plan[from], windows: [...plan[from].windows] } : day));
}

export function removeExtras(plan: WeeklyPlan, config: OperationalConfig): WeeklyPlan {
  const extras = new Set(extraWindows(config).map(window => window.code));
  return plan.map(day => ({ ...day, windows: day.windows.filter(code => !extras.has(code)) }));
}

/** Mensagem do primeiro problema do plano (vazia quando válido). */
export function validateWeeklyPlan(plan: WeeklyPlan, config: OperationalConfig): string {
  for (const [dayOfWeek, day] of plan.entries()) {
    if (!day.windows.length) continue;
    const label = WEEKDAY_LABELS[dayOfWeek];
    if (!/^\d{2}:\d{2}$/.test(day.startTime) || !/^\d{2}:\d{2}$/.test(day.endTime)) return `${label}: informe o início e o fim do expediente.`;
    if (timeToMinutes(day.endTime) <= timeToMinutes(day.startTime)) return `${label}: o fim do expediente deve ser depois do início.`;
    const outside = day.windows.find(code => {
      const window = config.windows.find(item => item.code === code);
      return window && (timeToMinutes(window.startTime) < timeToMinutes(day.startTime) || timeToMinutes(window.endTime) > timeToMinutes(day.endTime));
    });
    if (outside) return `${label}: a janela ${outside} está fora do expediente informado.`;
  }
  return '';
}

/** Códigos marcados que a empresa removeu da configuração (a escala ainda os guarda). */
export const orphanCodes = (plan: WeeklyPlan, config: OperationalConfig): string[] => {
  const known = new Set(planWindows(config).map(window => window.code));
  return [...new Set(plan.flatMap(day => day.windows).filter(code => !known.has(code)))];
};
