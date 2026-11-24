import * as React from 'react';
import { cn } from '../../lib/utils';

interface CurrencyInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  /** Valor em centavos. Ex: 9990 = R$ 99,90. */
  value: number;
  onChange: (cents: number) => void;
  /** Mínimo em centavos para validação visual. */
  minCents?: number;
  /** Máximo em centavos. */
  maxCents?: number;
  /** Mostra a barra "R$" embutida no lado esquerdo. */
  showSymbol?: boolean;
  error?: string;
  /** Injetado por <Field>: marca o campo como inválido (estilo + aria) sem vazar para o DOM. */
  invalid?: boolean;
  className?: string;
  containerClassName?: string;
}

function centsToDisplay(cents: number): string {
  if (!cents || cents < 0) return '';
  const r = (cents / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return r;
}

function displayToCents(display: string): number {
  // Aceita "99,90", "99.90", "1.234,56", "1234.56", "1234,56", "9990"
  const digits = display.replace(/\D/g, '');
  if (!digits) return 0;
  return Number(digits);
}

export const CurrencyInput = React.forwardRef<HTMLInputElement, CurrencyInputProps>(
  ({ value, onChange, minCents, maxCents, showSymbol = true, error, invalid, className, containerClassName, disabled, onBlur, ...props }, ref) => {
    const [display, setDisplay] = React.useState<string>(centsToDisplay(value));
    const [focused, setFocused] = React.useState(false);

    // Sync external value -> display (quando não focado)
    React.useEffect(() => {
      if (!focused) setDisplay(centsToDisplay(value));
    }, [value, focused]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;
      const cents = displayToCents(raw);
      setDisplay(centsToDisplay(cents));
      onChange(cents);
    };

    const showError = !!error || !!invalid || (minCents !== undefined && value > 0 && value < minCents);
    const errorMsg = error || (minCents !== undefined && value > 0 && value < minCents
      ? `Valor mínimo: R$ ${(minCents / 100).toFixed(2).replace('.', ',')}`
      : undefined);

    return (
      <div className="w-full">
        <div
          className={cn(
            'flex h-11 w-full items-stretch overflow-hidden rounded-md border bg-surface-2 transition-colors',
            'border-line hover:border-line-2',
            focused && 'border-accent ring-2 ring-primary-500/30',
            showError && 'border-danger',
            disabled && 'opacity-50 cursor-not-allowed',
            containerClassName,
          )}
        >
          {showSymbol && (
            <span className="flex items-center border-r border-line px-3 text-sm font-medium text-fg-2 select-none">
              R$
            </span>
          )}
          <input
            ref={ref}
            type="text"
            inputMode="decimal"
            disabled={disabled}
            value={display}
            onChange={handleChange}
            onFocus={() => setFocused(true)}
            onBlur={(e) => {
              setFocused(false);
              if (maxCents !== undefined && value > maxCents) onChange(maxCents);
              onBlur?.(e);
            }}
            placeholder="0,00"
            aria-invalid={showError || undefined}
            className={cn(
              // O contêiner mostra o foco (borda de acento + ring) via `focused`.
              'min-w-0 flex-1 bg-transparent px-3 text-sm font-mono text-fg-1 placeholder:text-fg-3 outline-none',
              className,
            )}
            {...props}
          />
        </div>
        {showError && errorMsg && (
          <p className="mt-1 text-caption font-medium text-danger">{errorMsg}</p>
        )}
      </div>
    );
  },
);
CurrencyInput.displayName = 'CurrencyInput';
