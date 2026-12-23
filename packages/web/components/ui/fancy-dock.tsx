/*
 * Dock — adaptado para toque (celular) a partir do Dock do fancy-ui (react).
 * Origem: https://github.com/RamaHerbin/fancy-ui (react/src/components/dock)
 *
 * MIT License
 *
 * Copyright (c) 2025 RamaHerbin
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 *
 * O que veio do original: a prateleira de vidro (fundo translúcido com blur, borda fina, moldura
 * interna iluminada por cima), os ícones redondos e o ponto indicador da aba atual.
 * O que saiu por ser de desktop: ampliação por cosseno, spotlight e brilho da borda que seguem o mouse
 * (não existe hover no toque). No lugar entram o estado ativo da aba, o ponto indicador sempre visível
 * na aba atual e o feedback de toque (encolhe ao pressionar).
 */
import * as React from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/utils';

export interface DockItem {
  label: string;
  icon: React.ReactNode;
  /** Aba que navega: o estado ativo vem da rota. */
  to?: string;
  end?: boolean;
  /** Aba que age (abre menu, etc.): o estado ativo vem de `active`. */
  onClick?: () => void;
  active?: boolean;
  /** Contador de pendências (ex.: notificações não lidas); some quando 0. */
  badge?: number;
}

export interface DockProps {
  items: DockItem[];
  /** Nome acessível da barra. */
  ariaLabel?: string;
  className?: string;
  /** Escreve o nome embaixo de cada ícone (padrão). Desligado, o nome fica só para leitor de tela e o ícone cresce. */
  showLabels?: boolean;
}

/**
 * Barra de abas flutuante, fixa no rodapé, só no celular (`md:hidden`). Ocupa 3,5rem + safe area,
 * a mesma altura da barra anterior, então o resto da tela não muda de lugar. Cada aba tem pelo menos 44px.
 */
export function Dock({ items, ariaLabel = 'Navegação principal', className, showLabels = true }: DockProps) {
  return (
    <nav aria-label={ariaLabel} className={cn('pointer-events-none fixed inset-x-0 bottom-0 z-sticky pb-[env(safe-area-inset-bottom)] md:hidden', className)}>
      <div className="pointer-events-auto mx-auto h-14 max-w-md px-3 pb-1">
        <ul
          className={cn(
            'dock-shelf relative isolate flex h-[52px] items-stretch gap-1 rounded-2xl border p-1 backdrop-blur-md backdrop-saturate-150',
            'border-black/[0.08] bg-[color-mix(in_srgb,var(--bg-surface)_92%,transparent)] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(0,0,0,0.05),0_14px_32px_-14px_rgba(0,0,0,0.22)]',
            'dark:border-white/[0.08] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_0_rgba(0,0,0,0.5),0_18px_40px_-14px_rgba(0,0,0,0.8)]',
          )}
        >
          {/* Moldura interna: um segundo fio de luz logo dentro da borda (vem do original). */}
          <span aria-hidden className="pointer-events-none absolute inset-1 -z-10 rounded-[calc(1rem-4px)] border border-black/[0.05] bg-gradient-to-b from-white/50 to-transparent dark:border-white/[0.045] dark:from-white/[0.025]" />
          {items.map((item, index) => <DockIcon key={`${item.to ?? 'acao'}-${item.label}-${index}`} item={item} showLabel={showLabels} />)}
        </ul>
      </div>
    </nav>
  );
}

const tabClass = 'group relative flex min-h-11 w-full flex-col items-center justify-center gap-px rounded-xl pb-1 [-webkit-tap-highlight-color:transparent] transition-[transform,background-color] duration-quick active:scale-95 active:bg-surface-2 motion-reduce:transition-none motion-reduce:active:scale-100';

/** Uma aba do Dock: ícone redondo (cheio quando ativa), rótulo curto e ponto indicador. */
export function DockIcon({ item, showLabel = true }: { item: DockItem; showLabel?: boolean }) {
  const content = (active: boolean) => (
    <>
      <span
        aria-hidden
        className={cn(
          showLabel ? 'h-[26px] w-[26px]' : 'h-9 w-9', 'relative flex items-center justify-center rounded-full transition-colors duration-quick motion-reduce:transition-none',
          active ? 'bg-accent text-fg-on-accent shadow-sm' : 'text-fg-2',
        )}
      >
        {item.icon}
        {item.badge ? <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-2xs font-bold leading-none text-white ring-2 ring-surface">{item.badge > 9 ? '9+' : item.badge}</span> : null}
      </span>
      <span className={cn(showLabel ? 'text-2xs leading-3' : 'sr-only', active ? 'font-bold text-accent' : 'font-medium text-fg-2')}>
        {item.label}
        {item.badge ? <span className="sr-only">, {item.badge} {item.badge === 1 ? 'não lida' : 'não lidas'}</span> : null}
      </span>
      {/* Ponto indicador (do original): visível só na aba atual. */}
      <span aria-hidden data-dock-dot className={cn('absolute bottom-0 left-1/2 -ml-0.5 h-1 w-1 rounded-full bg-accent transition-opacity duration-quick motion-reduce:transition-none', active ? 'opacity-100' : 'opacity-0')} />
    </>
  );
  return (
    <li className="min-w-0 flex-1">
      {item.to !== undefined ? (
        <NavLink to={item.to} end={item.end} className={tabClass}>{({ isActive }) => content(isActive)}</NavLink>
      ) : (
        <button type="button" onClick={item.onClick} className={tabClass}>{content(Boolean(item.active))}</button>
      )}
    </li>
  );
}
