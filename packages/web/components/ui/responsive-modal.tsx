import * as React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';

const MotionDiv = motion.div as any;

type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | 'full';

const sizeMap: Record<ModalSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
  '2xl': 'max-w-3xl',
  '3xl': 'max-w-5xl',
  full: 'max-w-[min(95vw,1280px)]',
};

interface ResponsiveModalProps {
  open: boolean;
  onClose: () => void;
  /** Tamanho máximo em desktop. Em mobile sempre ocupa quase 100% (com mx-3). */
  size?: ModalSize;
  /** Conteúdo do cabeçalho (à esquerda do botão X). Se omitido, header é escondido. */
  title?: React.ReactNode;
  /** Subtítulo opcional abaixo do title. */
  subtitle?: React.ReactNode;
  /** Conteúdo do rodapé. Fica sticky no bottom em telas pequenas. */
  footer?: React.ReactNode;
  /** Conteúdo do corpo (scrollável). */
  children: React.ReactNode;
  /** Classe extra no painel. */
  className?: string;
  /** Classe extra no body (scroll container). */
  bodyClassName?: string;
  /** Fechar ao clicar fora. Default true. */
  closeOnBackdrop?: boolean;
  /** Mostrar botão X. Default true. */
  showClose?: boolean;
  /** @deprecated Barra de destaque no topo é enfeite e foi removida; a prop é ignorada. */
  accent?: 'primary' | 'red' | 'emerald' | 'blue' | 'amber' | 'none';
  /** z-index override (default 'z-modal'). */
  zIndexClass?: string;
}

/**
 * Modal responsivo padronizado do app.
 * - Em mobile: ocupa quase a viewport inteira com mx-3 e max-h dinâmico.
 * - Em desktop: respeita `size` (sm..3xl, full).
 * - Header sticky, body com scroll, footer opcional sticky.
 * - Tokens: rounded-2xl, shadow-float, border-line. Motion 250 ms abrir / 150 ms fechar, sem mola.
 * - A11y: role=dialog + aria-modal + título associado; foco entra no painel e volta ao gatilho.
 * - Não usa Radix Dialog de propósito: Select/Combobox/DropdownMenu abrem em portal e precisam
 *   continuar clicáveis dentro do modal (o Radix os trataria como "fora" e fecharia o modal).
 */
export const ResponsiveModal: React.FC<ResponsiveModalProps> = ({
  open,
  onClose,
  size = 'xl',
  title,
  subtitle,
  footer,
  children,
  className,
  bodyClassName,
  closeOnBackdrop = true,
  showClose = true,
  zIndexClass = 'z-modal',
}) => {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  const panelRef = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();

  // Foco: entra no painel ao abrir e volta ao elemento que abriu o modal ao fechar.
  React.useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => panelRef.current?.focus({ preventScroll: true }), 0);
    return () => { window.clearTimeout(t); previous?.focus?.({ preventScroll: true }); };
  }, [open]);

  if (typeof window === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className={cn('fixed inset-0 flex items-end sm:items-center justify-center p-2 sm:p-4', zIndexClass)}>
          <MotionDiv
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => closeOnBackdrop && onClose()}
            className="absolute inset-0 bg-black/50"
          />

          <MotionDiv
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            aria-label={title ? undefined : 'Janela'}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 4, transition: { duration: 0.15 } }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              'relative w-full bg-surface shadow-float border border-line',
              'rounded-2xl',
              'flex flex-col overflow-hidden',
              'max-h-[calc(100svh-1rem)] sm:max-h-[calc(100vh-2rem)]',
              sizeMap[size],
              className,
            )}
          >
            {(title || showClose) && (
              <div className="flex items-start justify-between gap-3 p-5 sm:p-6 border-b border-line shrink-0">
                <div className="flex-1 min-w-0 pr-2">
                  {title && (
                    <h3 id={titleId} className="text-lg font-display font-semibold text-fg-1 tracking-tight leading-tight">
                      {title}
                    </h3>
                  )}
                  {subtitle && (
                    <div className="mt-1 text-sm text-fg-2 leading-snug">
                      {subtitle}
                    </div>
                  )}
                </div>
                {showClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Fechar"
                    className="shrink-0 w-10 h-10 rounded-full bg-surface-2 flex items-center justify-center text-fg-2 hover:text-fg-1 transition-colors duration-quick"
                  >
                    <X size={18} aria-hidden />
                  </button>
                )}
              </div>
            )}

            <div className={cn('flex-1 overflow-y-auto overscroll-contain custom-scrollbar', bodyClassName)}>
              {children}
            </div>

            {footer && (
              <div className="shrink-0 border-t border-line bg-surface px-5 sm:px-6 py-4 pb-safe-or-6 sm:pb-4">
                {footer}
              </div>
            )}
          </MotionDiv>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
};

/**
 * Helper para conteúdo padrão (padding consistente).
 */
export const ModalSection: React.FC<{ className?: string; children: React.ReactNode }> = ({ className, children }) => (
  <div className={cn('p-5 sm:p-6', className)}>{children}</div>
);

/**
 * Helper para linha de botões no footer.
 * Em mobile fica em coluna; em sm+ vira linha alinhada à direita.
 */
export const ModalFooterActions: React.FC<{ className?: string; children: React.ReactNode }> = ({ className, children }) => (
  <div className={cn('flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:gap-3', className)}>
    {children}
  </div>
);
