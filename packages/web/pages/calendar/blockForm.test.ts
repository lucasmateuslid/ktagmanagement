import { describe, expect, it } from 'vitest';
import { resolveOperationalConfig } from '@ktag/shared';
import { DEFAULT_BLOCK_REASON, periodSpan, toScheduleBlock, validateBlock, type BlockDraft } from './blockForm';

const draft = (over: Partial<BlockDraft> = {}): BlockDraft => ({ technicianId: 't1', date: '2026-11-24', period: 'CUSTOM', startTime: '08:00', endTime: '09:00', reason: DEFAULT_BLOCK_REASON, ...over });

describe('formulário de bloqueio', () => {
  it('exige motivo e intervalo com fim depois do início', () => {
    expect(validateBlock(draft())).toEqual({});
    expect(validateBlock(draft({ reason: '  ' })).reason).toBeTruthy();
    expect(validateBlock(draft({ endTime: '08:00' })).time).toBeTruthy();
    expect(validateBlock(draft({ period: 'MORNING', startTime: '', endTime: '' }))).toEqual({});
  });

  it('só grava horários no intervalo livre e mantém o id ao editar', () => {
    expect(toScheduleBlock(draft(), () => 'novo')).toEqual({ id: 'novo', technicianId: 't1', date: '2026-11-24', period: 'CUSTOM', reason: DEFAULT_BLOCK_REASON, startTime: '08:00', endTime: '09:00' });
    const day = toScheduleBlock(draft({ id: 'b1', period: 'FULL_DAY', reason: ' Férias ' }), () => 'x');
    expect(day).toEqual({ id: 'b1', technicianId: 't1', date: '2026-11-24', period: 'FULL_DAY', reason: 'Férias' });
  });

  it('mostra a faixa das janelas que o período cobre', () => {
    const config = resolveOperationalConfig();
    expect(periodSpan(config, 'MORNING')).toEqual({ start: '08:00', end: '12:00' });
    expect(periodSpan(config, 'AFTERNOON')).toEqual({ start: '13:00', end: '17:00' });
    expect(periodSpan(config, 'FULL_DAY')?.start).toBe('08:00');
    expect(periodSpan(config, 'CUSTOM')).toBeNull();
  });
});
