// @vitest-environment jsdom

import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dock, type DockItem } from './fancy-dock';

afterEach(cleanup);
const base: DockItem[] = [
  { to: '/vehicles', label: 'Frota', icon: <i /> },
  { to: '/map', label: 'Mapa', icon: <i /> },
  { to: '/notificacoes', label: 'Avisos', icon: <i />, badge: 3 },
];
const dot = (label: string) => screen.getByRole('link', { name: new RegExp(label) }).querySelector('[data-dock-dot]') as HTMLElement;

describe('Dock (toque)', () => {
  it('a aba da rota atual fica ativa: aria-current, ícone cheio e ponto visível', () => {
    render(<MemoryRouter initialEntries={['/map']}><Dock items={base} /></MemoryRouter>);
    const map = screen.getByRole('link', { name: 'Mapa' });
    expect(map.getAttribute('aria-current')).toBe('page');
    expect(map.querySelector('span')!.className).toMatch(/bg-accent/);
    expect(dot('Mapa').className).toMatch(/opacity-100/);
    expect(dot('Frota').className).toMatch(/opacity-0/);
    expect(screen.getByRole('link', { name: 'Frota' }).getAttribute('aria-current')).toBeNull();
  });

  it('nenhum comportamento de hover: sem handlers de ponteiro e sem tamanho calculado', () => {
    const { container } = render(<MemoryRouter><Dock items={base} /></MemoryRouter>);
    const shelf = container.querySelector('ul') as HTMLElement;
    expect(shelf.getAttribute('onpointermove')).toBeNull();
    expect(container.querySelectorAll('[style*="width"]').length).toBe(0);
  });

  it('cada aba tem alvo de toque de pelo menos 44px e a barra respeita a safe area', () => {
    const { container } = render(<MemoryRouter><Dock items={base} /></MemoryRouter>);
    for (const link of screen.getAllByRole('link')) expect(link.className).toMatch(/min-h-11/);
    expect(container.querySelector('nav')!.className).toMatch(/pb-\[env\(safe-area-inset-bottom\)\]/);
    expect(container.querySelector('nav')!.className).toMatch(/md:hidden/);
  });

  it('o contador de não lidas aparece e é lido por leitor de tela', () => {
    render(<MemoryRouter><Dock items={base} /></MemoryRouter>);
    expect(screen.getByRole('link', { name: /Avisos\s*, 3 não lidas/ })).toBeTruthy();
  });

  it('aba de ação chama o clique e marca o ativo por `active`', () => {
    const open = vi.fn();
    render(<MemoryRouter><Dock items={[{ label: 'Conta', icon: <i />, onClick: open, active: true }]} /></MemoryRouter>);
    const button = screen.getByRole('button', { name: 'Conta' });
    fireEvent.click(button);
    expect(open).toHaveBeenCalledTimes(1);
    expect(button.querySelector('[data-dock-dot]')!.className).toMatch(/opacity-100/);
  });

  it('sem nomes embaixo (showLabels=false): o nome fica só para leitor de tela', () => {
    render(<MemoryRouter><Dock items={base} showLabels={false} /></MemoryRouter>);
    const link = screen.getByRole('link', { name: 'Frota' });
    expect(link.querySelector('.sr-only')?.textContent).toBe('Frota');
    expect(link.textContent).toBe('Frota');
    expect(link.querySelector('.text-2xs')).toBeNull();
  });
});
