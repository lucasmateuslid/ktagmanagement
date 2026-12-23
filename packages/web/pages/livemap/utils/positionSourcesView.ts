import { DIVERGENCE_ACTIVE_WINDOW_MS, DIVERGENCE_DISTANCE_M, formatDistance, type PositionDivergence } from '@ktag/shared';

export interface DivergenceNotice { tone: 'warning' | 'info' | 'success'; title: string; text: string }

const skewText = (ms: number) => ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`;

/**
 * Texto do aviso de divergência entre tag e rastreador. `null` quando não há nada a dizer (veículo com uma fonte só).
 * "Divergente" é um alerta; "parada" e "horários distantes" são só avisos de que NÃO dá para comparar.
 */
export function divergenceNotice(divergence: PositionDivergence): DivergenceNotice | null {
  switch (divergence.state) {
    case 'single': return null;
    case 'diverged':
      return { tone: 'warning', title: `Tag e rastreador divergem em ${formatDistance(divergence.distanceM!)}`,
        text: `Passam de ${formatDistance(divergence.toleranceM ?? DIVERGENCE_DISTANCE_M)} entre as duas posições, com ${skewText(divergence.skewMs ?? 0)} de diferença de horário. Confira se os dois equipamentos estão no mesmo veículo.` };
    case 'aligned':
      return { tone: 'success', title: 'Tag e rastreador coerentes', text: `As duas posições estão a ${formatDistance(divergence.distanceM!)} uma da outra.` };
    case 'inactive':
      return { tone: 'info', title: 'Sem comparação: uma fonte parada',
        text: `Uma das fontes está sem posição há mais de ${DIVERGENCE_ACTIVE_WINDOW_MS / 60_000} min. Isso é falta de comunicação, não divergência.` };
    case 'skewed':
      return { tone: 'info', title: 'Sem comparação: horários distantes',
        text: `As posições foram registradas com ${skewText(divergence.skewMs ?? 0)} de diferença; com o veículo em movimento a comparação daria falso alarme.` };
  }
}
