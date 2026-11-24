// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CriticalAlertsBar } from './ShellBanners';

afterEach(cleanup);

describe('CriticalAlertsBar', () => {
  it('não renderiza nada sem alertas', () => {
    const { container } = render(<CriticalAlertsBar alerts={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('mostra um único alerta em uma linha, sem botão', () => {
    render(<CriticalAlertsBar alerts={['Sem comunicação há 30 min']} />);
    expect(screen.getByRole('alert').textContent).toContain('Sem comunicação há 30 min');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('resume vários alertas em uma linha e abre a lista completa sob demanda', () => {
    render(<CriticalAlertsBar alerts={['A requer ação', 'B requer ação', 'C requer ação']} />);
    expect(screen.getByText('3 alertas críticos.')).toBeTruthy();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    const toggle = screen.getByRole('button', { name: 'Ver todos' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Ocultar' }).getAttribute('aria-expanded')).toBe('true');
  });
});
