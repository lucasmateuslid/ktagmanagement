import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Bell, BellOff, CheckCheck, CheckCircle2, ChevronLeft, Info } from 'lucide-react';
import { useNotification } from '../contexts/NotificationContext';
import type { AppNotification } from '../types';

const TYPE_STYLE: Record<AppNotification['type'], { icon: React.ReactNode; tile: string; label: string }> = {
  error: { icon: <AlertTriangle size={18} aria-hidden />, tile: 'bg-danger-soft text-danger', label: 'Atenção' },
  success: { icon: <CheckCircle2 size={18} aria-hidden />, tile: 'bg-success-soft text-success', label: 'Concluído' },
  info: { icon: <Info size={18} aria-hidden />, tile: 'bg-accent-soft text-accent', label: 'Informação' },
};

const formatWhen = (timestamp: number) => {
  const date = new Date(timestamp);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return sameDay ? `Hoje, ${time}` : `${date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}, ${time}`;
};

/** Página própria de notificações do cliente: abas Não lidas / Lidas, marcar uma ou todas como lidas. */
export const Notifications = () => {
  const navigate = useNavigate();
  const { notifications, unreadCount, markAsRead, markAllAsRead, clearAll } = useNotification();
  const [tab, setTab] = useState<'unread' | 'read'>('unread');
  const unread = notifications.filter(n => !n.read);
  const read = notifications.filter(n => n.read);
  const shown = tab === 'unread' ? unread : read;

  return (
    <div className="mx-auto max-w-lg space-y-4 pt-2 pb-8">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1">
          <button type="button" onClick={() => navigate(-1)} aria-label="Voltar" className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-fg-1 active:bg-surface-2"><ChevronLeft size={24} aria-hidden /></button>
          <h1 className="truncate text-xl font-black tracking-tight text-fg-1">Notificações</h1>
        </div>
        {unreadCount > 0 && (
          <button type="button" onClick={markAllAsRead} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-accent active:bg-accent-soft"><CheckCheck size={16} aria-hidden />Marcar como lidas</button>
        )}
      </div>

      <div role="tablist" aria-label="Filtrar notificações" className="grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1">
        {([['unread', `Não lidas${unread.length ? ` (${unread.length})` : ''}`], ['read', 'Lidas']] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`h-11 rounded-xl text-sm font-bold transition-colors duration-quick ${tab === id ? 'bg-surface text-fg-1 shadow-sm' : 'text-fg-2'}`}
          >{label}</button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface px-6 py-14 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-fg-3">{tab === 'unread' ? <BellOff size={26} aria-hidden /> : <Bell size={26} aria-hidden />}</span>
          <p className="text-base font-bold text-fg-1">{tab === 'unread' ? 'Tudo em dia' : 'Nada por aqui ainda'}</p>
          <p className="text-sm text-fg-2">{tab === 'unread' ? 'Você não tem notificações novas.' : 'As notificações que você marcar como lidas ficam aqui.'}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map(note => {
            const style = TYPE_STYLE[note.type];
            return (
              <li key={note.id} className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${style.tile}`}><span className="sr-only">{style.label}: </span>{style.icon}</span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-base font-bold leading-snug text-fg-1">{note.title}</h2>
                    <p className="mt-0.5 text-sm leading-snug text-fg-2">{note.message}</p>
                    <time className="mt-2 block font-mono text-xs text-fg-3" dateTime={new Date(note.timestamp).toISOString()}>{formatWhen(note.timestamp)}</time>
                  </div>
                </div>
                {!note.read && (
                  <button type="button" onClick={() => markAsRead(note.id)} className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-line text-sm font-semibold text-fg-1 active:bg-surface-2"><CheckCheck size={16} aria-hidden />Marcar como lida</button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {notifications.length > 0 && (
        <button type="button" onClick={clearAll} className="mx-auto block h-10 rounded-xl px-4 text-sm font-semibold text-fg-3 active:bg-surface-2">Limpar histórico</button>
      )}
    </div>
  );
};
