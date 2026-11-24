/**
 * Datas de agendamento. Os agendamentos guardam a data como texto `AAAA-MM-DD` (sem fuso);
 * converter por `toISOString()` desloca o dia em UTC-3, então tudo aqui usa o calendário local.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{1,2}:\d{2}$/;

export const isISODate = (value: unknown): value is string => typeof value === 'string' && ISO_DATE.test(value.trim());

/** `AAAA-MM-DD` no calendário local. Data inválida devolve texto vazio. */
export const toLocalISODate = (date: Date): string => {
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

/** Converte `AAAA-MM-DD` em Date local ao meio-dia (evita saltos de horário de verão). Inválido devolve null. */
export const parseISODate = (value: unknown): Date | null => {
  if (!isISODate(value)) return null;
  const [y, m, d] = value.trim().split('-').map(Number);
  const date = new Date(y, m - 1, d, 12, 0, 0, 0);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
};

/** `DD/MM/AAAA`; aceita texto ISO (com ou sem hora) e timestamps. Inválido devolve o `fallback`. */
export const formatBrDate = (value: unknown, fallback = '—'): string => {
  if (typeof value === 'number' && Number.isFinite(value)) return formatBrDate(toLocalISODate(new Date(value)), fallback);
  if (typeof value !== 'string') return fallback;
  const parsed = parseISODate(value.trim().split('T')[0]);
  if (!parsed) return fallback;
  return `${String(parsed.getDate()).padStart(2, '0')}/${String(parsed.getMonth() + 1).padStart(2, '0')}/${parsed.getFullYear()}`;
};

export const addDays = (date: Date, amount: number): Date => {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
};

/** Segunda-feira da semana de `date` (semana de segunda a domingo). */
export const startOfWeek = (date: Date): Date => addDays(date, -((date.getDay() + 6) % 7));

export const weekDays = (date: Date): Date[] => {
  const start = startOfWeek(date);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
};

/** Data efetiva do serviço: confirmada, senão a preferida. Vazio quando inválida. */
export const scheduleDateKey = (schedule: { confirmedDate?: string; preferredDate?: string }): string => {
  const value = schedule.confirmedDate || schedule.preferredDate || '';
  const key = typeof value === 'string' ? value.trim().split('T')[0] : '';
  return isISODate(key) ? key : '';
};

export const normalizeTime = (value: unknown): string => {
  if (typeof value !== 'string' || !TIME.test(value.trim())) return '';
  const [h, m] = value.trim().split(':').map(Number);
  if (h > 23 || m > 59) return '';
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/** Instante (ms) de início do serviço confirmado; null quando falta data ou hora válida. */
export const scheduleStartMs = (schedule: { confirmedDate?: string; confirmedTime?: string }): number | null => {
  const date = parseISODate(schedule.confirmedDate);
  const time = normalizeTime(schedule.confirmedTime);
  if (!date || !time) return null;
  const [h, m] = time.split(':').map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m).getTime();
};

export const formatBrl = (value: number): string =>
  (Number.isFinite(value) ? value : 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** "2d 4h", "2h 05min", "35min", "agora". */
export const formatDuration = (minutes: number): string => {
  const total = Math.max(0, Math.round(minutes));
  if (total < 1) return 'agora';
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h >= 48) return `${Math.floor(h / 24)}d ${h % 24}h`;
  if (h === 0) return `${m}min`;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, '0')}min`;
};
