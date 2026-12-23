/**
 * Âncora: raio em volta do ponto onde o veículo estava quando foi armada. Se o veículo sair, avisa e (se escolhido) bloqueia.
 * Aqui só a regra, sem Firestore nem Traccar, para ser testada sozinha.
 */
export type AnchorAction = 'notify' | 'notify_block';
export const ANCHOR_RADIUS_MIN_M = 50;
export const ANCHOR_RADIUS_MAX_M = 5000;
/** Folga acima do raio para o ruído do GPS: com a âncora mínima (50 m) só passa de 75 m. */
export const ANCHOR_GPS_TOLERANCE_M = 25;
/** Posições seguidas e diferentes fora do raio antes de disparar: um salto isolado do GPS não bloqueia ninguém. */
export const ANCHOR_CONFIRMATIONS = 2;

export const clampAnchorRadius = (meters: number): number => {
  if (!Number.isFinite(meters)) return 300;
  return Math.min(ANCHOR_RADIUS_MAX_M, Math.max(ANCHOR_RADIUS_MIN_M, Math.round(meters / 10) * 10));
};

export function distanceMeters(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad; const dLon = (bLon - aLon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface AnchorShape { centerLat: number; centerLon: number; radiusM: number; armedAt: number }
export interface AnchorObservation { positionId: string; lat: number; lon: number; valid: boolean; fixMs: number }
export interface AnchorProgress { lastPositionId?: string; outside: number }
export type AnchorIgnored = 'no_position' | 'invalid' | 'before_armed' | 'already_seen';
export interface AnchorStep { progress: AnchorProgress; trigger: boolean; distanceM?: number; ignored?: AnchorIgnored }

/** Uma observação nova: devolve o progresso atualizado e se a âncora deve disparar agora. */
export function stepAnchor(anchor: AnchorShape, progress: AnchorProgress, obs: AnchorObservation | null): AnchorStep {
  if (!obs) return { progress, trigger: false, ignored: 'no_position' };
  if (obs.positionId === progress.lastPositionId) return { progress, trigger: false, ignored: 'already_seen' };
  const seen: AnchorProgress = { ...progress, lastPositionId: obs.positionId };
  if (!obs.valid || !Number.isFinite(obs.lat) || !Number.isFinite(obs.lon) || Math.abs(obs.lat) > 90 || Math.abs(obs.lon) > 180 || (obs.lat === 0 && obs.lon === 0)) return { progress: seen, trigger: false, ignored: 'invalid' };
  // Posição anterior ao armar não conta: o veículo pode ter saído antes de a âncora existir.
  if (!Number.isFinite(obs.fixMs) || obs.fixMs <= anchor.armedAt) return { progress: seen, trigger: false, ignored: 'before_armed' };
  const distanceM = distanceMeters(anchor.centerLat, anchor.centerLon, obs.lat, obs.lon);
  if (distanceM <= anchor.radiusM + ANCHOR_GPS_TOLERANCE_M) return { progress: { ...seen, outside: 0 }, trigger: false, distanceM };
  const outside = progress.outside + 1;
  return { progress: { ...seen, outside }, trigger: outside >= ANCHOR_CONFIRMATIONS, distanceM };
}

export interface AnchorBlockFacts {
  action: AnchorAction;
  tenantBlockingEnabled: boolean; trackerLinked: boolean; blockingDisabled: boolean; profileApproved: boolean;
  /** Âncora criada por cliente: o cliente precisa continuar com acesso e o veículo liberado para bloqueio. */
  createdByClient: boolean; clientAllowed: boolean;
}
/** Motivo de não bloquear na hora do disparo (a autorização pode ter mudado desde que a âncora foi armada); null = pode bloquear. */
export function anchorBlockRefusal(facts: AnchorBlockFacts): string | null {
  if (facts.action !== 'notify_block') return 'A âncora só avisa.';
  if (!facts.tenantBlockingEnabled) return 'Bloqueio não liberado para esta empresa.';
  if (!facts.trackerLinked) return 'Sem rastreador vinculado ao veículo.';
  if (facts.blockingDisabled) return 'Bloqueio desativado neste equipamento.';
  if (!facts.profileApproved) return 'Modelo sem homologação para bloqueio.';
  if (facts.createdByClient && !facts.clientAllowed) return 'Bloqueio deixou de ser autorizado para este veículo.';
  return null;
}
