import { canonicalStatus, zonedTimeToMs } from '@ktag/shared';
import type { Schedule } from '../../types';

export interface UpcomingSchedule { schedule: Schedule; minutesToStart: number }

/** Serviços confirmados que começam em até `withinMinutes` (fuso da empresa), do mais próximo ao mais distante. */
export function upcomingSchedules(schedules: Schedule[], nowMs: number, timezone: string, withinMinutes = 60): UpcomingSchedule[] {
  return schedules
    .filter(schedule => ['AGENDADO', 'EM_DESLOCAMENTO'].includes(canonicalStatus(schedule.status)) && /^\d{4}-\d{2}-\d{2}$/.test(schedule.confirmedDate || '') && /^\d{1,2}:\d{2}/.test(schedule.confirmedTime || ''))
    .map(schedule => ({ schedule, minutesToStart: (zonedTimeToMs(schedule.confirmedDate!, schedule.confirmedTime!, timezone) - nowMs) / 60000 }))
    .filter(item => item.minutesToStart > 0 && item.minutesToStart <= withinMinutes)
    .sort((a, b) => a.minutesToStart - b.minutesToStart);
}
