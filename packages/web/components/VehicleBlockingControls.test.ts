import { describe, expect, it } from 'vitest';
import { describeScheduled, describeBlockingState } from './VehicleBlockingControls';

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

describe('describeScheduled', () => {
  it('sem agendamento não mostra nada', () => {
    expect(describeScheduled(null)).toBeNull();
    expect(describeScheduled(undefined)).toBeNull();
  });

  it('bloqueio na fila avisa que só sai com o equipamento de volta e o veículo parado', () => {
    const queued = describeScheduled({ action: 'block', expiresAt: Date.UTC(2026, 11, 23, 15, 0) })!;
    expect(queued.title).toBe('Bloqueio na fila');
    expect(queued.detail).toMatch(/Ainda não foi enviado/);
    expect(queued.detail).toMatch(/veículo estar parado/);
    expect(queued.detail).toMatch(/Vale até/);
  });

  it('desbloqueio na fila só espera o equipamento voltar', () => {
    const queued = describeScheduled({ action: 'unblock' })!;
    expect(queued.title).toBe('Desbloqueio na fila');
    expect(queued.detail).not.toMatch(/parado/);
  });
});
