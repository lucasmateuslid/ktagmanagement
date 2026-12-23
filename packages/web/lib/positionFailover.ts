import { failoverMsFromMinutes, isTagFailover, primaryPosition, primarySource, type SourcePosition } from '@ktag/shared';

/**
 * Minutos sem posição do rastreador para a tag assumir como principal (`VITE_POSITION_FAILOVER_MINUTES`; padrão 15;
 * 0 desliga). Precisa ser o mesmo valor de `POSITION_FAILOVER_MINUTES` no backend, senão a tela e o `vehicle.lastPosition`
 * discordam por alguns minutos.
 */
export const POSITION_FAILOVER_MS = failoverMsFromMinutes(import.meta.env.VITE_POSITION_FAILOVER_MINUTES);

type Point = Partial<SourcePosition>;
export const primaryOf = <T extends Point>(tag: T | null | undefined, tracker: T | null | undefined, now = Date.now()): T | null =>
  primaryPosition(tag, tracker, now, POSITION_FAILOVER_MS);
export const primarySourceOf = <T extends Point>(tag: T | null | undefined, tracker: T | null | undefined, now = Date.now()) =>
  primarySource(tag, tracker, now, POSITION_FAILOVER_MS);
export const tagFailoverActive = <T extends Point>(tag: T | null | undefined, tracker: T | null | undefined, now = Date.now()) =>
  isTagFailover(tag, tracker, now, POSITION_FAILOVER_MS);
