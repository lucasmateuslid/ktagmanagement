/** Utilitários de data/hora da agenda. Sem `Date` local: tudo determinístico e dependente só do fuso da empresa. */

export function timeToMinutes(value = '00:00'): number {
  const [hours, minutes] = value.slice(0, 5).split(':').map(Number);
  return (Number.isFinite(hours) ? hours : 0) * 60 + (Number.isFinite(minutes) ? minutes : 0);
}

export function minutesToTime(value: number): string {
  const normalized = Math.max(0, Math.min(1439, Math.round(value)));
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
}

/** Dia da semana (0 = domingo) de uma data ISO `YYYY-MM-DD`, sem depender do fuso do runtime. */
export function dayOfWeek(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function addDaysISO(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const moved = new Date(Date.UTC(year, month - 1, day + days));
  return `${moved.getUTCFullYear()}-${String(moved.getUTCMonth() + 1).padStart(2, '0')}-${String(moved.getUTCDate()).padStart(2, '0')}`;
}

function zoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find(part => part.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Instante (ms UTC) em que é `date` `time` no fuso `timeZone`. */
export function zonedTimeToMs(date: string, time: string, timeZone: string): number {
  const [year, month, day] = date.split('-').map(Number);
  const guess = Date.UTC(year, month - 1, day, Math.floor(timeToMinutes(time) / 60), timeToMinutes(time) % 60);
  const first = guess - zoneOffsetMs(guess, timeZone);
  const second = guess - zoneOffsetMs(first, timeZone);
  return second;
}

/** Data (`YYYY-MM-DD`) e minuto do dia de um instante, no fuso da empresa. */
export function zonedNow(nowMs: number, timeZone: string): { date: string; minute: number } {
  const local = new Date(nowMs + zoneOffsetMs(nowMs, timeZone));
  return {
    date: `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, '0')}-${String(local.getUTCDate()).padStart(2, '0')}`,
    minute: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}
