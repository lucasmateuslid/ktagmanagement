import { describe, expect, it } from 'vitest';
import { describeBlockingState } from './VehicleBlockingControls';

describe('describeBlockingState', () => {
  it('sem comando registrado, não afirma nada sobre o estado', () => {
    const state = describeBlockingState(null);
    expect(state.title).toBe('Nenhum comando enviado');
    expect(state.requested).toBeUndefined();
  });
  it('comando enviado vira "solicitado", nunca "bloqueado": o equipamento não confirma', () => {
    const block = describeBlockingState({ action: 'block', status: 'sent', sentAt: Date.UTC(2026, 11, 21, 15, 0) });
    expect(block.title).toBe('Bloqueio solicitado');
    expect(block.requested).toBe('block');
    expect(block.detail).toMatch(/ainda não confirmou/);
    expect(describeBlockingState({ action: 'unblock', status: 'sent', sentAt: 1 }).title).toBe('Desbloqueio solicitado');
  });
  it('falha e resultado incerto não marcam nenhum botão', () => {
    const failed = describeBlockingState({ action: 'block', status: 'failed', failedAt: 1 });
    expect(failed.tone).toBe('bad');
    expect(failed.requested).toBeUndefined();
    const unknown = describeBlockingState({ action: 'block', status: 'unknown' });
    expect(unknown.tone).toBe('warn');
    expect(unknown.requested).toBeUndefined();
  });
});
