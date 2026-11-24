import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { IconButton } from '../ui/icon-button';

interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Nome acessível do painel (anunciado ao abrir). */
  title: string;
  side?: 'left' | 'right';
  className?: string;
  children: React.ReactNode;
}

/**
 * Gaveta lateral sobre Radix Dialog: focus trap, Esc, role=dialog e scrim por token (`z-overlay`/`z-modal`).
 * Animação de 250 ms (abrir) / 150 ms (fechar), sem mola; reduced-motion zera via CSS global.
 */
export function Drawer({ open, onOpenChange, title, side = 'left', className, children }: DrawerProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="m-drawer-overlay fixed inset-0 z-overlay bg-scrim" />
        <Dialog.Content
          aria-describedby={undefined}
          data-side={side}
          className={cn(
            'm-drawer-panel fixed inset-y-0 z-modal flex w-80 max-w-[85vw] flex-col bg-surface shadow-float',
            side === 'left' ? 'left-0 border-r border-line' : 'right-0 border-l border-line',
            className,
          )}
        >
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          <Dialog.Close asChild>
            <IconButton aria-label="Fechar menu" icon={<X size={18} aria-hidden />} className="absolute right-2 top-2" />
          </Dialog.Close>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
