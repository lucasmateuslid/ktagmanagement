import * as React from 'react';
import { cn } from '../../lib/utils';

export interface SpinnerProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Diâmetro em px (padrão 16). */
  size?: number;
  /** Texto lido por leitores de tela. Passe `label={null}` quando o contexto já anuncia o estado (ex.: botão com aria-busy). */
  label?: string | null;
}

/**
 * Indicador de carregamento. Gira só em resposta a uma ação em andamento;
 * com prefers-reduced-motion o CSS global desacelera a animação (o anel continua visível).
 */
export function Spinner({ size = 16, label = 'Carregando', className, style, ...props }: SpinnerProps) {
  return (
    <span
      role={label ? 'status' : undefined}
      aria-hidden={label ? undefined : true}
      className={cn('inline-flex shrink-0 items-center justify-center', className)}
      {...props}
    >
      <span
        aria-hidden
        className="block animate-spin rounded-full border-2 border-current border-t-transparent"
        style={{ width: size, height: size, ...style }}
      />
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}
