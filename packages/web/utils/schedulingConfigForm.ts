import { timeToMinutes, type OperationalConfig, type OperationalRegion, type OperationalWindow, type WindowPeriod } from '@ktag/shared';

/**
 * Lógica pura do formulário de configuração da agenda (Preferências > Agenda operacional).
 * Nada aqui conhece uma empresa específica: fuso, janelas, prazos e regiões vêm da configuração do tenant.
 */

export type ConfigErrors = Record<string, string>;

/** Fusos do Brasil (IANA). Qualquer outro IANA válido pode ser digitado no campo livre. */
export const BRAZIL_TIMEZONES: Array<{ value: string; label: string }> = [
  { value: 'America/Sao_Paulo', label: 'Brasília (São Paulo, Rio, Sul, Nordeste)' },
  { value: 'America/Fortaleza', label: 'Fortaleza (CE, RN, PB, PI, MA)' },
  { value: 'America/Recife', label: 'Recife (PE, AL, SE)' },
  { value: 'America/Bahia', label: 'Salvador (BA)' },
  { value: 'America/Belem', label: 'Belém (PA, AP)' },
  { value: 'America/Araguaina', label: 'Araguaína (TO)' },
  { value: 'America/Cuiaba', label: 'Cuiabá (MT)' },
  { value: 'America/Campo_Grande', label: 'Campo Grande (MS)' },
  { value: 'America/Manaus', label: 'Manaus (AM)' },
  { value: 'America/Porto_Velho', label: 'Porto Velho (RO)' },
  { value: 'America/Boa_Vista', label: 'Boa Vista (RR)' },
  { value: 'America/Rio_Branco', label: 'Rio Branco (AC)' },
  { value: 'America/Noronha', label: 'Fernando de Noronha (PE)' },
];

export const WINDOW_PERIOD_OPTIONS: Array<{ value: WindowPeriod; label: string }> = [
  { value: 'MORNING', label: 'Manhã' },
  { value: 'AFTERNOON', label: 'Tarde' },
  { value: 'NIGHT', label: 'Noite' },
  { value: 'INTERVAL', label: 'Intervalo' },
];

export const isValidTimeZone = (value: string): boolean => {
  if (!value || !value.trim()) return false;
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: value.trim() });
    return true;
  } catch {
    return false;
  }
};

export const isValidTime = (value: unknown): value is string => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);
const inRange = (value: unknown, min: number, max: number): value is number => isInt(value) && value >= min && value <= max;

export const DEADLINE_MIN = 1;
export const DEADLINE_MAX = 10080;

export const DEADLINE_FIELDS: Array<{ key: keyof OperationalConfig; label: string; hint: string }> = [
  { key: 'claimDeadlineMinutes', label: 'Prazo para assumir', hint: 'Tempo para alguém assumir uma solicitação nova.' },
  { key: 'confirmationDeadlineMinutes', label: 'Prazo para agendar', hint: 'Tempo para confirmar o horário depois de assumida.' },
  { key: 'deadlineWarningMinutes', label: 'Aviso antes do prazo', hint: 'Quando o alerta de prazo começa a aparecer.' },
  { key: 'preReservationTtlMinutes', label: 'Pré-reserva da vaga', hint: 'Quanto tempo uma vaga fica segurada durante a solicitação.' },
];

const timeError = (value: unknown, label: string): string | undefined => (isValidTime(value) ? undefined : `${label}: informe um horário válido (HH:MM).`);

/** Valida a configuração geral, os prazos e as janelas. Chaves de janela: `windows.{índice}.{campo}`. */
export function validateOperationalConfig(config: OperationalConfig): ConfigErrors {
  const e: ConfigErrors = {};
  const set = (key: string, message?: string) => { if (message) e[key] = message; };

  if (!isValidTimeZone(config.timezone)) e.timezone = 'Fuso horário inválido. Use um identificador IANA, como America/Sao_Paulo.';
  if (!inRange(config.defaultServiceDurationMinutes, 5, 1440)) e.defaultServiceDurationMinutes = 'Informe de 5 a 1440 minutos.';
  if (!inRange(config.slotMinutes, 15, 240) || config.slotMinutes % 5 !== 0) e.slotMinutes = 'Use de 15 a 240 minutos, em múltiplos de 5.';
  if (!inRange(config.defaultDailyCapacity, 1, 50)) e.defaultDailyCapacity = 'Informe de 1 a 50 vagas por dia.';

  set('defaultWorkdayStart', timeError(config.defaultWorkdayStart, 'Início'));
  set('defaultWorkdayEnd', timeError(config.defaultWorkdayEnd, 'Fim'));
  if (!e.defaultWorkdayStart && !e.defaultWorkdayEnd && timeToMinutes(config.defaultWorkdayEnd) <= timeToMinutes(config.defaultWorkdayStart)) {
    e.defaultWorkdayEnd = 'O fim do expediente deve ser depois do início.';
  }

  for (const { key, label } of DEADLINE_FIELDS) {
    if (!inRange(config[key], DEADLINE_MIN, DEADLINE_MAX)) e[key] = `${label}: informe de ${DEADLINE_MIN} a ${DEADLINE_MAX} minutos.`;
  }
  if (!inRange(config.attentionSlackMinutes, 0, 240)) e.attentionSlackMinutes = 'Informe de 0 a 240 minutos.';
  if (!inRange(config.nextAvailabilityDays, 1, 90)) e.nextAvailabilityDays = 'Informe de 1 a 90 dias.';
  set('decisionCutoffTime', timeError(config.decisionCutoffTime, 'Corte'));

  const center = config.mapCenter;
  if (center && !(Number.isNaN(center.lat) && Number.isNaN(center.lng))) {
    const { lat, lng } = center;
    if (typeof lat !== 'number' || !Number.isFinite(lat) || lat < -90 || lat > 90) e['mapCenter.lat'] = 'Latitude entre -90 e 90.';
    if (typeof lng !== 'number' || !Number.isFinite(lng) || lng < -180 || lng > 180) e['mapCenter.lng'] = 'Longitude entre -180 e 180.';
  }

  Object.assign(e, validateWindows(config.windows));
  return e;
}

