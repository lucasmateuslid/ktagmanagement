// @vitest-environment jsdom

import * as React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientBottomNav, ClientHeader, ClientMenuDrawer, badgeText } from './ClientShell';

let unread = 0;
vi.mock('../../contexts/NotificationContext', () => ({ useNotification: () => ({ unreadCount: unread }) }));

afterEach(cleanup);

const renderHeader = (onOpenMenu = vi.fn()) => {
  render(<MemoryRouter><ClientHeader firstName="Lucas" onOpenMenu={onOpenMenu} /></MemoryRouter>);
  return onOpenMenu;
};

describe('ClientHeader', () => {
  it('saúda pelo nome', () => {
    unread = 0;
    renderHeader();
    expect(screen.getByRole('heading', { name: 'Olá, Lucas' })).toBeTruthy();
  });

  it('sino e menu são botões de 44 px; o menu abre a gaveta', () => {
    unread = 0;
    const onOpenMenu = renderHeader();
    const bell = screen.getByRole('link', { name: 'Notificações' });
    const menu = screen.getByRole('button', { name: 'Abrir menu' });
    expect(bell.className).toMatch(/h-11 w-11/);
    expect(menu.className).toMatch(/h-11 w-11/);
    fireEvent.click(menu);
    expect(onOpenMenu).toHaveBeenCalledTimes(1);
  });

  it('avisos não lidos aparecem no nome acessível e no contador', () => {
    unread = 120;
    renderHeader();
    const bell = screen.getByRole('link', { name: 'Notificações, 120 não lidas' });
    expect(bell.textContent).toBe('99+');
  });
});

describe('badgeText', () => {
  it('mostra o número até 99 e 99+ acima disso', () => {
    expect(badgeText(3)).toBe('3');
    expect(badgeText(42)).toBe('42');
    expect(badgeText(99)).toBe('99');
    expect(badgeText(100)).toBe('99+');
  });
});

describe('ClientBottomNav', () => {
  it('só Veículos, Mapa e Contato; Avisos e Conta não ficam na Dock', () => {
    render(<MemoryRouter><ClientBottomNav isLockedMode={false} /></MemoryRouter>);
    expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual(['Veículos', 'Mapa', 'Contato']);
    expect(screen.queryByRole('link', { name: /Avisos/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Conta' })).toBeNull();
  });

  it('modo travado: sem Mapa', () => {
    render(<MemoryRouter><ClientBottomNav isLockedMode /></MemoryRouter>);
    expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual(['Veículos', 'Contato']);
  });
});

describe('ClientMenuDrawer', () => {
  it('traz Avisos (com não lidas) e Conta', () => {
    unread = 4;
    render(<MemoryRouter><ClientMenuDrawer open onOpenChange={() => undefined} isLockedMode={false} theme="light" onToggleTheme={() => undefined} onLogout={() => undefined} isGlobalAdmin={false} otherTenants={[]} userName="Lucas" /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Avisos, 4 não lidas' }).getAttribute('href')).toBe('/notificacoes');
    expect(screen.getByRole('link', { name: 'Conta' }).getAttribute('href')).toBe('/settings');
  });
});
