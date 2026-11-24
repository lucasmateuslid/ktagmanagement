import * as React from 'react';
import { cn } from '../../lib/utils';

interface ProgressBarProps {
  /** Valor atual. */
  value: number;
  /** Valor máximo. */
  max: number;
  /** Mostrar label com "X / Y". */
  showLabel?: boolean;
  /** Mostrar percentual. */
  showPercent?: boolean;
  /** Tamanho da barra. */
  size?: 'sm' | 'md' | 'lg';
  /** Sufixo (ex: "tags"). */
  unit?: string;
  className?: string;
}

/** Cor por faixa de uso (tokens de estado; nunca só cor: o percentual também aparece em texto). */
function getTone(pct: number): {
  bar: string;
  text: string;
  label: string;
} {
  if (pct >= 100) return { bar: 'bg-danger', text: 'text-danger', label: 'Limite atingido' };
  if (pct >= 80) return { bar: 'bg-warning', text: 'text-warning', label: 'Próximo do limite' };
  if (pct >= 50) return { bar: 'bg-accent', text: 'text-fg-1', label: 'Uso saudável' };
  return { bar: 'bg-success', text: 'text-success', label: 'Uso baixo' };
}

export function ProgressBar({
  value,
  max,
  showLabel = true,
  showPercent = true,
  size = 'md',
  unit,
  className,
}: ProgressBarProps) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const tone = getTone(pct);

  const heights = { sm: 'h-1', md: 'h-1.5', lg: 'h-2' } as const;

  return (
    <div className={cn('w-full', className)}>
      {showLabel && (
        <div className="mb-1.5 flex items-center justify-between">
          <span className="font-mono text-caption text-fg-2">
            {value.toLocaleString('pt-BR')} <span className="text-fg-3">/</span> {max.toLocaleString('pt-BR')}
            {unit && <span className="ml-1 text-fg-3">{unit}</span>}
          </span>
          {showPercent && (
            <span className={cn('text-caption font-medium tabular-nums', tone.text)}>
              {pct}%
            </span>
          )}
        </div>
      )}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.min(value, max)}
        aria-valuetext={`${pct}% — ${tone.label}`}
        className={cn('relative w-full overflow-hidden rounded-full bg-surface-2 ring-1 ring-inset ring-line', heights[size])}
      >
        <div
          style={{ width: `${pct}%` }}
          className={cn('h-full rounded-full transition-[width] duration-fast ease-smooth-out', tone.bar)}
        />
      </div>
    </div>
  );
}

interface UsageBadgeProps {
  value: number;
  max: number;
  className?: string;
}

/**
 * Badge inline (X / Y) com cor do tone baseado na %.
 */
export function UsageBadge({ value, max, className }: UsageBadgeProps) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const tone = getTone(pct);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-caption font-medium',
        tone.text,
        pct >= 100 ? 'border-danger bg-danger-soft' :
          pct >= 80 ? 'border-warning bg-warning-soft' :
            'border-line bg-surface-2',
        className,
      )}
    >
      <span className="font-mono">{value}/{max}</span>
      <span className="text-fg-3" aria-hidden>·</span>
      <span>{pct}%</span>
    </span>
  );
}
