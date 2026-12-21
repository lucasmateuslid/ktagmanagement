import type { Schedule } from '../../../types';
import { addDays, scheduleDateKey, startOfWeek, toLocalISODate } from '../../../utils/scheduleDates';

/** Serviços que aparecem no calendário: já têm data definida e não foram cancelados nem estão só solicitados. */
export const CALENDAR_STATUSES = ['Confirmada', 'Reagendada', 'Técnico no local', 'Cliente no local', 'Em andamento', 'Aguardando Vínculo', 'Concluída', 'Frustrada'];

export const eventsByDay = (schedules: Schedule[]): Map<string, Schedule[]> => {
  const map = new Map<string, Schedule[]>();
  schedules.filter(s => CALENDAR_STATUSES.includes(s.status)).forEach(s => {
    const key = scheduleDateKey(s);
    if (!key) return;
    map.set(key, [...(map.get(key) || []), s]);
  });
  map.forEach((list, key) => map.set(key, [...list].sort((a, b) => (a.confirmedTime || a.preferredTime || '').localeCompare(b.confirmedTime || b.preferredTime || ''))));
  return map;
};

/** Células do mês: semanas completas de segunda a domingo, com os dias de fora marcados. */
export const monthCells = (reference: Date): { date: string; inMonth: boolean }[] => {
  const first = new Date(reference.getFullYear(), reference.getMonth(), 1, 12);
  const last = new Date(reference.getFullYear(), reference.getMonth() + 1, 0, 12);
  const start = startOfWeek(first);
  const total = Math.ceil((((last.getTime() - start.getTime()) / 86_400_000) + 1) / 7) * 7;
  return Array.from({ length: total }, (_, i) => {
    const d = addDays(start, i);
    return { date: toLocalISODate(d), inMonth: d.getMonth() === reference.getMonth() };
  });
};
