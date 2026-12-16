import * as React from 'react';
import { ConfirmDialog } from './ui/confirm-dialog';

interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => unknown | Promise<unknown>;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  type?: 'danger' | 'warning' | 'info';
}

/**
 * Diálogo curto de confirmação (API legada preservada para os consumidores existentes).
 * Agora é uma casca fina sobre `<ConfirmDialog>` / `<Modal>`; em código novo use `ConfirmDialog` direto.
 */
export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  type = 'danger',
}) => (
  <ConfirmDialog
    open={isOpen}
    onClose={onClose}
    onConfirm={onConfirm}
    title={title}
    description={message}
    confirmLabel={confirmText}
    cancelLabel={cancelText}
    tone={type}
  />
);
