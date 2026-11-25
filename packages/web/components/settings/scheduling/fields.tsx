import * as React from 'react';
import { Input } from '../../ui';

/** Campo numérico: vazio vira NaN, que a validação rejeita com a mensagem do campo. */
export function NumberInput({
  value, onChange, min, max, step, suffix, ...rest
}: {
  value: number | undefined;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number | 'any';
  suffix?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'max' | 'step'>) {
  const input = (
    <Input
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      value={typeof value === 'number' && Number.isFinite(value) ? value : ''}
      onChange={event => onChange(event.target.value === '' ? Number.NaN : Number(event.target.value))}
      className={suffix ? 'pr-14' : undefined}
      {...rest}
    />
  );
  if (!suffix) return input;
  return (
    <div className="relative">
      {input}
      <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-label-xs font-black uppercase text-fg-3">{suffix}</span>
    </div>
  );
}
