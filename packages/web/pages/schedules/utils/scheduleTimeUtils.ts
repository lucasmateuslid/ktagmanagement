import { Schedule } from '../../../types';
import { formatBrDate, formatDuration } from '../../../utils/scheduleDates';

/** Tempo desde a criação, ex.: "3h 05min". Nunca negativo. */
export const getTimeElapsedStr = (createdAt: number, now: number = Date.now()) =>
  formatDuration((now - (Number.isFinite(createdAt) ? createdAt : now)) / 60000);

/** Data de exibição (DD/MM/AAAA). Valores inválidos viram "Sem data", nunca "Invalid Date". */
export const getDisplayDate = (schedule: Pick<Schedule, 'confirmedDate' | 'preferredDate'>) =>
  formatBrDate(schedule.confirmedDate || schedule.preferredDate, 'Sem data');

export const getDisplayTime = (schedule: Pick<Schedule, 'confirmedTime' | 'preferredTime'>) =>
  schedule.confirmedTime || schedule.preferredTime || '';
