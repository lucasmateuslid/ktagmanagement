import {
  DEFAULT_OPERATIONAL_CONFIG, addDaysISO, communicationBand, isTerminalStatus, isTraccarTagModel, zonedNow, zonedTimeToMs,
} from '@ktag/shared';
import type { Schedule, Tag, Vehicle } from '../../../types';
import type { PartState, RecordPart } from '../hooks/useVehicleRecord';
import { STALE_POSITION_MS, timeAgo } from './vehicleLabels';

/** Regras puras da faixa de situação da ficha do veículo. Nada aqui lê rede nem relógio: tudo recebe `now`. */

export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral';
export interface StatusReading { value: string; hint?: string; tone: StatusTone }

export const NO_INFO = 'Sem informação';
export const NOT_INFORMED = 'Não informado';

const HOUR_MS = 60 * 60_000;
/** Os gravadores (Traccar e K-TAG, já convertido pelo servidor) escrevem milissegundos. Antes de 2015 é segundos ou lixo. */
const MIN_PLAUSIBLE_MS = Date.UTC(2015, 0, 1);
const CLOCK_SKEW_MS = 10 * 60_000;
const COMPANY_TIMEZONE = DEFAULT_OPERATIONAL_CONFIG.timezone;

/**
 * Instante em milissegundos que dá para exibir, ou null. Não converte segundos: um valor desse tamanho
 * é tratado como inválido, porque mostrar "há 56 anos" seria pior que dizer que não há informação.
 */
export function plausibleTimestamp(value: unknown, now: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < MIN_PLAUSIBLE_MS || value > now + CLOCK_SKEW_MS) return null;
  return value;
}

type PositionLike = Pick<NonNullable<Vehicle['lastPosition']>, 'timestamp'> & Partial<Pick<NonNullable<Vehicle['lastPosition']>, 'communicatedAt' | 'address' | 'battery' | 'provider'>>;
type MaybePosition = PositionLike | null | undefined;

const BAND_TONE = { online: 'success', up_to_24h: 'warning', up_to_36h: 'danger', over_36h: 'danger', never: 'neutral', unknown: 'neutral' } as const;

export interface CommunicationReading extends StatusReading { at: number | null }

/** Comunicação do equipamento: `communicatedAt` (último contato) vale mais que o horário da posição. */
export function communicationStatus(position: MaybePosition, now: number): CommunicationReading {
  const at = plausibleTimestamp(position?.communicatedAt, now) ?? plausibleTimestamp(position?.timestamp, now);
  if (at === null) return { value: NO_INFO, tone: 'neutral', at: null };
  const band = communicationBand(at, now);
  const ago = timeAgo(at, now);
  return { value: `${band === 'online' ? 'Online' : 'Offline'} ${ago}`, tone: BAND_TONE[band], at };
}

const timeFormatter = (timeZone: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone, ...options });