/** Janelas: código único, fim depois do início, intervalo não aceita agendamento e sem sobreposição entre as que aceitam. */
export function validateWindows(windows: OperationalWindow[]): ConfigErrors {
  const e: ConfigErrors = {};
  const seen = new Map<string, number>();
  windows.forEach((window, index) => {
    const key = (field: string) => `windows.${index}.${field}`;
    const code = window.code.trim();
    if (!code) e[key('code')] = 'Informe o código.';
    else if (code.length > 12) e[key('code')] = 'No máximo 12 caracteres.';
    else if (seen.has(code.toUpperCase())) e[key('code')] = `Código repetido (linha ${seen.get(code.toUpperCase())! + 1}).`;
    else seen.set(code.toUpperCase(), index);
    if (!window.name.trim()) e[key('name')] = 'Informe o nome.';
    if (!isValidTime(window.startTime)) e[key('startTime')] = 'Horário inválido.';
    if (!isValidTime(window.endTime)) e[key('endTime')] = 'Horário inválido.';
    if (!e[key('startTime')] && !e[key('endTime')] && timeToMinutes(window.endTime) <= timeToMinutes(window.startTime)) {
      e[key('endTime')] = 'O fim deve ser depois do início.';
    }
    if (window.isBreak && window.acceptsAppointments) e[key('acceptsAppointments')] = 'Um intervalo não aceita agendamentos.';
  });

  const bookable = windows
    .map((window, index) => ({ window, index }))
    .filter(({ window }) => window.enabled && window.acceptsAppointments && !window.isBreak && isValidTime(window.startTime) && isValidTime(window.endTime));
  for (let i = 0; i < bookable.length; i++) {
    for (let j = i + 1; j < bookable.length; j++) {
      const a = bookable[i].window;
      const b = bookable[j].window;
      if (timeToMinutes(a.startTime) < timeToMinutes(b.endTime) && timeToMinutes(b.startTime) < timeToMinutes(a.endTime)) {
        const key = `windows.${bookable[j].index}.startTime`;
        if (!e[key]) e[key] = `Sobrepõe a janela ${a.code || bookable[i].index + 1}.`;
      }
    }
  }
  if (!windows.some(window => window.enabled && window.acceptsAppointments && !window.isBreak)) {
    e.windows = 'Mantenha ao menos uma janela ativa que aceite agendamentos.';
  }
  return e;
}

export const windowDuration = (window: Pick<OperationalWindow, 'startTime' | 'endTime'>): number =>
  isValidTime(window.startTime) && isValidTime(window.endTime) ? Math.max(0, timeToMinutes(window.endTime) - timeToMinutes(window.startTime)) : 0;

/** Aplica uma alteração mantendo a coerência: intervalo nunca aceita agendamento, e a duração acompanha os horários. */
export function patchWindow(window: OperationalWindow, patch: Partial<OperationalWindow>): OperationalWindow {
  const next = { ...window, ...patch };
  if (patch.isBreak === true) { next.acceptsAppointments = false; next.period = 'INTERVAL'; next.isExtra = false; }
  if (patch.isBreak === false && window.isBreak) next.acceptsAppointments = true;
  next.durationMinutes = windowDuration(next);
  return next;
}

const pad = (n: number) => String(n).padStart(2, '0');
const toTime = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

const periodFor = (startMinutes: number): WindowPeriod => (startMinutes < 12 * 60 ? 'MORNING' : startMinutes < 18 * 60 ? 'AFTERNOON' : 'NIGHT');

