import { Activity, CalendarDays, CheckCircle2, RotateCcw, Wrench, Search, Sun, Sunset, Moon, type LucideIcon } from 'lucide-react';
import { canonicalStatus, type OperationalWindow, type WindowPeriod } from '@ktag/shared';

/** Estilos dos cartões de serviço e das janelas. Cores de ESTADO (azul/laranja/vermelho/verde) iguais às do Lock. */

export type ServiceKind = 'install' | 'maintenance' | 'removal' | 'other';

export const serviceKind = (serviceType: string | undefined): ServiceKind => {
  const type = (serviceType || '').toLowerCase();
  if (type.startsWith('instala')) return 'install';
  if (type.startsWith('manuten')) return 'maintenance';
  if (type.startsWith('retirada')) return 'removal';
  return 'other';
};

export const isCompleted = (status: string | undefined) => canonicalStatus(status) === 'CONCLUIDO';

export interface ServiceStyle {
  kind: ServiceKind | 'done';
  bg: string;
  border: string;
  text: string;
  subtext: string;
  dot: string;
  icon: LucideIcon;
}

export const getServiceStyle = (serviceType: string | undefined, status?: string): ServiceStyle => {
  if (status && isCompleted(status)) {
    return {
      kind: 'done', icon: CheckCircle2, dot: 'bg-emerald-500',
      bg: 'bg-emerald-100/80 dark:bg-emerald-950/45', border: 'border-emerald-200 dark:border-emerald-800',
      text: 'text-emerald-950 dark:text-emerald-100', subtext: 'text-emerald-700 dark:text-emerald-300',
    };
  }
  switch (serviceKind(serviceType)) {
    case 'install':
      return { kind: 'install', icon: Wrench, dot: 'bg-blue-500', bg: 'bg-blue-100/80 dark:bg-blue-900/40', border: 'border-blue-200 dark:border-blue-700', text: 'text-blue-900 dark:text-blue-100', subtext: 'text-blue-700 dark:text-blue-300' };
    case 'maintenance':
      return { kind: 'maintenance', icon: Activity, dot: 'bg-orange-500', bg: 'bg-orange-100/80 dark:bg-orange-900/40', border: 'border-orange-200 dark:border-orange-700', text: 'text-orange-900 dark:text-orange-100', subtext: 'text-orange-700 dark:text-orange-300' };
    case 'removal':
      return { kind: 'removal', icon: RotateCcw, dot: 'bg-red-500', bg: 'bg-red-100/80 dark:bg-red-900/40', border: 'border-red-200 dark:border-red-700', text: 'text-red-900 dark:text-red-100', subtext: 'text-red-700 dark:text-red-300' };
    default:
      return { kind: 'other', icon: serviceType === 'Vistoria' ? Search : CalendarDays, dot: 'bg-violet-500', bg: 'bg-surface-2', border: 'border-line', text: 'text-fg-1', subtext: 'text-fg-2' };
  }
};

/** Chips de legenda (INSTALAÇÃO / MANUTENÇÃO / RETIRADA), idênticos aos do Lock. */
export const LEGEND_ITEMS: Array<{ label: string; icon: LucideIcon; box: string; iconClass: string; textClass: string }> = [
  { label: 'Instalação', icon: Wrench, box: 'bg-blue-50 border-blue-100 dark:bg-blue-900/20 dark:border-blue-800', iconClass: 'text-blue-500', textClass: 'text-blue-700 dark:text-blue-300' },
  { label: 'Manutenção', icon: Activity, box: 'bg-orange-50 border-orange-100 dark:bg-orange-900/20 dark:border-orange-800', iconClass: 'text-orange-500', textClass: 'text-orange-700 dark:text-orange-300' },
  { label: 'Retirada', icon: RotateCcw, box: 'bg-red-50 border-red-100 dark:bg-red-900/20 dark:border-red-800', iconClass: 'text-red-500', textClass: 'text-red-700 dark:text-red-300' },
];

/* ───────────── Janelas ───────────── */

export type WindowTone = 'free' | 'tight' | 'full';

