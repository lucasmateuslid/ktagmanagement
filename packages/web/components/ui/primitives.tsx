import * as React from 'react';
import { cn } from '../../lib/utils';

/**
 * Primitivos de assinatura do design system Monitora 360.
 * Encapsulam padrões recorrentes (título de seção, icon tile, KPI card,
 * status dot, par rótulo-valor) consumindo os tokens de index.css.
 *
 * Decisão do produto (2026-11-24): sem eyebrow nem enfeites na plataforma.
 * Rótulos são texto simples, sentence case, `text-caption text-fg-2`.
 */

/**
 * Legenda discreta (antigo "eyebrow").
 * @deprecated Renderiza um rótulo simples (12px, peso 500, fg-2). Em telas novas use
 * `text-caption text-fg-2` direto; remova ao tocar a tela.
 */
export function Eyebrow({
  accent: _accent,
  danger,
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { accent?: boolean; danger?: boolean }) {
  return (
    <span
      // eslint-disable-next-line no-restricted-syntax -- a própria casca obsoleta mapeia para a classe legada
      className={cn('m-eyebrow', danger && 'text-danger', className)}
      {...props}
    />
  );
}

/* ---- SectionHeader: título de seção simples (sem barra de destaque) ---- */
export function SectionHeader({
  variant = 'accent',
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  /** @deprecated Só `danger` altera a cor do título; `accent`/`neutral` são equivalentes. */
  variant?: 'accent' | 'neutral' | 'danger';
}) {
  return (
    <div className={cn('m-section-head', className)} {...props}>
      <h2
        className={cn(
          'flex items-center gap-2 text-base font-semibold tracking-tight',
          variant === 'danger' ? 'text-danger' : 'text-fg-1',
        )}
      >
        {children}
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
        variant === 'accent' && 'bg-primary-500/10 border border-primary-500/30 text-accent',
        className,
      )}
    >
      {icon}
    </div>
  );
}

/* ---- KpiCard: card de indicador (raio card-lg 24). ---- */
export interface KpiCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  /** @deprecated Hero escuro/forçado foi removido (enfeite). Ignorado. */
  hero?: boolean;
  /** Rótulo do indicador (caption, fg-2, sentence case). */
  label?: React.ReactNode;
  /** Valor principal (display, semibold, números tabulares). */
  value?: React.ReactNode;
  /** Linha de apoio sob o valor. */
  hint?: React.ReactNode;
  /** Ícone Lucide no canto superior direito (já com `aria-hidden`). */
  icon?: React.ReactNode;
}

export function KpiCard({
  hero: _hero,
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
    <div className={cn('m-card', className)} {...props}>
      {structured && (
        <>
          <div className="flex items-start justify-between gap-3">
            {label !== undefined && <p className="text-caption text-fg-2">{label}</p>}
            {icon && <span className="shrink-0 text-fg-3">{icon}</span>}
          </div>
          {value !== undefined && (
            <p className="mt-3 font-display text-3xl font-semibold tracking-tight tabular-nums text-fg-1">{value}</p>
          )}
          {hint && <p className="mt-1 text-caption text-fg-2">{hint}</p>}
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
      <dt className="flex items-center gap-2 text-caption text-fg-2">{icon}{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-fg-1">{value}</dd>
    </div>
  );
}
