import * as React from 'react';
import { cn } from '../../lib/utils';

export interface SwitchProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'role' | 'type'> {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Rótulo visível ao lado do controle (se ausente, passe `aria-label`). */
  children?: React.ReactNode;
  /** Texto de apoio sob o rótulo. */
  description?: React.ReactNode;
}

/**
 * Interruptor (role="switch"). Aplica a mudança na hora (diferente de Checkbox, que marca opção de formulário).
 * Linha clicável de ≥40px; espaço/enter alternam; foco pelo anel global.
 */
export const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(
  ({ checked, onChange, children, description, disabled, className, id, ...props }, ref) => {
    const uid = React.useId();
    const labelId = children ? `${uid}-label` : undefined;
    const descId = description ? `${uid}-desc` : undefined;
    const control = (
      <button
        ref={ref}
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={descId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-transparent transition-colors duration-quick ease-smooth-out',
          checked ? 'bg-accent' : 'bg-line-strong',
          'disabled:cursor-not-allowed disabled:opacity-50',
          !children && !description && className,
        )}
        {...props}
      >
        <span
          aria-hidden
          className={cn(
            'pointer-events-none block h-5 w-5 rounded-full bg-fg-inverse shadow-sm transition-transform duration-quick ease-smooth-out',
            checked ? 'translate-x-[22px]' : 'translate-x-0.5',
          )}
        />
      </button>
    );
    if (!children && !description) return control;
    return (
      <div className={cn('flex min-h-10 items-center justify-between gap-4', className)}>
        <div className="min-w-0">
          <span id={labelId} className="block text-sm font-medium text-fg-1">{children}</span>
          {description && <span id={descId} className="block text-caption text-fg-2">{description}</span>}
        </div>
        {control}
      </div>
    );
  },
);
Switch.displayName = 'Switch';
