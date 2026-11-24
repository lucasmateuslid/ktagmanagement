import * as React from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cn } from '../../lib/utils';

export type ToastTone = 'info' | 'success' | 'warning' | 'danger';

export interface ToastOptions {
  tone?: ToastTone;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** ms até sumir; 0 = fica até dispensar. Padrão: 5000 (8000 para danger). */
  duration?: number;
  /** Ação opcional (ex.: "Desfazer"). */
  action?: { label: string; onClick: () => void };
}

interface ToastItem extends Required<Pick<ToastOptions, 'tone' | 'title'>> {
  id: number;
  description?: React.ReactNode;
  duration: number;
  action?: ToastOptions['action'];
}

type ToastFn = ((options: ToastOptions) => number) & {
  success: (title: React.ReactNode, description?: React.ReactNode) => number;
  error: (title: React.ReactNode, description?: React.ReactNode) => number;
  warning: (title: React.ReactNode, description?: React.ReactNode) => number;
  info: (title: React.ReactNode, description?: React.ReactNode) => number;
  dismiss: (id: number) => void;
};

interface ToastContextValue {
  toasts: ToastItem[];
  toast: ToastFn;
  dismiss: (id: number) => void;
}

const ToastContext = React.createContext<ToastContextValue | null>(null);

const ICON = { info: Info, success: CheckCircle2, warning: AlertTriangle, danger: XCircle } as const;
const ICON_CLASS = { info: 'text-info', success: 'text-success', warning: 'text-warning', danger: 'text-danger' } as const;

/**
 * Provedor de toasts. Renderiza o <Toaster/> (região aria-live, z-toast) automaticamente.
 * NÃO está plugado no Layout (onda 1 decide onde montar e migra os toasts legados).
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const counter = React.useRef(0);

  const dismiss = React.useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const toast = React.useMemo<ToastFn>(() => {
    const base = (options: ToastOptions) => {
      const id = ++counter.current;
      const tone = options.tone ?? 'info';
      const item: ToastItem = {
        id,
        tone,
        title: options.title,
        description: options.description,
        duration: options.duration ?? (tone === 'danger' ? 8000 : 5000),
        action: options.action,
      };
      setToasts((list) => [...list.slice(-3), item]);
      return id;
    };
    const fn = base as ToastFn;
    fn.success = (title, description) => base({ tone: 'success', title, description });
    fn.error = (title, description) => base({ tone: 'danger', title, description });
    fn.warning = (title, description) => base({ tone: 'warning', title, description });
    fn.info = (title, description) => base({ tone: 'info', title, description });
    fn.dismiss = dismiss;
    return fn;
  }, [dismiss]);

  const value = React.useMemo(() => ({ toasts, toast, dismiss }), [toasts, toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <Toaster />
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return { toast: ctx.toast, dismiss: ctx.dismiss };
}

function ToastView({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const Icon = ICON[item.tone];
  const [paused, setPaused] = React.useState(false);

  // Auto-dismiss: pausa com hover/foco para dar tempo de ler e acionar a ação.
  React.useEffect(() => {
    if (!item.duration || paused) return;
    const t = window.setTimeout(() => onDismiss(item.id), item.duration);
    return () => window.clearTimeout(t);
  }, [item.id, item.duration, paused, onDismiss]);

  return (
    <div
      role={item.tone === 'danger' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto flex w-full animate-toast-in items-start gap-3 rounded-xl border border-line bg-elevated p-4 shadow-float sm:w-96"
    >
      <Icon size={20} aria-hidden className={cn('mt-0.5 shrink-0', ICON_CLASS[item.tone])} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-fg-1">{item.title}</p>
        {item.description && <p className="mt-0.5 text-sm text-fg-2">{item.description}</p>}
        {item.action && (
          <button
            type="button"
            onClick={() => { item.action?.onClick(); onDismiss(item.id); }}
            className="-ml-2 mt-1 inline-flex min-h-10 items-center rounded-md px-2 text-sm font-semibold text-accent transition-colors duration-quick hover:bg-surface-2"
          >
            {item.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label="Dispensar notificação"
        onClick={() => onDismiss(item.id)}
        className="-my-2 -mr-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-fg-2 transition-colors duration-quick hover:text-fg-1"
      >
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}

/** Viewport dos toasts: região `aria-live`, canto inferior direito (inferior central no mobile), `z-toast`. */
export function Toaster() {
  const ctx = React.useContext(ToastContext);
  if (!ctx || typeof document === 'undefined') return null;
  return createPortal(
    <div
      role="region"
      aria-label="Notificações"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-toast flex flex-col items-stretch gap-2 sm:inset-x-auto sm:right-4 sm:items-end"
    >
      {ctx.toasts.map((t) => (
        <ToastView key={t.id} item={t} onDismiss={ctx.dismiss} />
      ))}
    </div>,
    document.body,
  );
}
