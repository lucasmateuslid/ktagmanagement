import * as React from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle, X, type LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';

export type AlertTone = 'info' | 'success' | 'warning' | 'danger';

export interface AlertProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: AlertTone;
  title?: React.ReactNode;
  /** Ação à direita; no celular, abaixo do texto (ex.: <Button size="sm" variant="outline">Tentar de novo</Button>). */
  action?: React.ReactNode;
  /** Mostra o botão de dispensar. */
  onDismiss?: () => void;
}

const TONE: Record<AlertTone, { icon: LucideIcon; box: string; iconClass: string }> = {
  info: { icon: Info, box: 'bg-info-soft', iconClass: 'text-info' },
  success: { icon: CheckCircle2, box: 'bg-success-soft', iconClass: 'text-success' },
  warning: { icon: AlertTriangle, box: 'bg-warning-soft', iconClass: 'text-warning' },
  danger: { icon: XCircle, box: 'bg-danger-soft', iconClass: 'text-danger' },
};

/**
 * Aviso em linha (substitui os ~65 blocos feitos à mão). Estado = cor + ícone + texto.
 * danger/warning usam role="alert" (anunciado na hora); info/success usam role="status".
 */
export function Alert({ tone = 'info', title, action, onDismiss, className, children, ...props }: AlertProps) {
  const cfg = TONE[tone];
  const Icon = cfg.icon;
  return (
    <div
      role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}
      className={cn('flex items-start gap-3 rounded-xl border border-line px-4 py-3 text-sm', cfg.box, className)}
      {...props}
    >
      <Icon size={18} aria-hidden className={cn('mt-0.5 shrink-0', cfg.iconClass)} />
      {/* No celular a ação vai para baixo do texto; ao lado, ela o espremeria numa coluna estreita. */}
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-start">
        <div className="min-w-0 sm:flex-1">
          {title && <p className="font-medium text-fg-1">{title}</p>}
          {children && <div className={cn('text-fg-2', title && 'mt-0.5')}>{children}</div>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dispensar aviso"
          className="-my-1.5 -mr-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-fg-2 transition-colors duration-quick hover:text-fg-1"
        >
          <X size={16} aria-hidden />
        </button>
      )}
    </div>
  );
}

/** Alias semântico: aviso pequeno dentro de formulários/painéis. */
export const InlineNotice = Alert;
