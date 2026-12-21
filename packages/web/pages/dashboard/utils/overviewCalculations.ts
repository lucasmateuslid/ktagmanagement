import type { Schedule } from '../../../types';

/** Regras puras da "Visão geral" do dashboard (agenda do dia, indicadores do mês e itens de atenção). */

const dateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Data efetiva do serviço: a confirmada vale mais que a preferida. */
export const scheduleDay = (schedule: Pick<Schedule, 'confirmedDate' | 'preferredDate'>): string | null => {
  const value = String(schedule.confirmedDate || schedule.preferredDate || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
};

/** Hora cheia (0–23) do serviço, a partir de "HH:MM". */
export const scheduleHour = (schedule: Pick<Schedule, 'confirmedTime' | 'preferredTime'>): number | null => {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(schedule.confirmedTime || schedule.preferredTime || ''));
  if (!match) return null;
  const hour = Number(match[1]);
  return hour >= 0 && hour <= 23 ? hour : null;
};

export const AGENDA_FIRST_HOUR = 8;
export const AGENDA_LAST_HOUR = 20;
const ACTIVE_STATUSES: Array<Schedule['status']> = ['Confirmada', 'Reagendada', 'Autorizada', 'Técnico no local', 'Cliente no local', 'Em andamento'];
const CLOSED_STATUSES: Array<Schedule['status']> = ['Concluída', 'Cancelada', 'Frustrada'];

export interface TodayAgenda {
  total: number;
  completed: number;
  /** Ainda por fazer hoje (não concluído, cancelado nem frustrado). */
  pending: number;
  hours: Array<{ hour: number; count: number }>;
  peak: { hour: number; count: number } | null;
  upcoming: Schedule[];
}

/** Serviços de hoje (sem cancelados) e a concentração por hora entre 08h e 20h. */
export function computeTodayAgenda(schedules: Schedule[], now = new Date()): TodayAgenda {
  const today = dateKey(now);
  const mine = schedules.filter(schedule => scheduleDay(schedule) === today && schedule.status !== 'Cancelada');
  const hours = Array.from({ length: AGENDA_LAST_HOUR - AGENDA_FIRST_HOUR + 1 }, (_, index) => ({ hour: AGENDA_FIRST_HOUR + index, count: 0 }));
  for (const schedule of mine) {
    const hour = scheduleHour(schedule);
    if (hour === null) continue;
    const bucket = hours[Math.min(AGENDA_LAST_HOUR, Math.max(AGENDA_FIRST_HOUR, hour)) - AGENDA_FIRST_HOUR];
    bucket.count += 1;
  }
  const peak = hours.reduce<{ hour: number; count: number } | null>((best, item) => (item.count > (best?.count ?? 0) ? item : best), null);
  const open = mine.filter(schedule => !CLOSED_STATUSES.includes(schedule.status));
  const timeOf = (schedule: Schedule) => scheduleHour(schedule) ?? 99;
  return {
    total: mine.length,
    completed: mine.filter(schedule => schedule.status === 'Concluída').length,
    pending: open.length,
    hours, peak,
    upcoming: [...open].sort((a, b) => timeOf(a) - timeOf(b)).slice(0, 5),
  };
}

export interface UpcomingService { schedule: Schedule; minutesToStart: number }

/** Serviços de hoje que começam dentro da próxima hora (ainda não iniciados nem encerrados). */
export function upcomingWithinHour(schedules: Schedule[], now: number): UpcomingService[] {
  const today = dateKey(new Date(now));
  const waiting: Array<Schedule['status']> = ['Confirmada', 'Reagendada', 'Autorizada'];
  return schedules
    .filter(schedule => scheduleDay(schedule) === today && waiting.includes(schedule.status))
    .map(schedule => {
      const match = /^(\d{1,2}):(\d{2})/.exec(String(schedule.confirmedTime || schedule.preferredTime || ''));
      if (!match) return null;
      const start = new Date(now);
      start.setHours(Number(match[1]), Number(match[2]), 0, 0);
      return { schedule, minutesToStart: (start.getTime() - now) / 60_000 };
    })
    .filter((item): item is UpcomingService => item !== null && item.minutesToStart >= 0 && item.minutesToStart < 60)
    .sort((a, b) => a.minutesToStart - b.minutesToStart);
}

