// @vitest-environment jsdom

import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { classifySnapshot, getReadState, reportRead, resetReadHealth, useReadHealth } from './readHealth';

beforeEach(() => resetReadHealth());
afterEach(() => cleanup());

describe('classifySnapshot', () => {
  it('servidor com dados ou vazio de verdade é ok', () => {
    expect(classifySnapshot({ empty: false, fromCache: false })).toBe('ok');
    expect(classifySnapshot({ empty: true, fromCache: false })).toBe('ok');
  });
  it('cópia local com dados é stale; cópia local vazia é failed', () => {
    expect(classifySnapshot({ empty: false, fromCache: true })).toBe('stale');
    expect(classifySnapshot({ empty: true, fromCache: true })).toBe('failed');
  });
});

describe('registro de saúde', () => {
  it('guarda o último estado por coleção', () => {
    expect(getReadState('tags')).toBeUndefined();
    reportRead('tags', 'failed');
    expect(getReadState('tags')).toBe('failed');
    reportRead('tags', 'ok');
    expect(getReadState('tags')).toBe('ok');
  });

  it('avisa assinantes e failed seguido de ok limpa o aviso', () => {
    const { result } = renderHook(() => useReadHealth(['tags', 'vehicles']));
    expect(result.current).toEqual({ failed: [], stale: [], ok: true });
    act(() => reportRead('tags', 'failed'));
    expect(result.current.failed).toEqual(['tags']);
    expect(result.current.ok).toBe(false);
    act(() => reportRead('vehicles', 'stale'));
    expect(result.current.stale).toEqual(['vehicles']);
    act(() => { reportRead('tags', 'ok'); reportRead('vehicles', 'ok'); });
    expect(result.current).toEqual({ failed: [], stale: [], ok: true });
  });

  it('denied não conta como failed nem stale', () => {
    const { result } = renderHook(() => useReadHealth(['users']));
    act(() => reportRead('users', 'denied'));
    expect(getReadState('users')).toBe('denied');
    expect(result.current).toEqual({ failed: [], stale: [], ok: true });
  });

  it('só considera as coleções pedidas', () => {
    const { result } = renderHook(() => useReadHealth(['tags']));
    act(() => reportRead('clients', 'failed'));
    expect(result.current.ok).toBe(true);
  });

  it('é estável com array inline: não re-renderiza sem mudança e devolve a mesma referência', () => {
    let renders = 0;
    const { result, rerender } = renderHook(() => { renders += 1; return useReadHealth(['tags', 'vehicles']); });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
    const before = renders;
    act(() => reportRead('tags', 'ok'));
    act(() => reportRead('clients', 'failed'));
    expect(renders).toBe(before);
    expect(result.current).toBe(first);
  });

  it('o mesmo estado reportado de novo não notifica', () => {
    const listener = vi.fn();
    const { result } = renderHook(() => { listener(); return useReadHealth(['tags']); });
    act(() => reportRead('tags', 'failed'));
    const calls = listener.mock.calls.length;
    const snap = result.current;
    act(() => reportRead('tags', 'failed'));
    expect(listener.mock.calls.length).toBe(calls);
    expect(result.current).toBe(snap);
  });
});