/** "14:32" no mesmo dia; "20/12 14:00" em outro dia do ano; "01/06/2025 12:00" em outro ano. Sempre no fuso da empresa. */
export function formatPositionTime(at: number, now: number, timeZone: string = COMPANY_TIMEZONE): string {
  const hour = timeFormatter(timeZone, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
  const day = zonedNow(at, timeZone).date;
  const today = zonedNow(now, timeZone).date;
  if (day === today) return hour;
  const [year, month, date] = day.split('-');
  return day.slice(0, 4) === today.slice(0, 4) ? `${date}/${month} ${hour}` : `${date}/${month}/${year} ${hour}`;
}

export interface PositionLineReading {
  at: number | null;
  address: string | null;
  timeLabel: string;
  ageLabel: string | null;
  /** Posição mais velha que a janela de atraso: o texto avisa em vez de parecer atual. */
  old: boolean;
}

export function positionLine(position: MaybePosition, now: number): PositionLineReading {
  const at = plausibleTimestamp(position?.timestamp, now);
  const address = typeof position?.address === 'string' && position.address.trim() ? position.address.trim() : null;
  if (at === null) return { at: null, address, timeLabel: NO_INFO, ageLabel: null, old: false };
  return { at, address, timeLabel: formatPositionTime(at, now), ageLabel: timeAgo(at, now), old: now - at > STALE_POSITION_MS };
}

const BATTERY_TEXT_BY_LEVEL: Record<number, string> = { 100: 'Alto', 60: 'Médio', 30: 'Baixo', 10: 'Muito baixo' };
const BATTERY_NO_READING = new Set(['desconhecido', 'n/a', 'histórico', 'historico', 'não informado', 'nao informado', '']);
const TEXT_TONE: Record<string, StatusTone> = { alto: 'success', médio: 'warning', baixo: 'warning', 'muito baixo': 'danger', crítico: 'danger' };

const percentReading = (level: number): StatusReading => {
  const rounded = Math.round(Math.max(0, Math.min(100, level)));
  return { value: `${rounded}%`, tone: rounded <= 20 ? 'danger' : rounded <= 40 ? 'warning' : 'success' };
};
const textReading = (label: string): StatusReading => ({ value: label, tone: TEXT_TONE[label.trim().toLowerCase()] ?? 'neutral' });

/**
 * Bateria do equipamento. Só o Traccar informa percentual de verdade. O K-TAG manda um de quatro níveis
 * (o 100/60/30/10 do app é só a tradução do nível), então ali mostramos o texto, nunca uma porcentagem inventada.
 */
export function batteryStatus(position: MaybePosition, tag: Pick<Tag, 'type' | 'lastBattery'> | null | undefined, now: number): StatusReading {
  const battery = position?.battery;
  if (battery) {
    const label = String(battery.label ?? '').trim();
    const level = Number(battery.level);
    if ((position?.provider === 'traccar' || /^\d{1,3}\s?%$/.test(label)) && Number.isFinite(level)) {
      return { ...percentReading(level), hint: positionHint(position, now) };
    }
    if (!BATTERY_NO_READING.has(label.toLowerCase())) return { ...textReading(label), hint: positionHint(position, now) };
  }
  const last = tag?.lastBattery;
  if (typeof last === 'number' && Number.isFinite(last) && tag) {
    if (isTraccarTagModel(tag.type)) return { ...percentReading(last), hint: 'Última leitura da tag' };
    const text = BATTERY_TEXT_BY_LEVEL[last];
    if (text) return { ...textReading(text), hint: 'Última leitura da tag' };
  }
  return { value: NO_INFO, tone: 'neutral' };
}

function positionHint(position: MaybePosition, now: number): string | undefined {
  const at = plausibleTimestamp(position?.timestamp, now);
  return at === null ? undefined : `Da posição ${timeAgo(at, now)}`;
}

/* ---------- Último comando de bloqueio ---------- */

export interface BlockingLastCommand { action?: unknown; status?: unknown; requestedAt?: unknown; sentAt?: unknown; failedAt?: unknown; pendingUntil?: unknown }
export interface BlockingScheduled { action?: unknown; requestedAt?: unknown; expiresAt?: unknown }
export type BlockingResult =
  | { kind: 'ok'; lastCommand: BlockingLastCommand | null | undefined; scheduled: BlockingScheduled | null | undefined }
  | { kind: 'reason'; reason: string }
  | { kind: 'unavailable' };

export const BLOCKING_DEFAULT_REASON = 'O bloqueio não está habilitado para este veículo.';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Interpreta a resposta de GET /api/blocking/vehicles/:id. 403 e 409 trazem o motivo; o resto é falha de consulta. */
export function parseBlockingResponse(status: number, body: unknown): BlockingResult {
  if (status === 403 || status === 409) {
    const reason = isRecord(body) && typeof body.error === 'string' && body.error.trim() ? body.error.trim() : BLOCKING_DEFAULT_REASON;
    return { kind: 'reason', reason };
  }
  if (status >= 200 && status < 300 && isRecord(body) && isRecord(body.data)) {
    const { lastCommand, scheduled } = body.data;
    return {
      kind: 'ok',
      lastCommand: isRecord(lastCommand) ? lastCommand as BlockingLastCommand : null,
      scheduled: isRecord(scheduled) ? scheduled as BlockingScheduled : null,
    };
  }
  return { kind: 'unavailable' };
}

const nounOf = (action: unknown): 'Bloqueio' | 'Desbloqueio' | null => (action === 'block' ? 'Bloqueio' : action === 'unblock' ? 'Desbloqueio' : null);

/**
 * O que o sistema sabe é o último comando que ele mandou, não se o veículo está bloqueado: o equipamento
 * não confirma. Por isso os textos dizem "enviado", "falhou", "sem confirmação", nunca "bloqueado".
 */
export function lastCommandStatus(input: { hasTracker: boolean; result: BlockingResult | null }, now: number): StatusReading {
  if (!input.hasTracker) return { value: 'Sem rastreador', tone: 'neutral' };
  const { result } = input;
  if (!result || result.kind === 'unavailable') return { value: 'Não foi possível consultar', tone: 'warning' };
  if (result.kind === 'reason') return { value: 'Bloqueio indisponível', hint: result.reason, tone: 'neutral' };

  const scheduledNoun = nounOf(result.scheduled?.action);
  if (scheduledNoun) {
    return { value: `${scheduledNoun} agendado`, hint: 'Sai quando o equipamento voltar a se comunicar.', tone: 'warning' };
  }

  const command = result.lastCommand;
  const noun = nounOf(command?.action);
  if (!command || !noun) return { value: 'Nenhum comando enviado', tone: 'neutral' };
  const since = (value: unknown) => {
    const at = plausibleTimestamp(value, now);
    return at === null ? null : timeAgo(at, now);
  };

  switch (command.status) {
    case 'sent': {
      const ago = since(command.sentAt) ?? since(command.requestedAt);
      return { value: ago ? `${noun} enviado ${ago}` : `${noun} enviado`, hint: 'O equipamento não confirma o resultado.', tone: 'neutral' };
    }
    case 'failed': {
      const ago = since(command.failedAt) ?? since(command.requestedAt);
      return { value: `${noun} falhou`, hint: ago ? `Tentativa ${ago}. Não chegou ao equipamento.` : 'Não chegou ao equipamento.', tone: 'danger' };
    }
    case 'sending': {
      const until = typeof command.pendingUntil === 'number' ? command.pendingUntil : 0;
      // Envio que passou do prazo sem resposta não está mais "em andamento".
      if (until > 0 && until < now) return { value: `${noun} sem confirmação`, hint: 'Não sabemos se o comando chegou. Confira antes de repetir.', tone: 'warning' };
      return { value: `Enviando ${noun.toLowerCase()}`, hint: 'Aguarde alguns segundos.', tone: 'warning' };
    }
    default: {
      return { value: `${noun} sem confirmação`, hint: 'Não sabemos se o comando chegou. Confira antes de repetir.', tone: 'warning' };
    }
  }
}

/* ---------- Próximo serviço ---------- */

type ServiceSchedule = Pick<Schedule, 'id' | 'status' | 'serviceType' | 'confirmedDate' | 'confirmedTime' | 'preferredDate' | 'preferredTime'>;

export interface NextService<T extends ServiceSchedule = ServiceSchedule> {
  schedule: T;
  date: string;
  time: string | null;
  /** Mais cedo que agora, no dia de hoje, e ainda aberto. */
  late: boolean;
  label: string;
  detail: string;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^(\d{1,2}):(\d{2})/;

const dayOf = (schedule: ServiceSchedule): string | null => {
  const value = String(schedule.confirmedDate || schedule.preferredDate || '').slice(0, 10);
  return ISO_DAY.test(value) ? value : null;
};

const clockOf = (schedule: ServiceSchedule): string | null => {
  const match = CLOCK.exec(String(schedule.confirmedTime || schedule.preferredTime || ''));
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${match[2]}`;
};

/**
 * Serviço aberto mais próximo: ignora concluído, cancelado e não realizado (inclui "Frustrada") e dias que já passaram.
 * Dia e hora são os da empresa (America/Sao_Paulo), não os do navegador. Serviço de hoje com a hora vencida e ainda
 * aberto continua valendo, marcado como atrasado.
 */
export function nextService<T extends ServiceSchedule>(schedules: readonly T[], now: number, timeZone: string = COMPANY_TIMEZONE): NextService<T> | null {
  const today = zonedNow(now, timeZone).date;
  const tomorrow = addDaysISO(today, 1);
  let best: { schedule: T; date: string; time: string | null; start: number } | null = null;
  for (const schedule of schedules) {
    if (isTerminalStatus(schedule as never)) continue;
    const date = dayOf(schedule);
    if (!date || date < today) continue;
    const time = clockOf(schedule);
    const start = zonedTimeToMs(date, time ?? '00:00', timeZone);
    if (!best || start < best.start || (start === best.start && schedule.id < best.schedule.id)) best = { schedule, date, time, start };
  }
  if (!best) return null;

  const { schedule, date, time, start } = best;
  const late = date === today && time !== null && start < now;
  const dayLabel = date === today ? 'Hoje' : date === tomorrow ? 'Amanhã' : `${date.slice(8, 10)}/${date.slice(5, 7)}`;
  const parts = [schedule.serviceType, schedule.confirmedDate ? null : 'data solicitada', late ? 'em aberto, o horário já passou' : null].filter(Boolean) as string[];
  const detail = parts.length > 0 ? `${parts[0]}${parts.length > 1 ? ` · ${parts.slice(1).join(' · ')}` : ''}` : '';
  return { schedule, date, time, late, label: time ? `${dayLabel}, ${time}` : dayLabel, detail: detail.charAt(0).toUpperCase() + detail.slice(1) };
}

/* ---------- Cadastro ---------- */

/** Data de cadastro; valor ausente ou que não é uma data razoável mostra "Não informado". */
export function createdAtLabel(value: unknown, now: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < Date.UTC(2000, 0, 1) || value > now + 24 * HOUR_MS) return NOT_INFORMED;
  return timeFormatter(COMPANY_TIMEZONE, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(value);
}

/* ---------- Faixa de situação ---------- */

export interface StripItem {
  key: 'communication' | 'battery' | 'blocking' | 'service';
  label: string;
  /** Leitura ainda em andamento: a faixa mostra um esqueleto no lugar do valor. */
  loading?: boolean;
  reading?: StatusReading;
  /** Leitura que falhou e pode ser repetida só para este item. */
  retryPart?: RecordPart;
}

interface StripInput {
  vehicle: Pick<Vehicle, 'lastPosition' | 'trackerId'>;
  tag: PartState<Pick<Tag, 'type' | 'lastBattery'> | null>;
  schedules: PartState<ServiceSchedule[]>;
  blocking: PartState<BlockingResult>;
}

/** Os quatro itens da faixa. Sem dado, cada um diz "Sem informação" (ou por que não há), nunca um valor inventado. */
export function buildStripItems({ vehicle, tag, schedules, blocking }: StripInput, now: number): StripItem[] {
  const communication = communicationStatus(vehicle.lastPosition, now);

  const tagData = tag.state === 'ready' ? tag.data : null;
  const battery = batteryStatus(vehicle.lastPosition, tagData, now);
  const batteryItem: StripItem = battery.value === NO_INFO && tag.state === 'loading'
    ? { key: 'battery', label: 'Bateria', loading: true }
    : { key: 'battery', label: 'Bateria', reading: battery };

  let blockingItem: StripItem;
  const label = 'Último comando de bloqueio';
  if (!vehicle.trackerId) blockingItem = { key: 'blocking', label, reading: lastCommandStatus({ hasTracker: false, result: null }, now) };
  else if (blocking.state === 'loading') blockingItem = { key: 'blocking', label, loading: true };
  else if (blocking.state === 'ready') {
    blockingItem = { key: 'blocking', label, reading: lastCommandStatus({ hasTracker: true, result: blocking.data }, now), ...(blocking.data.kind === 'unavailable' ? { retryPart: 'blocking' as const } : {}) };
  }
  else blockingItem = { key: 'blocking', label, reading: lastCommandStatus({ hasTracker: true, result: { kind: 'unavailable' } }, now), retryPart: 'blocking' };

  let serviceItem: StripItem;
  const serviceLabel = 'Próximo serviço';
  if (schedules.state === 'loading') serviceItem = { key: 'service', label: serviceLabel, loading: true };
  else if (schedules.state === 'error') serviceItem = { key: 'service', label: serviceLabel, reading: { value: 'Não foi possível consultar', tone: 'warning' }, retryPart: 'schedules' };
  else if (schedules.state === 'denied' || schedules.state === 'skipped') {
    serviceItem = { key: 'service', label: serviceLabel, reading: { value: NO_INFO, hint: 'Agendamentos não estão disponíveis para este perfil ou empresa.', tone: 'neutral' } };
  } else {
    const next = nextService(schedules.data, now);
    serviceItem = {
      key: 'service', label: serviceLabel,
      reading: next
        ? { value: next.label, hint: next.detail || undefined, tone: next.late ? 'warning' : 'neutral' }
        : { value: 'Nenhum serviço agendado', tone: 'neutral' },
    };
  }

  return [
    { key: 'communication', label: 'Comunicação', reading: communication },
    batteryItem,
    blockingItem,
    serviceItem,
  ];
}
