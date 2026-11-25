import { describe, expect, it } from 'vitest';
import { barClass, getServiceStyle, serviceKind, windowTone, windowUsage, windowVisual } from './serviceStyle';

describe('estilo dos serviços (iguais ao Lock)', () => {
  it('classifica o tipo do serviço', () => {
    expect(serviceKind('Instalação')).toBe('install');
    expect(serviceKind('Instalação com vistoria')).toBe('install');
    expect(serviceKind('Manutenção')).toBe('maintenance');
    expect(serviceKind('Retirada')).toBe('removal');
    expect(serviceKind('Vistoria')).toBe('other');
  });

  it('usa azul, laranja e vermelho; concluído vira verde e vence o tipo', () => {
    expect(getServiceStyle('Instalação', 'Confirmada').bg).toContain('blue');
    expect(getServiceStyle('Manutenção', 'Confirmada').bg).toContain('orange');
    expect(getServiceStyle('Retirada', 'Confirmada').bg).toContain('red');
    expect(getServiceStyle('Retirada', 'Concluída')).toMatchObject({ kind: 'done' });
    expect(getServiceStyle('Retirada', 'Concluída').bg).toContain('emerald');
    expect(getServiceStyle('Vistoria', 'Confirmada').bg).toBe('bg-surface-2');
  });
});

describe('janelas', () => {
  it('calcula a ocupação em % sem passar de 100 e sem dividir por zero', () => {
    expect(windowUsage(4, 3)).toBe(75);
    expect(windowUsage(0, 0)).toBe(0);
    expect(windowUsage(2, 5)).toBe(100);
  });

  it('cor da barra: verde, âmbar a partir de 75 %, vermelho em 100 %', () => {
    expect(barClass(50)).toBe('bg-emerald-500');
    expect(barClass(75)).toBe('bg-yellow-500');
    expect(barClass(100)).toBe('bg-red-500');
  });

  it('tom do cartão: lotado sem vaga, apertado com poucas vagas, livre no resto', () => {
    expect(windowTone(3, 3, 0)).toBe('full');
    expect(windowTone(0, 0, 0)).toBe('full');
    expect(windowTone(10, 8, 2)).toBe('tight');
    expect(windowTone(10, 1, 9)).toBe('free');
  });

  it('o visual vem da faixa (period) e da ordem na faixa, não do código', () => {
    const all = [
      { code: 'X1', period: 'MORNING' as const, startTime: '08:00' },
      { code: 'X2', period: 'MORNING' as const, startTime: '09:00' },
      { code: 'Z9', period: 'AFTERNOON' as const, startTime: '14:00' },
    ];
    const interval = { code: 'AL', period: 'INTERVAL' as const, startTime: '12:00' };
    expect(windowVisual(all[0], all).label).toContain('sky');
    expect(windowVisual(all[1], all).label).toContain('cyan');
    expect(windowVisual(all[2], all).label).toContain('yellow');
    expect(windowVisual(interval, all).label).toContain('surface-2');
  });
});
