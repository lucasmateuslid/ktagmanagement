import { describe, expect, it } from 'vitest';
import { confirmQuestion, describeScheduled, describeBlockingState } from './VehicleBlockingControls';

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
    expect(block.detail).toMatch(/não confirmou/);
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

  it('bloqueio na fila sai quando o equipamento voltar, sem esperar o veículo parar', () => {
    const queued = describeScheduled({ action: 'block', expiresAt: Date.UTC(2026, 11, 23, 15, 0) })!;
    expect(queued.title).toBe('Bloqueio na fila');
    expect(queued.detail).toMatch(/Sai quando/);
    expect(queued.detail).not.toMatch(/parar|parado/);
    expect(queued.detail).toMatch(/Vale até/);
  });

  it('desbloqueio na fila só espera o equipamento voltar', () => {
    const queued = describeScheduled({ action: 'unblock' })!;
    expect(queued.title).toBe('Desbloqueio na fila');
    expect(queued.detail).not.toMatch(/parado/);
  });
});

describe('confirmQuestion', () => {
  it('veículo em movimento: avisa a velocidade e que o corte depende do rastreador', () => {
    const question = confirmQuestion('block', false, 27);
    expect(question).toMatch(/em movimento \(27 km\/h\)/);
    expect(question).toMatch(/rastreador decide/);
  });
  it('parado, desbloqueio e agendamento não trazem o aviso de movimento', () => {
    expect(confirmQuestion('block', false, null)).not.toMatch(/movimento/);
    expect(confirmQuestion('unblock', false, 27)).not.toMatch(/movimento/);
    expect(confirmQuestion('block', true, null)).toMatch(/mesmo com o veículo em movimento/);
  });
});