/** Nova janela logo após a última, com o tamanho de vaga da empresa e um código livre. */
export function newWindow(windows: OperationalWindow[], slotMinutes = 60, workdayStart = '08:00'): OperationalWindow {
  const last = windows.reduce<OperationalWindow | undefined>((acc, item) => (!acc || timeToMinutes(item.endTime) > timeToMinutes(acc.endTime) ? item : acc), undefined);
  const start = Math.min(last && isValidTime(last.endTime) ? timeToMinutes(last.endTime) : timeToMinutes(workdayStart), 23 * 60 + 30);
  const end = Math.min(start + Math.max(15, slotMinutes), 23 * 60 + 59);
  const used = new Set(windows.map(item => item.code.trim().toUpperCase()));
  let n = windows.length + 1;
  while (used.has(`J${n}`)) n += 1;
  const code = `J${n}`;
  return {
    code, name: code, startTime: toTime(start), endTime: toTime(end), durationMinutes: end - start,
    acceptsAppointments: true, isBreak: false, isExtra: false, enabled: true, period: periodFor(start),
  };
}

export function moveItem<T>(list: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Normaliza antes de gravar: códigos aparados, durações recalculadas, números inteiros. */
export function sanitizeConfig(config: OperationalConfig): OperationalConfig {
  return {
    ...config,
    timezone: config.timezone.trim(),
    mapCenter: config.mapCenter && !(Number.isNaN(config.mapCenter.lat) && Number.isNaN(config.mapCenter.lng)) ? config.mapCenter : undefined,
    windows: config.windows.map(window => ({
      ...window,
      code: window.code.trim(),
      name: window.name.trim(),
      durationMinutes: windowDuration(window),
      acceptsAppointments: window.isBreak ? false : window.acceptsAppointments,
    })),
  };
}

/* ───────────── Regiões ───────────── */

export type LatLng = { lat: number; lng: number };

const validLat = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= -90 && v <= 90;
const validLng = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= -180 && v <= 180;

export function validateRegion(region: OperationalRegion, others: OperationalRegion[]): ConfigErrors {
  const e: ConfigErrors = {};
  const name = region.name.trim();
  if (!name) e.name = 'Informe o nome da região.';
  else if (name.length > 60) e.name = 'No máximo 60 caracteres.';
  else if (others.some(item => item.id !== region.id && item.name.trim().toLowerCase() === name.toLowerCase())) e.name = 'Já existe uma região com este nome.';
  if (region.groupName && region.groupName.length > 60) e.groupName = 'No máximo 60 caracteres.';
  if (region.color && !/^#[0-9a-f]{6}$/i.test(region.color)) e.color = 'Use uma cor no formato #RRGGBB.';
  if (!isInt(region.priority) || region.priority < -100 || region.priority > 1000) e.priority = 'Prioridade inteira entre -100 e 1000.';
  if (region.fallback && others.some(item => item.id !== region.id && item.fallback)) e.fallback = 'Só pode haver uma região de queda.';
  const polygon = region.polygon || [];
  if (polygon.some(point => !validLat(point.lat) || !validLng(point.lng))) e.polygon = 'Há vértices com latitude/longitude inválida.';
  else if (polygon.length > 0 && polygon.length < 3) e.polygon = 'O polígono precisa de ao menos 3 vértices.';
  else if (polygon.length >= 3 && polygonIsDegenerate(polygon)) e.polygon = 'Os vértices estão alinhados: o polígono não tem área.';
  else if (!region.fallback && region.enabled && polygon.length === 0) e.polygon = 'Desenhe a área da região (ao menos 3 vértices). Só a região de queda pode ficar sem polígono.';
  return e;
}

/** Id estável a partir do nome, sem colidir com os existentes. */
export function newRegionId(name: string, existingIds: string[]): string {
  const base = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'regiao';
  if (!existingIds.includes(base)) return base;
  let n = 2;
  while (existingIds.includes(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

export function polygonBounds(polygon: LatLng[]): [[number, number], [number, number]] | null {
  if (!polygon.length) return null;
  const lats = polygon.map(point => point.lat);
  const lngs = polygon.map(point => point.lng);
  return [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]];
}

/** Soma das áreas assinadas > 0 indica polígono não degenerado (ao menos 3 pontos não colineares). */
export function polygonIsDegenerate(polygon: LatLng[]): boolean {
  if (polygon.length < 3) return true;
  let area = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    area += a.lng * b.lat - b.lng * a.lat;
  }
  return Math.abs(area) < 1e-12;
}

export const roundCoordinate = (value: number): number => Math.round(value * 1e6) / 1e6;

export const emptyRegion = (id: string): OperationalRegion => ({ id, name: '', groupName: '', color: '#3b82f6', priority: 0, enabled: true, polygon: [] });
