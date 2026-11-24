import * as React from 'react';
import { AlertTriangle, Megaphone, ShieldAlert, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { IconButton } from '../ui/icon-button';
import { Button } from '../ui/button';

/** Alertas críticos persistentes no topo (ex.: sem comunicação há 30 min+). */
export function CriticalAlertsBar({ alerts }: { alerts: string[] }) {
  if (alerts.length === 0) return null;
  return (
    <div role="alert" className="z-critical shrink-0 bg-danger text-fg-inverse">
      {alerts.map((msg, idx) => (
        <p key={idx} className="flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium">
          <AlertTriangle size={16} aria-hidden className="shrink-0" /> {msg}
        </p>
      ))}
    </div>
  );
}

export interface Announcement {
  title?: string;
  message?: string;
  color?: string;
}

const TONE: Record<string, string> = {
  red: 'bg-danger-soft',
  orange: 'bg-warning-soft',
  blue: 'bg-info-soft',
  emerald: 'bg-success-soft',
};

/** Comunicado da plataforma (configurado pelo admin). Cor vira tom de estado; sem cor crua. */
export function AnnouncementBanner({ announcement, onDismiss }: { announcement: Announcement; onDismiss: () => void }) {
  return (
    <div
      role="status"
      className={cn('z-sticky flex shrink-0 items-center gap-3 border-b border-line px-4 py-2', TONE[announcement.color || ''] || 'bg-surface-2')}
    >
      <Megaphone size={18} aria-hidden className="shrink-0 text-fg-2" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-fg-1">{announcement.title}</p>
        <p className="text-sm text-fg-2">{announcement.message}</p>
      </div>
      <IconButton aria-label="Dispensar comunicado" icon={<X size={18} aria-hidden />} onClick={onDismiss} />
    </div>
  );
}

/** Faixa do modo travado: veículos sem K-TAG aguardando revisão. */
export function UrgentReviewBar({ minutesLeft, onResolve }: { minutesLeft: number; onResolve: () => void }) {
  return (
    <div role="alert" className="flex shrink-0 items-center justify-between gap-3 bg-danger px-4 py-2 text-fg-inverse lg:px-6">
      <p className="flex items-center gap-2 text-sm font-medium">
        <ShieldAlert size={16} aria-hidden className="shrink-0" /> Veículos aguardando revisão
        <span className="hidden font-normal sm:inline">· {minutesLeft} min restantes</span>
      </p>
      <Button size="sm" variant="secondary" onClick={onResolve}>Resolver</Button>
    </div>
  );
}
