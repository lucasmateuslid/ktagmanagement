import type { Schedule, Technician } from '../../../types';
import { scheduleDateKey, toLocalISODate, weekDays } from '../../../utils/scheduleDates';
import { isFinalStatus } from './scheduleDomain';

export interface WeekCell { date: string; unavailable: boolean; schedules: Schedule[]; activeCount: number }
export interface WeekRow { technician: Technician; cells: WeekCell[]; total: number }

/**
 * Grade semanal da equipe: uma linha por técnico ativo, um dia por coluna (segunda a domingo),
 * com os serviços do dia e a marca de indisponibilidade cadastrada no técnico.
 */
export const buildTechnicianWeek = (technicians: Technician[], schedules: Schedule[], reference: Date): { days: string[]; rows: WeekRow[]; unassigned: WeekCell[] } => {
  const days = weekDays(reference).map(toLocalISODate);
  const byTechDay = new Map<string, Schedule[]>();
  const orphans = new Map<string, Schedule[]>();
  schedules.forEach(s => {
    if (s.status === 'Cancelada') return;
    const key = scheduleDateKey(s);
    if (!days.includes(key)) return;
    if (!s.technicianId) { orphans.set(key, [...(orphans.get(key) || []), s]); return; }
    const k = `${s.technicianId}|${key}`;
    byTechDay.set(k, [...(byTechDay.get(k) || []), s]);
  });
  const sortByTime = (list: Schedule[]) => [...list].sort((a, b) => (a.confirmedTime || a.preferredTime || '').localeCompare(b.confirmedTime || b.preferredTime || ''));
  const rows = technicians
    .filter(t => t.active)
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'))
    .map(technician => {
      const cells = days.map(date => {
        const list = sortByTime(byTechDay.get(`${technician.id}|${date}`) || []);
        return { date, unavailable: !!technician.unavailableDates?.includes(date), schedules: list, activeCount: list.filter(s => !isFinalStatus(s.status)).length };
      });
      return { technician, cells, total: cells.reduce((sum, c) => sum + c.schedules.length, 0) };
    });
  const unassigned = days.map(date => {
    const list = sortByTime(orphans.get(date) || []);
    return { date, unavailable: false, schedules: list, activeCount: list.length };
  });
  return { days, rows, unassigned };
};
