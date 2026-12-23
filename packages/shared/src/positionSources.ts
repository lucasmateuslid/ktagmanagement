/**
 * Veículo com tag e rastreador ao mesmo tempo: cada equipamento tem a própria posição, e as duas aparecem.
 * Este módulo concentra as duas regras que front e backend precisam concordar:
 *  1. qual das duas é a principal (o rastreador; a tag é a redundância e assume se o rastreador ficar mudo);
 *  2. quando as duas posições divergem (e quando NÃO dá para dizer que divergem).
 */

/** Prefixo do id de posição de um rastreador: `tracker:<trackerId>`. A tag usa o próprio id. */
export const TRACKER_POSITION_PREFIX = 'tracker:';

export const trackerPositionId = (trackerId: string) => `${TRACKER_POSITION_PREFIX}${trackerId}`;
export const isTrackerPositionId = (id: string | null | undefined): boolean => Boolean(id && id.startsWith(TRACKER_POSITION_PREFIX));

export type PositionSource = 'tag' | 'tracker';
export const positionSourceOf = (id: string | null | undefined): PositionSource => (isTrackerPositionId(id) ? 'tracker' : 'tag');
export const POSITION_SOURCE_LABEL: Record<PositionSource, string> = { tag: 'Tag', tracker: 'Rastreador' };
/** Papel de cada fonte quando o veículo tem as duas. */
export const POSITION_SOURCE_ROLE: Record<PositionSource, string> = { tag: 'Redundância', tracker: 'Principal' };

/** Mínimo que a regra precisa de uma posição. `speed` está em nós (formato do Traccar). */
export interface SourcePosition { lat: number; lon: number; timestamp: number; speed?: number | null }

export const hasValidSourcePosition = (point: Partial<SourcePosition> | null | undefined): point is SourcePosition =>
  Boolean(point) && Number.isFinite(point!.timestamp) && Number(point!.timestamp) > 0
  && Number.isFinite(point!.lat) && Math.abs(Number(point!.lat)) <= 90
  && Number.isFinite(point!.lon) && Math.abs(Number(point!.lon)) <= 180;

/** Tempo sem posição do rastreador, a partir do qual a tag (se continuar reportando) assume como principal. */
export const PRIMARY_FAILOVER_DEFAULT_MS = 15 * 60_000;

/**
 * Converte o valor configurado (minutos, vindo de variável de ambiente) em milissegundos. Vazio ou inválido usa o padrão
 * (15 min); `0` desliga a troca (o rastreador é sempre a principal).
 */
export function failoverMsFromMinutes(minutes: unknown): number {
  if (minutes === undefined || minutes === null || String(minutes).trim() === '') return PRIMARY_FAILOVER_DEFAULT_MS;
  const value = Number(minutes);
  if (!Number.isFinite(value) || value < 0) return PRIMARY_FAILOVER_DEFAULT_MS;
  return value === 0 ? 0 : value * 60_000;
}

/**
 * Posição principal do veículo. É o RASTREADOR sempre que ele tem posição válida (mesmo que a da tag seja mais nova);
 * a tag é a redundância. Única exceção, a contingência: se o rastreador está sem posição há mais que `failoverMs`
 * (padrão 15 min) E a tag tem uma posição mais nova que a dele, a tag assume. Quando o rastreador volta a comunicar ele
 * volta a ser a principal. `failoverMs` 0 desliga a contingência. Sem rastreador válido, vale a tag; sem nenhuma, `null`.
 * Posição inválida é ignorada. É a ÚNICA regra de escolha do sistema.
 */
export function primaryPosition<T extends Partial<SourcePosition>>(
  tag: T | null | undefined, tracker: T | null | undefined, now = Date.now(), failoverMs = PRIMARY_FAILOVER_DEFAULT_MS,
): T | null {
  if (hasValidSourcePosition(tracker)) {
    const trackerSilent = failoverMs > 0 && now - tracker.timestamp > failoverMs;
    if (trackerSilent && hasValidSourcePosition(tag) && tag.timestamp > tracker.timestamp) return tag;
    return tracker;
  }
  return hasValidSourcePosition(tag) ? tag : null;
}

/** Fonte da posição principal (`primaryPosition`), ou `null` sem nenhuma posição. */
export function primarySource<T extends Partial<SourcePosition>>(
  tag: T | null | undefined, tracker: T | null | undefined, now = Date.now(), failoverMs = PRIMARY_FAILOVER_DEFAULT_MS,
): PositionSource | null {
  const chosen = primaryPosition(tag, tracker, now, failoverMs);
  return !chosen ? null : chosen === tracker ? 'tracker' : 'tag';
}

