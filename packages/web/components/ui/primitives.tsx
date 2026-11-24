import * as React from 'react';
import { cn } from '../../lib/utils';

/**
 * Primitivos de assinatura do design system Monitora 360.
 * Encapsulam padrões recorrentes (título de seção, icon tile, KPI card,
 * status dot, par rótulo-valor) consumindo os tokens de index.css.
 *
 * Decisão do produto (2026-11-24): a plataforma inteira segue o estilo do Lock
 * (micro-labels em caixa-alta, tracking largo, peso 900, barra de acento nas seções).
 */

/* ---- Eyebrow: micro-label 10px / 900 / 0.3em / caixa-alta (assinatura) ---- */
export function Eyebrow({
  accent,
  danger,
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { accent?: boolean; danger?: boolean }) {
  return (
    <span
      className={cn('m-eyebrow', accent && 'm-eyebrow-accent', danger && 'text-danger', className)}
      {...props}
    />
  );
}

/* ---- SectionHeader: barra de acento 4×16 + eyebrow sobre hairline ---- */
export function SectionHeader({
  variant = 'accent',
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { variant?: 'accent' | 'neutral' | 'danger' }) {
  return (
    <div className={cn('m-section-head', className)} {...props}>
      <span
        aria-hidden
        className={cn(
          'm-section-head__bar',
          variant === 'neutral' && 'm-section-head__bar--neutral',
          variant === 'danger' && 'm-section-head__bar--danger',
        )}
      />
      <h2 className="m-0">
        <Eyebrow accent={variant === 'accent'} danger={variant === 'danger'}>
          {children}
        </Eyebrow>
      </h2>
    </div>
  );
}

/* ---- IconTile: o tile de ícone no canto do card ---- */
export function IconTile({
  icon,
  variant = 'neutral',
  className,
}: {
  icon: React.ReactNode;
  variant?: 'neutral' | 'dark' | 'accent';
  className?: string;
}) {
  return (
    <div
      className={cn(
        'inline-flex items-center justify-center rounded-xl p-3 shrink-0',
        variant === 'neutral' && 'bg-surface-2 text-fg-2',
        variant === 'dark' && 'border border-line bg-surface-2 text-fg-1',
        variant === 'accent' && 'bg-accent-soft border border-accent-ring text-accent',
        className,
      )}
    >
      {icon}
    </div>
  );
}

/* ---- KpiCard: card de indicador (raio card-lg 24). ---- */
export interface KpiCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  /** Card escuro forçado (destaque). */
  hero?: boolean;
  /** Rótulo do indicador (eyebrow: 10px, caixa-alta). */
  label?: React.ReactNode;
  /** Valor principal (display, black, números tabulares). */
  value?: React.ReactNode;
  /** Linha de apoio sob o valor. */
  hint?: React.ReactNode;
  /** Ícone Lucide no canto superior direito (já com `aria-hidden`). */
  icon?: React.ReactNode;
}

export function KpiCard({
  hero,
  label,
  value,
  hint,
  icon,
  className,
  children,
  ...props
}: KpiCardProps) {
  const structured = label !== undefined || value !== undefined;
  return (
    <div className={cn('m-card', hero && 'm-card--hero-dark', className)} {...props}>
      {structured && (
        <>
          <div className="flex items-start justify-between gap-3">
            {label !== undefined && <p className="m-eyebrow">{label}</p>}
            {icon && <span className="shrink-0 text-fg-3">{icon}</span>}
          </div>
          {value !== undefined && (
            <p className="mt-3 font-display text-3xl font-black tracking-tight tabular-nums text-fg-1">{value}</p>
          )}
          {hint && <p className="mt-1 text-label-sm uppercase text-fg-3">{hint}</p>}
        </>
      )}
      {children}
    </div>
  );
}

/* ---- StatusDot: ponto colorido estático ---- */
export function StatusDot({
  tone = 'success',
  className,
}: {
  tone?: 'success' | 'danger' | 'warning';
  /** @deprecated Ponto pulsante é enfeite: ignorado. */
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'm-dot',
        tone === 'success' && 'm-dot--success',
        tone === 'danger' && 'm-dot--danger',
        tone === 'warning' && 'm-dot--warning',
        className,
      )}
    />
  );
}

/* ---- Detail: par rótulo + valor, usado nas fichas ---- */
export function Detail({
  label, value, icon, className,
}: { label: string; value: React.ReactNode; icon?: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <dt className="flex items-center gap-2 text-label-xs uppercase text-fg-3">{icon}{label}</dt>
      <dd className="mt-1.5 break-words text-sm font-bold uppercase text-fg-1">{value}</dd>
    </div>
  );
}