export const windowUsage = (total: number, occupied: number): number =>
  total > 0 ? Math.min(100, Math.round((occupied / total) * 100)) : 0;

/** Lotada = sem vaga; apertada = ≥ 75 % ocupada ou 2 vagas ou menos; senão livre. */
export const windowTone = (total: number, occupied: number, available: number): WindowTone => {
  if (available <= 0) return 'full';
  if (windowUsage(total, occupied) >= 75 || available <= 2) return 'tight';
  return 'free';
};

export const WINDOW_TONE_CARD: Record<WindowTone, string> = {
  free: 'border-emerald-200 bg-emerald-500/5 dark:border-emerald-900',
  tight: 'border-yellow-300 bg-yellow-500/5 dark:border-yellow-900',
  full: 'border-red-200 bg-red-500/5 dark:border-red-900',
};

export const barClass = (usage: number): string => usage >= 100 ? 'bg-red-500' : usage >= 75 ? 'bg-yellow-500' : 'bg-emerald-500';

export const PERIOD_ICON: Record<WindowPeriod, { icon: LucideIcon; className: string }> = {
  MORNING: { icon: Sun, className: 'text-yellow-500' },
  AFTERNOON: { icon: Sunset, className: 'text-orange-500' },
  NIGHT: { icon: Moon, className: 'text-indigo-400' },
  INTERVAL: { icon: Sunset, className: 'text-fg-3' },
};

export const PERIOD_LABEL: Record<'MORNING' | 'AFTERNOON' | 'NIGHT', string> = { MORNING: 'Manhã', AFTERNOON: 'Tarde', NIGHT: 'Noite' };

interface WindowVisual { background: string; label: string }

const PERIOD_PALETTES: Record<WindowPeriod, WindowVisual[]> = {
  MORNING: [
    { background: 'bg-sky-50/65 dark:bg-sky-950/15', label: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300' },
    { background: 'bg-cyan-50/65 dark:bg-cyan-950/15', label: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-300' },
    { background: 'bg-teal-50/65 dark:bg-teal-950/15', label: 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300' },
    { background: 'bg-emerald-50/65 dark:bg-emerald-950/15', label: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' },
  ],
  AFTERNOON: [
    { background: 'bg-yellow-50/60 dark:bg-yellow-950/15', label: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-300' },
    { background: 'bg-orange-50/60 dark:bg-orange-950/15', label: 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300' },
    { background: 'bg-rose-50/55 dark:bg-rose-950/15', label: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300' },
    { background: 'bg-fuchsia-50/55 dark:bg-fuchsia-950/15', label: 'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-950 dark:text-fuchsia-300' },
  ],
  NIGHT: [
    { background: 'bg-indigo-50/55 dark:bg-indigo-950/15', label: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300' },
    { background: 'bg-violet-50/55 dark:bg-violet-950/15', label: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300' },
  ],
  INTERVAL: [{ background: '', label: 'bg-surface-2 text-fg-2' }],
};

/**
 * Fundo e rótulo da janela pela FAIXA (`period`) e pela ordem dentro dela — nunca pelo código,
 * que é livre por empresa.
 */
export const windowVisual = (window: Pick<OperationalWindow, 'code' | 'period'>, all: Array<Pick<OperationalWindow, 'code' | 'period' | 'startTime'>>): WindowVisual => {
  const palette = PERIOD_PALETTES[window.period] || PERIOD_PALETTES.INTERVAL;
  const siblings = all.filter(item => item.period === window.period).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const index = Math.max(0, siblings.findIndex(item => item.code === window.code));
  return palette[index % palette.length];
};

/** Cores dos chips de região por status. */
export const REGION_STATUS_CLASS: Record<'AVAILABLE' | 'LOW' | 'CONDITIONAL' | 'FULL', string> = {
  AVAILABLE: 'bg-emerald-500/10 text-emerald-600',
  LOW: 'bg-yellow-500/10 text-warning',
  CONDITIONAL: 'bg-violet-500/10 text-violet-600',
  FULL: 'bg-red-500/10 text-red-600',
};
