/** Intervalo da rodada de leitura das K-TAG (relatório da frota). Configurável por KTAG_POLL_INTERVAL_MS. */
export const DEFAULT_KTAG_POLL_MS = 15 * 60_000;

export function ktagPollIntervalMs(env: Record<string, string | undefined> = process.env): number {
  const value = Number(env.KTAG_POLL_INTERVAL_MS ?? DEFAULT_KTAG_POLL_MS);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_KTAG_POLL_MS;
}
