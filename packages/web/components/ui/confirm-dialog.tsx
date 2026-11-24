import * as React from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from './button';
import { Modal } from './modal';

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  /** Se lançar erro, a mensagem aparece inline e o diálogo continua aberto. */
  onConfirm: () => unknown | Promise<unknown>;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger = destrutivo (botão vermelho); warning/info = botão de acento. */
  tone?: 'danger' | 'warning' | 'info';
  /** Conteúdo extra entre a descrição e os botões. */
  children?: React.ReactNode;
}

const TONE = {
  danger: { icon: AlertTriangle, tile: 'bg-danger-soft text-danger', variant: 'danger' as const },
  warning: { icon: AlertTriangle, tile: 'bg-warning-soft text-warning', variant: 'primary' as const },
  info: { icon: Info, tile: 'bg-info-soft text-info', variant: 'primary' as const },
};

/**
 * Confirmação curta sobre <Modal> (focus trap, Esc, role=alertdialog, z-confirm).
 * O foco inicial fica em "Cancelar" (ação segura). Trata async: loading no botão e erro inline.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'danger',
  children,
}: ConfirmDialogProps) {
  const cfg = TONE[tone];
  const Icon = cfg.icon;
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState('');
  const cancelRef = React.useRef<HTMLButtonElement>(null);

  // Zera o estado ao fechar (ajuste durante o render, sem efeito).
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) { setSubmitting(false); setError(''); }
  }

  const handleConfirm = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      await onConfirm();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível concluir a ação.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => { if (!next && !submitting) onClose(); }}
      size="sm"
      layer="confirm"
      alert
      compact
      hideCloseButton
      initialFocusRef={cancelRef}
      title={
        <span className="flex items-center gap-3">
          <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', cfg.tile)}>
            <Icon size={20} aria-hidden />
          </span>
          <span>{title}</span>
        </span>
      }
      description={description}
    >
      {children}
      {error && (
        <p role="alert" className="mb-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>
      )}
      <Modal.Footer className="mt-4 border-t-0 bg-transparent pt-0">
        <Button ref={cancelRef} variant="outline" onClick={onClose} disabled={submitting}>
          {cancelLabel}
        </Button>
        <Button variant={cfg.variant} onClick={() => void handleConfirm()} loading={submitting}>
          {confirmLabel}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
