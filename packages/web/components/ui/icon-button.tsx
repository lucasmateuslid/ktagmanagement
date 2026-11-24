import * as React from 'react';
import { type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';
import { Button, buttonVariants } from './button';

type IconButtonBase = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'aria-labelledby' | 'children'> &
  Pick<VariantProps<typeof buttonVariants>, 'variant'> & {
    /** Ícone Lucide (ex.: <Trash2 size={18} aria-hidden />). */
    icon: React.ReactNode;
    /** Mostra spinner e marca aria-busy. */
    loading?: boolean;
  };

/** Botão só com ícone: exige nome acessível (`aria-label`) em tempo de compilação. */
export type IconButtonProps = IconButtonBase & { 'aria-label': string };

/**
 * IconButton — alvo de 40px (`h-10 w-10`), anel de foco global e `aria-label` obrigatório.
 * Para dica visual ao passar o mouse, envolva em <Tooltip>.
 */
export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ icon, variant = 'ghost', className, type = 'button', ...props }, ref) => (
    <Button
      ref={ref}
      type={type}
      variant={variant}
      size="icon"
      className={cn('shrink-0', className)}
      {...props}
    >
      {icon}
    </Button>
  ),
);
IconButton.displayName = 'IconButton';
