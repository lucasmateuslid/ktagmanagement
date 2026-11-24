import * as React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '../../lib/utils';

export interface DropdownItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  description?: string;
  loading?: boolean;
}

interface DropdownMenuProps {
  trigger: React.ReactElement;
  items: DropdownItem[];
  align?: 'start' | 'end';
  /** Largura mínima do menu em px. */
  minWidth?: number;
}

interface MenuRect {
  top: number;
  left: number;
  openUpward: boolean;
}

function assignRef<T>(ref: React.Ref<T> | undefined, node: T) {
  if (typeof ref === 'function') ref(node);
  else if (ref && typeof ref === 'object') (ref as React.MutableRefObject<T>).current = node;
}

export function DropdownMenu({ trigger, items, align = 'end', minWidth = 200 }: DropdownMenuProps) {
  const triggerRef = React.useRef<HTMLElement | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = React.useState(false);
  const [rect, setRect] = React.useState<MenuRect | null>(null);
  const [activeIndex, setActiveIndex] = React.useState<number>(-1);
  const itemRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  const computeRect = React.useCallback((): MenuRect | null => {
    const el = triggerRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const menuHeight = Math.min(items.length * 44 + 16, 320);
    const spaceBelow = window.innerHeight - r.bottom;
    const openUpward = spaceBelow < menuHeight + 24;
    const top = openUpward ? r.top - 6 : r.bottom + 6;
    const left = align === 'end' ? r.right - minWidth : r.left;
    return { top, left: Math.max(8, left), openUpward };
  }, [align, items.length, minWidth]);

  const close = React.useCallback((restoreFocus = false) => {
    setOpen(false);
    setActiveIndex(-1);
    if (restoreFocus) triggerRef.current?.focus?.();
  }, []);

  // Foco real acompanha o item ativo (setas), para leitores de tela e teclado.
  React.useEffect(() => {
    if (open && activeIndex >= 0) itemRefs.current[activeIndex]?.focus({ preventScroll: true });
  }, [open, activeIndex]);

  React.useEffect(() => {
    if (!open) return;
    const onScroll = () => setRect(computeRect());
    const onDocClick = (e: MouseEvent) => {
      if (!triggerRef.current?.contains(e.target as Node) && !menuRef.current?.contains(e.target as Node)) {
        close();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(true);
      else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex(i => Math.min(items.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex(i => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && activeIndex >= 0) {
        const it = items[activeIndex];
        if (it && !it.disabled) { it.onSelect(); close(true); }
      }
    };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, activeIndex, items, close, computeRect]);

  const triggerWithProps = React.cloneElement(trigger as React.ReactElement<any>, {
    ref: (node: HTMLElement) => {
      triggerRef.current = node;
      assignRef((trigger as any).ref, node);
    },
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      if (open) close();
      else {
        setRect(computeRect());
        setOpen(true);
      }
      (trigger.props as any).onClick?.(e);
    },
    'aria-haspopup': 'menu',
    'aria-expanded': open,
  });

  return (
    <>
      {triggerWithProps}
      {typeof window !== 'undefined' && createPortal(
        <AnimatePresence>
          {open && rect && (
            <motion.div
              ref={menuRef}
              role="menu"
              initial={{ opacity: 0, y: rect.openUpward ? 4 : -4, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ opacity: 0, scale: 0.99, transition: { duration: 0.15 } }}
              style={{
                position: 'fixed',
                top: rect.openUpward ? undefined : rect.top,
                bottom: rect.openUpward ? window.innerHeight - rect.top : undefined,
                left: rect.left,
                minWidth,
              }}
              data-ds-popover className="pointer-events-auto z-popover overflow-hidden rounded-xl border border-line bg-elevated py-1.5 shadow-float"
            >
              {items.map((it, i) => (
                <button
                  key={it.key}
                  ref={(el) => { itemRefs.current[i] = el; }}
                  role="menuitem"
                  tabIndex={activeIndex === i ? 0 : -1}
                  type="button"
                  disabled={it.disabled || it.loading}
                  onMouseEnter={() => setActiveIndex(i)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (it.disabled || it.loading) return;
                    it.onSelect();
                    close();
                  }}
                  className={cn(
                    'group flex min-h-10 w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors duration-quick',
                    'disabled:cursor-not-allowed disabled:opacity-40',
                    // O foco de teclado usa o anel global; hover/ativo só pintam o fundo.
                    it.destructive ? 'text-danger hover:bg-danger-soft' : 'text-fg-1 hover:bg-surface-2',
                    activeIndex === i && (it.destructive ? 'bg-danger-soft' : 'bg-surface-2'),
                  )}
                >
                  {it.icon && (
                    <span className={cn('shrink-0', it.loading && 'animate-spin')}>
                      {it.icon}
                    </span>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="font-medium truncate">{it.label}</div>
                    {it.description && (
                      <div className="mt-0.5 truncate text-caption text-fg-2">{it.description}</div>
                    )}
                  </div>
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
