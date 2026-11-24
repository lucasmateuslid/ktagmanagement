// @vitest-environment jsdom

import * as React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Alert } from './alert';
import { Button } from './button';
import { ConfirmDialog } from './confirm-dialog';
import { IconButton } from './icon-button';
import { Switch } from './switch';
import { Tabs } from './tabs';
import { ToastProvider, useToast } from './toast';
import { Tooltip } from './tooltip';
import { KpiCard, SectionHeader } from './primitives';

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('Button', () => {
  it('loading: aria-busy, desabilitado e sem layout shift (conteúdo continua no fluxo)', () => {
    render(<Button loading>Salvar</Button>);
    const btn = screen.getByRole('button');
    expect(btn.getAttribute('aria-busy')).toBe('true');
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(btn.textContent).toContain('Salvar');
  });

  it('não usa altura menor que 40px (sem h-9) nem sombra colorida', () => {
    render(<Button size="sm">Ok</Button>);
    const cls = screen.getByRole('button').className;
    expect(cls).not.toMatch(/\bh-9\b/);
    expect(cls).toContain('h-10');
    expect(cls).not.toMatch(/glow/);
  });
});

describe('IconButton', () => {
  it('expõe o aria-label e tem alvo de 40px', () => {
    render(<IconButton aria-label="Excluir" icon={<span>x</span>} />);
    const btn = screen.getByRole('button', { name: 'Excluir' });
    expect(btn.className).toContain('h-10');
    expect(btn.className).toContain('w-10');
  });
});

describe('Tabs', () => {
  const tabs = [
    { key: 'a', label: 'Primeira', content: <p>conteudo a</p> },
    { key: 'b', label: 'Segunda', content: <p>conteudo b</p> },
    { key: 'c', label: 'Terceira', content: <p>conteudo c</p>, disabled: true },
  ];
  function Harness() {
    const [v, setV] = React.useState('a');
    return <Tabs tabs={tabs} value={v} onChange={setV} aria-label="Seções" />;
  }

  it('tem roles tablist/tab/tabpanel e navega com setas (pulando desabilitadas)', () => {
    render(<Harness />);
    expect(screen.getByRole('tablist', { name: 'Seções' })).toBeTruthy();
    const [first, second] = screen.getAllByRole('tab');
    expect(first.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').textContent).toBe('conteudo a');
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(second.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').textContent).toBe('conteudo b');
    fireEvent.keyDown(second, { key: 'ArrowRight' });
    expect(first.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(first, { key: 'End' });
    expect(second.getAttribute('aria-selected')).toBe('true');
  });
});

describe('Switch', () => {
  it('alterna com clique e expõe role=switch/aria-checked', () => {
    const onChange = vi.fn();
    render(<Switch checked={false} onChange={onChange}>Alertas</Switch>);
    const sw = screen.getByRole('switch', { name: 'Alertas' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('Alert', () => {
  it('danger usa role=alert; info usa role=status', () => {
    render(<><Alert tone="danger" title="Falhou">x</Alert><Alert tone="info">y</Alert></>);
    expect(screen.getByRole('alert').textContent).toContain('Falhou');
    expect(screen.getByRole('status').textContent).toContain('y');
  });
});

describe('Tooltip', () => {
  it('abre com foco, liga aria-describedby e fecha com Esc', () => {
    render(<Tooltip content="Dica"><button type="button">Alvo</button></Tooltip>);
    const btn = screen.getByRole('button', { name: 'Alvo' });
    act(() => { btn.focus(); fireEvent.focus(btn); });
    return new Promise<void>((resolve) => setTimeout(() => {
      const tip = screen.getByRole('tooltip');
      expect(tip.textContent).toBe('Dica');
      expect(btn.getAttribute('aria-describedby')).toBe(tip.id);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('tooltip')).toBeNull();
      resolve();
    }, 20));
  });
});

describe('Toast', () => {
  function Trigger() {
    const { toast } = useToast();
    return <button type="button" onClick={() => toast.success('Salvo', 'Tudo certo')}>disparar</button>;
  }
  it('mostra em região aria-live e some sozinho', () => {
    vi.useFakeTimers();
    render(<ToastProvider><Trigger /></ToastProvider>);
    fireEvent.click(screen.getByText('disparar'));
    const region = screen.getByRole('region', { name: 'Notificações' });
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(screen.getByText('Salvo')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(5100); });
    expect(screen.queryByText('Salvo')).toBeNull();
  });
});

describe('ConfirmDialog', () => {
  it('abre como alertdialog, confirma e mostra erro inline se falhar', async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error('Sem permissão'));
    const onClose = vi.fn();
    render(<ConfirmDialog open title="Excluir cliente?" description="Ação permanente" confirmLabel="Excluir" onConfirm={onConfirm} onClose={onClose} />);
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Excluir' })); });
    expect(onConfirm).toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Sem permissão');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Sem eyebrow', () => {
  it('SectionHeader é título simples (h2) sem barra de destaque', () => {
    const { container } = render(<SectionHeader>Dados do veículo</SectionHeader>);
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Dados do veículo');
    expect(container.innerHTML).not.toContain('m-section-head__bar');
    expect(container.innerHTML).not.toMatch(/uppercase|tracking-(wide|widest|mega)/);
  });

  it('KpiCard: rótulo caption fg-2 e valor display semibold, sem hero', () => {
    const { container } = render(<KpiCard hero label="Em aberto" value="12" />);
    expect(container.innerHTML).toContain('text-caption');
    expect(container.innerHTML).toContain('font-semibold');
    expect(container.innerHTML).not.toContain('hero-dark');
  });
});
