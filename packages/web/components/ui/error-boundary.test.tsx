// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ErrorBoundary } from './error-boundary';

afterEach(cleanup);

function Bomb({ explode }: { explode: boolean }) {
  if (explode) throw new Error('falhou');
  return <p>conteúdo ok</p>;
}

describe('ErrorBoundary', () => {
  it('mostra mensagem clara em vez de tela em branco e permite tentar de novo', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let explode = true;
    const view = () => <ErrorBoundary><Bomb explode={explode} /></ErrorBoundary>;
    const { rerender } = render(view());
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível abrir esta tela');
    explode = false;
    rerender(view());
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(screen.getByText('conteúdo ok')).toBeTruthy();
  });

  it('descarta o erro quando a chave de reinício (rota) muda', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(<ErrorBoundary resetKey="/a"><Bomb explode /></ErrorBoundary>);
    expect(screen.getByRole('alert')).toBeTruthy();
    rerender(<ErrorBoundary resetKey="/b"><Bomb explode={false} /></ErrorBoundary>);
    expect(screen.getByText('conteúdo ok')).toBeTruthy();
  });

  it('chama onError com o erro capturado', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onError = vi.fn();
    render(<ErrorBoundary onError={onError}><Bomb explode /></ErrorBoundary>);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'falhou' }));
  });
});
