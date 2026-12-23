import { describe, expect, it } from 'vitest';
import type { PositionDivergence } from '@ktag/shared';
import { divergenceNotice } from './positionSourcesView';

const d = (state: PositionDivergence['state'], extra: Partial<PositionDivergence> = {}): PositionDivergence => ({ state, distanceM: null, skewMs: null, toleranceM: null, ...extra });

describe('aviso de divergência', () => {
  it('só alerta (warning) quando diverge, com distância e diferença de horário', () => {
    const notice = divergenceNotice(d('diverged', { distanceM: 1450, skewMs: 90_000, toleranceM: 100 }));
    expect(notice?.tone).toBe('warning');
    expect(notice?.title).toBe('Tag e rastreador divergem em 1,5 km');
    expect(notice?.text).toContain('2 min');
  });

  it('fonte parada e horários distantes são avisos de que não dá para comparar, nunca alerta', () => {
    expect(divergenceNotice(d('inactive'))?.tone).toBe('info');
    expect(divergenceNotice(d('inactive'))?.text).toContain('15 min');
    expect(divergenceNotice(d('skewed', { skewMs: 45_000 }))?.tone).toBe('info');
    expect(divergenceNotice(d('skewed', { skewMs: 45_000 }))?.text).toContain('45 s');
  });

  it('coerente é sucesso e veículo com uma fonte só não tem aviso', () => {
    expect(divergenceNotice(d('aligned', { distanceM: 12 }))?.tone).toBe('success');
    expect(divergenceNotice(d('single'))).toBeNull();
  });
});
