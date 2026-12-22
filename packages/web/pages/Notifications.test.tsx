// @vitest-environment jsdom

import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppNotification } from '../types';

const state = { notifications: [] as AppNotification[] };
const markAsRead = vi.fn(); const markAllAsRead = vi.fn(); const clearAll = vi.fn();
vi.mock('../contexts/NotificationContext', () => ({
  useNotification: () => ({ notifications: state.notifications, unreadCount: state.notifications.filter(n => !n.read).length, markAsRead, markAllAsRead, clearAll }),
}));

import { Notifications } from './Notifications';

const note = (id: string, read: boolean, title = `Aviso ${id}`): AppNotification => ({ id, type: 'info', title, message: 'Mensagem', timestamp: Date.now(), read });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('página de notificações', () => {
  it('separa não lidas e lidas e deixa marcar como lida', () => {
    state.notifications = [note('1', false), note('2', true)];
    render(<MemoryRouter><Notifications /></MemoryRouter>);
    expect(screen.getByText('Aviso 1')).toBeTruthy();
    expect(screen.queryByText('Aviso 2')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Marcar como lida$/ }));
    expect(markAsRead).toHaveBeenCalledWith('1');
    fireEvent.click(screen.getByRole('tab', { name: 'Lidas' }));
    expect(screen.getByText('Aviso 2')).toBeTruthy();
  });
  it('sem nada, mostra um estado vazio em vez de tela em branco', () => {
    state.notifications = [];
    render(<MemoryRouter><Notifications /></MemoryRouter>);
    expect(screen.getByText('Tudo em dia')).toBeTruthy();
  });
  it('marcar todas chama o contexto', () => {
    state.notifications = [note('1', false), note('2', false)];
    render(<MemoryRouter><Notifications /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como lidas' }));
    expect(markAllAsRead).toHaveBeenCalled();
  });
});
