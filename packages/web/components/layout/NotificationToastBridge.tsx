import { useEffect } from 'react';
import { useNotification } from '../../contexts/NotificationContext';
import { useToast, type ToastTone } from '../ui/toast';

const TONE: Record<string, ToastTone> = { error: 'danger', success: 'success', info: 'info' };

/**
 * Liga o `addNotification` do app ao Toaster do DS (aria-live, z-toast, auto-dismiss):
 * a API de `useNotification` não muda, só o destino visual dos toasts.
 */
export function NotificationToastBridge() {
  const { setToastSink } = useNotification();
  const { toast } = useToast();

  useEffect(() => {
    setToastSink((n) => { toast({ tone: TONE[n.type] ?? 'info', title: n.title, description: n.message }); });
    return () => setToastSink(null);
  }, [setToastSink, toast]);

  return null;
}
