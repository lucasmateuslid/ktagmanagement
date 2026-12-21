import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';

/**
 * Modal — primitiva acessível sobre @radix-ui/react-dialog.
 *
 * Padroniza overlay, animação, focus trap, esc-to-close, role=dialog,
 * aria-modal e z-index (`z-overlay` 4000 / `z-modal` 4100; `layer="confirm"` usa `z-confirm` 4500
 * para abrir POR CIMA de outros modais). Motion: abrir 250 ms, fechar 150 ms, sem mola.
 *
 * Uso:
 *   <Modal open={isOpen} onOpenChange={setOpen} title="Confirmar">
 *     <p>Conteúdo</p>
 *     <Modal.Footer>
 *       <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
 *       <Button onClick={confirm}>Confirmar</Button>
 *     </Modal.Footer>
 *   </Modal>
 */

type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

const SIZE: Record<ModalSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
  full: 'max-w-[min(95vw,1200px)]',
};

const MotionDiv = motion.div as any;

interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Cabeçalho (string ou node). Vira <Dialog.Title> = a11y label */
  title?: React.ReactNode;
  /** Subtítulo opcional sob o título */
  description?: React.ReactNode;
  size?: ModalSize;
  /** Esconde o X. Mantém ESC e click no overlay. */
  hideCloseButton?: boolean;
  /** Desativa fechar ao clicar fora */
  disableOverlayClose?: boolean;
  /** Classes extras no container do conteúdo */
  className?: string;
  /** `confirm` sobe para `z-confirm` (diálogos de confirmação sobre outros modais). */
  layer?: 'modal' | 'confirm';
  /** Usa role="alertdialog" (confirmações que exigem resposta). */
  alert?: boolean;
  /** Layout enxuto de diálogo: cabeçalho sem divisor e corpo colado ao título. */
  compact?: boolean;
  /** Elemento que recebe o foco ao abrir (padrão: primeiro foco do Radix). */
  initialFocusRef?: React.RefObject<HTMLElement>;
  children: React.ReactNode;
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  size = 'md',
  hideCloseButton,
  disableOverlayClose,
  className,
  layer = 'modal',
  alert,
  compact,
  initialFocusRef,
  children,
}: ModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <MotionDiv
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className={cn('fixed inset-0 bg-scrim', layer === 'confirm' ? 'z-confirm' : 'z-overlay')}
              />
            </Dialog.Overlay>
            <Dialog.Content
              asChild
              forceMount
              role={alert ? 'alertdialog' : undefined}
              {...(description ? {} : { 'aria-describedby': undefined })}
              onOpenAutoFocus={initialFocusRef ? (e) => { e.preventDefault(); initialFocusRef.current?.focus(); } : undefined}
              onPointerDownOutside={(e) => {
                if (disableOverlayClose) e.preventDefault();
              }}
              // Select/DropdownMenu abrem em portal fora do diálogo: interagir com eles não fecha o modal.
              onInteractOutside={(e) => {
                if ((e.target as HTMLElement | null)?.closest?.('[data-ds-popover]')) e.preventDefault();
              }}
              onEscapeKeyDown={(e) => {
                if (disableOverlayClose) e.preventDefault();
              }}
            >
              <MotionDiv
                // Não animar transform aqui: Framer sobrescreve o translate
                // CSS (-50%, -50%) responsável por centralizar no desktop.
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] } }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                className={cn(
                  /* Mobile (default): bottom sheet — sobe do fundo, encosta nas bordas */
                  'fixed',
                  layer === 'confirm' ? 'z-confirm' : 'z-modal',
                  'inset-x-0 bottom-0 w-full max-w-full',
                  'rounded-t-2xl rounded-b-none',
                  /* sm+ : modal centralizado tradicional */
                  'sm:left-1/2 sm:right-auto sm:top-1/2 sm:bottom-auto',
                  'sm:-translate-x-1/2 sm:-translate-y-1/2',
                  'sm:w-[calc(100vw-2rem)] sm:rounded-2xl',
                  SIZE[size],
                  /* Casca visual */
                  'bg-surface border border-line shadow-float',
                  /* Altura mobile: ocupa até 92dvh; desktop: até 100vh - 2rem */
                  'max-h-[92dvh] sm:max-h-[calc(100vh-2rem)]',
                  'overflow-hidden flex flex-col',
                  className,
                )}
              >
                {!title && <Dialog.Title className="sr-only">Janela</Dialog.Title>}
                {(title || !hideCloseButton) && (
                  <div className={cn('flex items-start justify-between gap-4 p-6', compact ? 'pb-3' : 'pb-4 border-b border-line')}>
                    <div className="min-w-0 flex-1">
                      {title && (
                        <Dialog.Title className="break-words font-display text-lg font-semibold tracking-tight text-fg-1">
                          {title}
                        </Dialog.Title>
                      )}
                      {description && (
                        <Dialog.Description className="mt-1 text-sm text-fg-2">
                          {description}
                        </Dialog.Description>
                      )}
                    </div>
                    {!hideCloseButton && (
                      <Dialog.Close
                        aria-label="Fechar"
                        className="shrink-0 h-10 w-10 inline-flex items-center justify-center rounded-md text-fg-2 hover:bg-surface-2 hover:text-fg-1 transition-colors duration-quick"
                      >
                        <X size={18} aria-hidden />
                      </Dialog.Close>
                    )}
                  </div>
                )}
                <div className={cn('overflow-y-auto p-6', compact && 'pt-0')}>{children}</div>
              </MotionDiv>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

Modal.Footer = function ModalFooter({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        '-mx-6 -mb-6 mt-6 px-6 py-4 border-t border-line bg-surface-2/40 flex items-center justify-end gap-3',
        className,
      )}
    >
      {children}
    </div>
  );
};
