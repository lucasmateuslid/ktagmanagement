// @vitest-environment jsdom

import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { BottomNav } from './bottom-nav';

afterEach(cleanup);
const items = [{ to: '/vehicles', label: 'Frota', icon: <i /> }, { to: '/map', label: 'Mapa', icon: <i /> }, { to: '/contato', label: 'Contato', icon: <i /> }];

describe('BottomNav', () => {
  it('o marcador desliza para a aba da rota atual', () => {
    const { container } = render(<MemoryRouter initialEntries={['/contato']}><BottomNav items={items} /></MemoryRouter>);
    const marker = container.querySelector('nav span[aria-hidden]') as HTMLElement;
    expect(marker.style.transform).toBe('translateX(200%)');
    expect(marker.style.opacity).toBe('1');
    expect(screen.getByRole('link', { name: 'Contato' }).getAttribute('aria-current')).toBe('page');
  });
  it('sem aba ativa, o marcador some', () => {
    const { container } = render(<MemoryRouter initialEntries={['/outra']}><BottomNav items={items} /></MemoryRouter>);
    expect((container.querySelector('nav span[aria-hidden]') as HTMLElement).style.opacity).toBe('0');
  });
});