/** A tag assumiu: o veículo tem rastreador com posição, mas a principal é a da tag (contingência). */
export const isTagFailover = <T extends Partial<SourcePosition>>(tag: T | null | undefined, tracker: T | null | undefined, now = Date.now(), failoverMs = PRIMARY_FAILOVER_DEFAULT_MS) =>
  hasValidSourcePosition(tracker) && primarySource(tag, tracker, now, failoverMs) === 'tag';

/** Distância em metros entre dois pontos (haversine). */
export function distanceMeters(a: Pick<SourcePosition, 'lat' | 'lon'>, b: Pick<SourcePosition, 'lat' | 'lon'>): number {
  const radius = 6_371_000; const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad; const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return radius * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Acima disto (somado ao quanto o veículo pode ter andado entre os dois horários) as fontes divergem. */
export const DIVERGENCE_DISTANCE_M = 100;
/** Uma fonte sem posição há mais que isto está "parada": não há o que comparar com a outra. */
export const DIVERGENCE_ACTIVE_WINDOW_MS = 15 * 60_000;
/** Diferença de horário máxima para comparar quando a velocidade é conhecida (a tolerância cresce com ela). */
export const DIVERGENCE_MAX_SKEW_MS = 3 * 60_000;
/** Diferença de horário máxima para comparar quando NÃO há velocidade: sem ela só vale a régua estrita. */
export const DIVERGENCE_MAX_SKEW_NO_SPEED_MS = 30_000;
const KNOT_MS = 0.514444;

export type DivergenceState =
  /** Só uma das fontes tem posição (ou o veículo só tem um equipamento). */
  | 'single'
  /** Uma das fontes está parada há mais de 15 min: não é divergência, é falta de comunicação. */
  | 'inactive'
  /** As duas comunicaram, mas em horários distantes demais para comparar sem arriscar falso alarme. */
  | 'skewed'
  | 'aligned'
  | 'diverged';

export interface PositionDivergence {
  state: DivergenceState;
  distanceM: number | null;
  /** Diferença absoluta entre os horários das duas posições. */
  skewMs: number | null;
  /** Distância acima da qual contou como divergente (100 m + deslocamento possível). */
  toleranceM: number | null;
}

const none = (state: DivergenceState, extra: Partial<PositionDivergence> = {}): PositionDivergence =>
  ({ state, distanceM: null, skewMs: null, toleranceM: null, ...extra });

/**
 * Compara a posição da tag com a do rastreador.
 * O risco é o falso alarme: um veículo andando a 60 km/h percorre 1 km em 1 min, então duas posições
 * de horários diferentes nunca coincidem. Por isso só se compara com as duas fontes recentes e perto
 * no tempo, e a tolerância soma o que o veículo pode ter andado entre os dois horários.
 */
export function positionDivergence(
  tag: Partial<SourcePosition> | null | undefined,
  tracker: Partial<SourcePosition> | null | undefined,
  now = Date.now(),
  limitM = DIVERGENCE_DISTANCE_M,
): PositionDivergence {
  if (!hasValidSourcePosition(tag) || !hasValidSourcePosition(tracker)) return none('single');
  const skewMs = Math.abs(tag.timestamp - tracker.timestamp);
  const distanceM = distanceMeters(tag, tracker);
  const stale = (point: SourcePosition) => now - point.timestamp > DIVERGENCE_ACTIVE_WINDOW_MS;
  if (stale(tag) || stale(tracker)) return none('inactive', { distanceM, skewMs });
  const knownSpeed = (point: SourcePosition) => point.speed != null && Number.isFinite(Number(point.speed));
  const speedKnown = knownSpeed(tag) || knownSpeed(tracker);
  const knots = Math.max(knownSpeed(tag) ? Number(tag.speed) : 0, knownSpeed(tracker) ? Number(tracker.speed) : 0);
  const maxSkew = speedKnown ? DIVERGENCE_MAX_SKEW_MS : DIVERGENCE_MAX_SKEW_NO_SPEED_MS;
  if (skewMs > maxSkew) return none('skewed', { distanceM, skewMs });
  const toleranceM = limitM + knots * KNOT_MS * (skewMs / 1000);
  return { state: distanceM > toleranceM ? 'diverged' : 'aligned', distanceM, skewMs, toleranceM };
}

/** "120 m" / "1,4 km": texto curto para selos e alertas. */
export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters)) return '—';
  return meters < 1000 ? `${Math.round(meters)} m` : `${(Math.round(meters / 100) / 10).toFixed(1).replace('.', ',')} km`;
}
