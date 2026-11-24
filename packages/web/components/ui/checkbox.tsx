import * as React from 'react';
import * as RxCheckbox from '@radix-ui/react-checkbox';
import { Check, Minus } from 'lucide-react';
import { cn } from '../../lib/utils';

/**
 * Checkbox acessível (Radix). Suporta `indeterminate`.
 *
 * API mantida compatível com a versão anterior:
 *   <Checkbox checked={x} onChange={setX}>Lembrar</Checkbox>
 */
export interface CheckboxProps {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  indeterminate?: boolean;
  id?: string;
  name?: string;
  children?: React.ReactNode;
  className?: string;
  /** Nome acessível quando não há texto (children). */
  'aria-label'?: string;
}

export const Checkbox = React.forwardRef<HTMLButtonElement, CheckboxProps>(
  ({ checked = false, onChange, disabled, indeterminate, id, name, children, className, 'aria-label': ariaLabel }, ref) => {
    const state: RxCheckbox.CheckedState = indeterminate
      ? 'indeterminate'
      : checked;

    return (
      <label
        htmlFor={id}
        className={cn(
          'group inline-flex items-center gap-2 cursor-pointer select-none',
          disabled && 'cursor-not-allowed opacity-50',
          className,
        )}
      >
        <RxCheckbox.Root
          ref={ref}
          id={id}
          name={name}
          aria-label={ariaLabel}
          checked={state}
          disabled={disabled}
          onCheckedChange={(v) => {
            if (indeterminate) return;
            onChange?.(v === true);
          }}
          className={cn(
            'shrink-0 h-5 w-5 rounded border border-line-strong bg-surface-2',
            'inline-flex items-center justify-center transition-colors duration-quick',
            'data-[state=checked]:bg-accent data-[state=checked]:border-accent',
            'data-[state=indeterminate]:bg-accent data-[state=indeterminate]:border-accent',
            'group-hover:border-accent',
          )}
        >
          <RxCheckbox.Indicator>
            {indeterminate ? (
              <Minus size={12} strokeWidth={3} className="text-fg-on-accent" />
            ) : (
              <Check size={12} strokeWidth={3} className="text-fg-on-accent" />
            )}
          </RxCheckbox.Indicator>
        </RxCheckbox.Root>
        {children && <span className="text-sm text-fg-1">{children}</span>}
      </label>
    );
  },
);
Checkbox.displayName = 'Checkbox';
