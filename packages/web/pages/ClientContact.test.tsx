// @vitest-environment jsdom

import * as React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const getPublicSettings = vi.fn();
vi.mock('../services/storage', () => ({ storage: { getPublicSettings: () => getPublicSettings() } }));

import { ClientContact } from './ClientContact';

afterEach(cleanup);

describe('ClientContact', () => {
  it('mostra só os canais que a empresa cadastrou, com links certos', async () => {
    getPublicSettings.mockResolvedValue({ supportContact: { whatsapp: '(84) 99999-0000', email: 'suporte@empresa.test', hours: 'Seg a sex, 8h às 18h' } });
    render(<ClientContact />);
    await waitFor(() => expect(screen.getByText('WhatsApp')).toBeTruthy());
    expect(screen.getByText('WhatsApp').closest('a')?.getAttribute('href')).toBe('https://wa.me/5584999990000');
    expect(screen.getByText('E-mail').closest('a')?.getAttribute('href')).toBe('mailto:suporte@empresa.test');
    expect(screen.queryByText('Ligar comercial')).toBeNull();
    expect(screen.queryByText('Ligar emergência')).toBeNull();
    expect(screen.getByText('Seg a sex, 8h às 18h')).toBeTruthy();
  });

  it('mostra os dois botões de ligar quando a empresa cadastrou comercial e emergência', async () => {
    getPublicSettings.mockResolvedValue({ supportContact: { phone: '(84) 3000-1234', emergencyPhone: '(84) 99888-7766' } });
    render(<ClientContact />);
    await waitFor(() => expect(screen.getByText('Ligar emergência')).toBeTruthy());
    expect(screen.getByText('Ligar comercial').closest('a')?.getAttribute('href')).toBe('tel:+558430001234');
    expect(screen.getByText('Ligar emergência').closest('a')?.getAttribute('href')).toBe('tel:+5584998887766');
  });

  it('sem contato cadastrado, explica em vez de mostrar tela vazia', async () => {
    getPublicSettings.mockResolvedValue({});
    render(<ClientContact />);
    await waitFor(() => expect(screen.getByText(/ainda não cadastrou os contatos/)).toBeTruthy());
  });
});
