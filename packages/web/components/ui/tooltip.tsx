import * as React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/utils';

export interface TooltipProps {
  /** Texto curto (descreve o gatilho; não coloque conteúdo essencial só aqui). */
  content: React.ReactNode;
  side?: 'top' | 'bottom';
  /** Espera antes de abrir, em ms (filtra passagem acidental do cursor). */
  delay?: number;
  /** Um único elemento focável (botão, link, input). */
  children: React.ReactElement;
}

interface Pos { top: number; left: number }

/**
 * Tooltip acessível sem dependências: abre com hover (após `delay`) e com foco de teclado,
 * fecha com Esc/blur/saída do cursor, liga o gatilho via `aria-describedby` e usa role="tooltip".
 * Em toque não há hover: o texto também deve existir como `aria-label`/rótulo visível.
 */
export function Tooltip({ content, side = 'top', delay = 150, children }: TooltipProps) {
  const id = React.useId();
  const triggerRef = React.useRef<HTMLElement | null>(null);
  const timer = React.useRef<number | undefined>(undefined);
  const [open, setOpen] = React.useState(false);
  const [pos, setPos] = React.useState<Pos | null>(null);

  const place = React.useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const left = Math.min(Math.max(r.left + r.width / 2, 16), window.innerWidth - 16);
    setPos({ left, top: side === 'top' ? r.top - 8 : r.bottom + 8 });
  }, [side]);

  const show = (el: HTMLElement, immediate?: boolean) => {
    window.clearTimeout(timer.current);
    triggerRef.current = el;
    timer.current = window.setTimeout(() => { place(el); setOpen(true); }, immediate ? 0 : delay);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setOpen(false);
  };

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [open]);

  const childProps = children.props as Record<string, any>;
  const trigger = React.cloneElement(children as React.ReactElement<any>, {
    'aria-describedby': open ? [childProps['aria-describedby'], id].filter(Boolean).join(' ') : childProps['aria-describedby'],
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => { childProps.onMouseEnter?.(e); show(e.currentTarget); },
    onMouseLeave: (e: React.MouseEvent) => { childProps.onMouseLeave?.(e); hide(); },
    onFocus: (e: React.FocusEvent<HTMLElement>) => { childProps.onFocus?.(e); show(e.currentTarget, true); },
    onBlur: (e: React.FocusEvent) => { childProps.onBlur?.(e); hide(); },
    onClick: (e: React.MouseEvent) => { childProps.onClick?.(e); hide(); },
  });

  return (
    <>
      {trigger}
      {open && pos && typeof document !== 'undefined' && createPortal(
        <div
          id={id}
          role="tooltip"
          style={{ position: 'fixed', top: pos.top, left: pos.left, transform: side === 'top' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)' }}
          className={cn(
            'pointer-events-none z-popover max-w-xs animate-fade-in rounded-md bg-fg-1 px-2.5 py-1.5 text-caption font-medium text-surface shadow-md',
          )}
        >
          {content}
        </div>,
        document.body,
      )}
    </>
  );
}
