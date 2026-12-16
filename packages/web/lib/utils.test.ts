import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('cn (twMerge com tokens do DS)', () => {
  it('mantém tamanho nomeado e cor de texto juntos', () => {
    expect(cn('text-caption text-fg-2')).toBe('text-caption text-fg-2');
    expect(cn('text-2xs font-medium text-fg-1')).toBe('text-2xs font-medium text-fg-1');
  });
  it('resolve conflitos dentro do mesmo grupo (último vence)', () => {
    expect(cn('text-sm text-caption')).toBe('text-caption');
    expect(cn('text-fg-2 text-fg-1')).toBe('text-fg-1');
    expect(cn('z-modal z-popover')).toBe('z-popover');
    expect(cn('shadow-sm shadow-float')).toBe('shadow-float');
    expect(cn('rounded-md rounded-card')).toBe('rounded-card');
  });
});
