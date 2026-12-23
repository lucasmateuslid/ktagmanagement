import { describe, expect, it } from 'vitest';
import { toFirestorePatch } from './firestorePatch';

const D = Symbol('delete');

describe('toFirestorePatch', () => {
  it('undefined vira o sentinela de exclusão e null é mantido', () => {
    expect(toFirestorePatch({ a: 1, b: undefined, c: null }, D)).toEqual({ a: 1, b: D, c: null });
  });
  it('não altera o objeto de entrada', () => {
    const input = { a: undefined as number | undefined };
    toFirestorePatch(input, D);
    expect(input).toEqual({ a: undefined });
  });
  it('mantém false, zero e texto vazio', () => {
    expect(toFirestorePatch({ a: false, b: 0, c: '' }, D)).toEqual({ a: false, b: 0, c: '' });
  });
});
