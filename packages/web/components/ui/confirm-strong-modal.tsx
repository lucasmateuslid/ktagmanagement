import * as React from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from './button';
import { Modal } from './modal';

interface ConfirmStrongModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  title: string;
  description: React.ReactNode;
  /** Texto que o usuário precisa digitar para liberar o botão. Ex: nome da empresa. */
  confirmText: string;
  /** Label do botão final. */
  confirmLabel?: string;
  /** Conteúdo extra renderizado entre descrição e input (ex: opções soft/hard). */
  extra?: React.ReactNode;
  /** Texto de aviso destacado no topo. */
  warningHighlight?: string;
}

/** Confirmação destrutiva que exige digitar um texto. Sobre <Modal> (layer confirm). */
export function ConfirmStrongModal({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmText,
  confirmLabel = 'Confirmar exclusão',
  extra,
  warningHighlight,
}: ConfirmStrongModalProps) {
  const [typed, setTyped] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState('');
  const inputRef = React.useRef<HTMLInputElement>(null);
  const inputId = React.useId();

  // Zera o estado ao fechar (ajuste durante o render, sem efeito).
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) {
      setTyped('');
      setError('');
      setSubmitting(false);
    }
  }

  const matches = typed.trim() === confirmText.trim();

  const handleConfirm = async () => {
    if (!matches || submitting) return;
    setError('');
    setSubmitting(true);
    try {
      await onConfirm();
      onClose();
    } catch (e: any) {
      setError(e?.message || 'Falha ao executar ação.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => { if (!next && !submitting) onClose(); }}
      size="md"
      layer="confirm"
      alert
      compact
      initialFocusRef={inputRef}
      title={
        <span className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-danger-soft text-danger">
            <AlertTriangle size={20} aria-hidden />
          </span>
          <span>{title}</span>
        </span>
      }
      description={warningHighlight}
    >
      <div className="space-y-4">
        <div className="text-sm leading-relaxed text-fg-2">{description}</div>

        {extra}

        <div>
          <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-fg-1">
            Digite <code className="font-mono text-danger">{confirmText}</code> para confirmar
          </label>
          <input
            id={inputId}
            ref={inputRef}
            type="text"
            value={typed}
            disabled={submitting}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && matches) void handleConfirm(); }}
            placeholder={confirmText}
            className={cn(
              'h-10 w-full rounded-md border bg-surface-2 px-3 font-mono text-sm text-fg-1 outline-none transition-[border-color,box-shadow] duration-quick placeholder:text-fg-3',
              'focus-visible:ring-2',
              matches
                ? 'border-danger focus-visible:border-danger focus-visible:ring-red-500/30'
                : 'border-line focus-visible:border-accent focus-visible:ring-primary-500/30',
            )}
            autoComplete="off"
            spellCheck={false}
          />
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
            <AlertTriangle size={16} aria-hidden className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <Modal.Footer className="mt-4 border-t-0 bg-transparent pt-0">
        <Button variant="outline" onClick={onClose} disabled={submitting}>Cancelar</Button>
        <Button variant="danger" onClick={() => void handleConfirm()} disabled={!matches} loading={submitting}>
          {confirmLabel}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
