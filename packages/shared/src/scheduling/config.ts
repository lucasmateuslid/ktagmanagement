import type { OperationalConfig, OperationalRegion, OperationalWindow, WindowPeriod } from './types';
import { timeToMinutes } from './time';

type WindowSeed = [code: string, name: string, start: string, end: string, accepts: boolean, isBreak: boolean, isExtra: boolean, period: WindowPeriod];

const SEEDS: WindowSeed[] = [
  ['M1', 'M1', '08:00', '09:00', true, false, false, 'MORNING'],
  ['M2', 'M2', '09:00', '10:00', true, false, false, 'MORNING'],
  ['M3', 'M3', '10:00', '11:00', true, false, false, 'MORNING'],
  ['M4', 'M4', '11:00', '12:00', true, false, false, 'MORNING'],
  ['ALMOCO', 'Almoço', '12:00', '13:00', false, true, false, 'INTERVAL'],
  ['T1', 'T1', '13:00', '14:00', true, false, false, 'AFTERNOON'],
  ['T2', 'T2', '14:00', '15:00', true, false, false, 'AFTERNOON'],
  ['T3', 'T3', '15:00', '16:00', true, false, false, 'AFTERNOON'],
  ['T4', 'T4', '16:00', '17:00', true, false, false, 'AFTERNOON'],
  ['TRANSICAO', 'Transição', '17:00', '18:00', false, true, false, 'INTERVAL'],
  ['EN1', 'EN1', '18:00', '19:20', true, false, true, 'NIGHT'],
  ['EN2', 'EN2', '19:20', '20:40', true, false, true, 'NIGHT'],
];

/** Janelas semeadas em uma empresa nova. Cada empresa edita as suas (códigos, horários, quantidade). */
export const DEFAULT_OPERATIONAL_WINDOWS: OperationalWindow[] = SEEDS.map(([code, name, startTime, endTime, acceptsAppointments, isBreak, isExtra, period]) => ({
  code, name, startTime, endTime, durationMinutes: timeToMinutes(endTime) - timeToMinutes(startTime),
  acceptsAppointments, isBreak, isExtra, enabled: true, period,
}));

export const DEFAULT_OPERATIONAL_CONFIG: OperationalConfig = {
  timezone: 'America/Sao_Paulo',
  defaultServiceDurationMinutes: 60,
  slotMinutes: 60,
  defaultDailyCapacity: 8,
  defaultWorkdayStart: '08:00',
  defaultWorkdayEnd: '17:00',
  claimDeadlineMinutes: 30,
  confirmationDeadlineMinutes: 240,
  deadlineWarningMinutes: 15,
  preReservationTtlMinutes: 30,
  attentionSlackMinutes: 15,
  nextAvailabilityDays: 30,
  decisionCutoffTime: '11:00',
  windows: DEFAULT_OPERATIONAL_WINDOWS,
};

/** Só a região de queda: cada empresa cadastra as suas (nomes, grupos e polígonos). */
export const FALLBACK_REGION: OperationalRegion = {
  id: 'outras', code: 'OTHER', name: 'Outras regiões', color: '#71717a', priority: -1, enabled: true, fallback: true,
};

/** Completa uma configuração parcial salva pela empresa com os padrões. */
export function resolveOperationalConfig(partial?: Partial<OperationalConfig> | null): OperationalConfig {
  const merged = { ...DEFAULT_OPERATIONAL_CONFIG, ...(partial || {}) };
  const windows = Array.isArray(partial?.windows) && partial!.windows!.length ? partial!.windows! : DEFAULT_OPERATIONAL_WINDOWS;
  return { ...merged, windows };
}