export interface MonthIndicators {
  requested: number;
  scheduled: number;
  completed: number;
  frustrated: number;
  cancelled: number;
}

const monthOf = (schedule: Schedule): { year: number; month: number } => {
  const day = scheduleDay(schedule);
  const date = day ? new Date(`${day}T12:00:00`) : new Date(schedule.createdAt);
  return { year: date.getFullYear(), month: date.getMonth() };
};

const indicatorsFor = (schedules: Schedule[], year: number, month: number): MonthIndicators => {
  const items = schedules.filter(schedule => { const m = monthOf(schedule); return m.year === year && m.month === month; });
  const count = (statuses: Array<Schedule['status']>) => items.filter(schedule => statuses.includes(schedule.status)).length;
  return {
    requested: items.length,
    scheduled: count(ACTIVE_STATUSES),
    completed: count(['Concluída']),
    frustrated: count(['Frustrada']),
    cancelled: count(['Cancelada']),
  };
};

/** Indicadores do mês atual e do anterior para comparar lado a lado. */
export function computeMonthIndicators(schedules: Schedule[], now = new Date()): { current: MonthIndicators; previous: MonthIndicators } {
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return {
    current: indicatorsFor(schedules, now.getFullYear(), now.getMonth()),
    previous: indicatorsFor(schedules, previous.getFullYear(), previous.getMonth()),
  };
}

/** Variação percentual contra o mês anterior; null quando não há base de comparação. */
export const percentChange = (current: number, previous: number): number | null => (previous > 0 ? Math.round(((current - previous) / previous) * 100) : null);

export interface AttentionItem {
  key: string;
  label: string;
  hint: string;
  count: number;
  tone: 'danger' | 'warning' | 'info';
  to: string;
}

export interface AttentionInput {
  guardian: { untreated: number; newToday: number; pendingReview: number } | null;
  openIncidents: number | null;
  pendingToday: number;
  vehiclesWithoutTag: number;
}

/** O que precisa de atenção agora, do mais grave ao menos grave. Itens sem ocorrência não aparecem. */
export function buildAttentionItems(input: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = [];
  if (input.openIncidents) items.push({ key: 'incidents', label: 'Ocorrências de segurança abertas', hint: 'Roubo ou furto sem desfecho', count: input.openIncidents, tone: 'danger', to: '/security' });
  if (input.guardian?.newToday) items.push({ key: 'new-offline', label: 'Ficaram offline hoje', hint: 'Passaram de 36 h sem comunicar', count: input.guardian.newToday, tone: 'danger', to: '/guardian' });
  if (input.guardian?.untreated) items.push({ key: 'untreated', label: 'Offline sem tratativa', hint: 'Mais de 36 h sem comunicar e sem ficha', count: input.guardian.untreated, tone: 'danger', to: '/guardian?tab=base&view=untreated' });
  if (input.guardian?.pendingReview) items.push({ key: 'review', label: 'Análise de reconexão pendente', hint: 'Voltaram a comunicar com ficha aberta', count: input.guardian.pendingReview, tone: 'warning', to: '/guardian' });
  if (input.pendingToday) items.push({ key: 'today', label: 'Serviços de hoje em aberto', hint: 'Ainda não concluídos', count: input.pendingToday, tone: 'warning', to: '/schedules' });
  if (input.vehiclesWithoutTag) items.push({ key: 'no-tag', label: 'Veículos sem K-Tag', hint: 'Cadastro sem equipamento vinculado', count: input.vehiclesWithoutTag, tone: 'info', to: '/vehicles' });
  return items;
}

export const monthLabel = (key: string): string => {
  const [year, month] = key.split('-').map(Number);
  return new Date(year, (month || 1) - 1, 1).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
};
