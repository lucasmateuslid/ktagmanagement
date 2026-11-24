import * as React from 'react';
import { cn } from '../../lib/utils';

type Tone = 'neutral' | 'accent' | 'amber' | 'emerald' | 'red' | 'blue' | 'purple' | 'zinc';

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: Tone;
  /** Variação visual. soft = bg sutil; outline = só borda; solid = sólido. */
  variant?: 'soft' | 'outline' | 'solid';
  size?: 'xs' | 'sm';
  icon?: React.ReactNode;
}

// Textos usam os tokens de estado (AA nos dois temas); tints usam a mesma cor com opacidade.
// `amber` é alias legado de `accent` (marca, respeita whitelabel). `purple` não tem token: mantém a paleta crua só como tint.
const TONE_SOFT: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-fg-2 border-line',
  accent: 'bg-primary-500/10 text-warning border-primary-500/20',
  amber: 'bg-primary-500/10 text-warning border-primary-500/20',
  emerald: 'bg-success-soft text-success border-line',
  red: 'bg-danger-soft text-danger border-line',
  blue: 'bg-info-soft text-info border-line',
  purple: 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20',
  zinc: 'bg-surface-2 text-fg-2 border-line',
};

const TONE_OUTLINE: Record<Tone, string> = {
  neutral: 'border-line text-fg-2',
  accent: 'border-primary-500/40 text-warning',
  amber: 'border-primary-500/40 text-warning',
  emerald: 'border-success text-success',
  red: 'border-danger text-danger',
  blue: 'border-info text-info',
  purple: 'border-purple-500/40 text-purple-700 dark:text-purple-300',
  zinc: 'border-line text-fg-2',
};

const TONE_SOLID: Record<Tone, string> = {
  neutral: 'bg-fg-1 text-surface border-transparent',
  accent: 'bg-accent text-fg-on-accent border-transparent',
  amber: 'bg-accent text-fg-on-accent border-transparent',
  emerald: 'bg-success text-fg-inverse border-transparent',
  red: 'bg-danger text-fg-inverse border-transparent',
  blue: 'bg-info text-fg-inverse border-transparent',
  purple: 'bg-purple-500 text-fg-inverse border-transparent',
  zinc: 'bg-fg-2 text-surface border-transparent',
};

export function Badge({
  tone = 'neutral',
  variant = 'soft',
  size = 'sm',
  icon,
  className,
  children,
  ...props
}: BadgeProps) {
  const palette =
    variant === 'soft' ? TONE_SOFT[tone] :
      variant === 'outline' ? TONE_OUTLINE[tone] :
        TONE_SOLID[tone];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 border rounded-full font-medium',
        size === 'xs' && 'text-2xs px-2 py-0.5',
        size === 'sm' && 'text-caption px-2.5 py-0.5',
        palette,
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </span>
  );
}
