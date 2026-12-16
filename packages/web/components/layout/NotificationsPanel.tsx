import * as React from 'react';
import { Bell, Check } from 'lucide-react';
import { cn } from '../../lib/utils';
import { IconButton } from '../ui/icon-button';
import { Button } from '../ui/button';
import { useNotification } from '../../contexts/NotificationContext';

const TYPE_LABEL = { error: 'Erro', success: 'Sucesso', info: 'Informação' } as const;

/**
 * Sino + painel de notificações (histórico do `addNotification`). Não lida = ponto de acento ao lado do título
 * (e o sino ganha o contador no `aria-label`). Fecha com Esc, clique fora e devolve o foco ao sino.
 */
export function NotificationsPanel({ className }: { className?: string }) {
  const { notifications, unreadCount, markAsRead, markAllAsRead, clearAll } = useNotification();
  const [open, setOpen] = React.useState(false);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const bellRef = React.useRef<HTMLButtonElement>(null);
  const panelId = React.useId();

  React.useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); bellRef.current?.focus(); }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className={cn('relative', className)}>
      <IconButton
        ref={bellRef}
        aria-label={unreadCount > 0 ? `Notificações, ${unreadCount} não lidas` : 'Notificações'}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
        icon={
          <span className="relative">
            <Bell size={20} aria-hidden />
            {unreadCount > 0 && <span aria-hidden className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-accent ring-2 ring-surface" />}
          </span>
        }
      />
      {open && (
        <div
          id={panelId}
          role="region"
          aria-label="Notificações"
          className="absolute right-0 top-full z-popover mt-2 w-[min(24rem,calc(100vw-2rem))] animate-fade-in overflow-hidden rounded-2xl border border-line bg-elevated shadow-float"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2">
            <h2 className="text-sm font-semibold text-fg-1">Notificações</h2>
            <div className="flex items-center">
              {unreadCount > 0 && (
                <Button variant="ghost" size="sm" onClick={markAllAsRead}>Marcar como lidas</Button>
              )}
              {notifications.length > 0 && (
                <Button variant="ghost" size="sm" onClick={clearAll}>Limpar</Button>
              )}
            </div>
          </div>
          <div className="custom-scrollbar max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <Bell size={24} aria-hidden className="text-fg-3" />
                <p className="text-sm text-fg-2">Nenhuma notificação</p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {notifications.map((n) => (
                  <li key={n.id} className="flex items-start gap-3 px-4 py-3">
                    <span className="mt-1.5 flex h-2 w-2 shrink-0 items-center justify-center" aria-hidden>
                      {!n.read && <span className="h-2 w-2 rounded-full bg-accent" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={cn('text-sm text-fg-1', n.read ? 'font-medium' : 'font-semibold')}>
                        {!n.read && <span className="sr-only">Não lida. </span>}
                        <span className="sr-only">{TYPE_LABEL[n.type]}: </span>
                        {n.title}
                      </p>
                      <p className="mt-0.5 text-sm text-fg-2">{n.message}</p>
                      <time className="mt-1 block font-mono text-caption text-fg-2" dateTime={new Date(n.timestamp).toISOString()}>
                        {new Date(n.timestamp).toLocaleTimeString('pt-BR')}
                      </time>
                    </div>
                    {!n.read && (
                      <IconButton
                        aria-label={`Marcar "${n.title}" como lida`}
                        icon={<Check size={16} aria-hidden />}
                        onClick={() => markAsRead(n.id)}
                        className="-my-2 -mr-2"
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
