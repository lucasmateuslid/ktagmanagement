// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reportRead, resetReadHealth } from '../lib/readHealth';
import { ReadStatusAlert } from './ReadStatusAlert';

beforeEach(() => resetReadHealth());
afterEach(() => cleanup());

describe('ReadStatusAlert', () => {
  it('não mostra nada quando tudo está ok, nem com denied', () => {
    reportRead('tags', 'ok');
    reportRead('users', 'denied');
    const { container } = render(<ReadStatusAlert sources={['tags', 'users']} onRetry={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it('failed: aviso de erro com os nomes em português', () => {
    reportRead('vehicles', 'failed');
    reportRead('tags', 'failed');
    render(<ReadStatusAlert sources={['vehicles', 'tags']} onRetry={vi.fn()} />);
    expect(screen.getByText('Não foi possível carregar os dados')).toBeTruthy();
    expect(screen.getByText('Sem resposta para: veículos, tags. O que aparece aqui pode estar incompleto.')).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Tentar novamente/ })).toBeTruthy();
  });

  it('só stale: aviso de dados desatualizados', () => {
    reportRead('clients', 'stale');
    render(<ReadStatusAlert sources={['clients']} onRetry={vi.fn()} />);
    expect(screen.getByText('Dados podem estar desatualizados')).toBeTruthy();
    expect(screen.getByText('Mostrando a última cópia de: clientes.')).toBeTruthy();
  });

  it('failed vence stale', () => {
    reportRead('clients', 'stale');
    reportRead('tags', 'failed');
    render(<ReadStatusAlert sources={['clients', 'tags']} onRetry={vi.fn()} />);
    expect(screen.getByText('Não foi possível carregar os dados')).toBeTruthy();
  });

  it('Tentar novamente chama onRetry, fica carregando e bloqueia clique duplo', async () => {
    reportRead('tags', 'failed');
    let finish: () => void = () => {};
    const onRetry = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    render(<ReadStatusAlert sources={['tags']} onRetry={onRetry} />);
    const button = screen.getByRole('button', { name: /Tentar novamente/ });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button').getAttribute('aria-busy')).toBe('true');
    await act(async () => { finish(); });
    await waitFor(() => expect(screen.getByRole('button').getAttribute('aria-busy')).toBeNull());
    fireEvent.click(screen.getByRole('button'));
    expect(onRetry).toHaveBeenCalledTimes(2);
  });

  it('o aviso some sozinho quando a releitura dá certo', async () => {
    reportRead('tags', 'failed');
    const onRetry = vi.fn(async () => { reportRead('tags', 'ok'); });
    const { container } = render(<ReadStatusAlert sources={['tags']} onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }));
    await waitFor(() => expect(container.firstChild).toBeNull());
  });

  it('onRetry que rejeita não quebra e libera o botão', async () => {
    reportRead('tags', 'failed');
    render(<ReadStatusAlert sources={['tags']} onRetry={() => Promise.reject(new Error('x'))} />);
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }));
    await waitFor(() => expect(screen.getByRole('button').getAttribute('aria-busy')).toBeNull());
  });
});
