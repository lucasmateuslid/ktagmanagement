import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Battery, BatteryCharging, HelpCircle, CircleOff, Lock, Unlock, Power, PowerOff, Wifi, SignalMedium, WifiOff } from 'lucide-react';
import { COMMUNICATION_BAND_LABEL } from '@ktag/shared';
import { Tooltip } from '../../../components/ui';
import { cn } from '../../../lib/utils';
import type { TrackerRow } from '../utils/trackerList';

export type StatusTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';
export const TONE_TEXT: Record<StatusTone, string> = { success: 'text-success', info: 'text-info', warning: 'text-warning', danger: 'text-danger', neutral: 'text-fg-3' };

export type StatusItem = { key: 'active' | 'comm' | 'ignition' | 'blocked' | 'power'; Icon: LucideIcon; tone: StatusTone; text: string; label: string };

const COMM_ICON = { online: Wifi, up_to_24h: SignalMedium, up_to_36h: SignalMedium, over_36h: WifiOff, never: WifiOff, unknown: HelpCircle } as const;
const COMM_TONE: Record<TrackerRow['band'], StatusTone> = { online: 'success', up_to_24h: 'info', up_to_36h: 'warning', over_36h: 'danger', never: 'danger', unknown: 'neutral' };

/** Os cinco estados do equipamento; campo sem dado vira "Sem informação" (nunca some). */
export function statusItems(row: TrackerRow): StatusItem[] {
  const s = row.status;
  const none = 'Sem informação';
  return [
    { key: 'active', Icon: row.active ? Power : CircleOff, tone: row.active ? 'success' : 'warning', text: row.active ? 'Equipamento ativo' : 'Equipamento inativo', label: 'Equipamento' },
    { key: 'comm', Icon: COMM_ICON[row.band], tone: COMM_TONE[row.band], text: row.band === 'online' ? 'Online' : row.band === 'unknown' ? none : `Offline · ${COMMUNICATION_BAND_LABEL[row.band]}`, label: 'Comunicação' },
    { key: 'ignition', Icon: s?.ignition == null ? HelpCircle : s.ignition ? Power : PowerOff, tone: s?.ignition == null ? 'neutral' : s.ignition ? 'success' : 'neutral', text: s?.ignition == null ? none : s.ignition ? 'Ignição ligada' : 'Ignição desligada', label: 'Ignição' },
    { key: 'blocked', Icon: s?.blocked == null ? HelpCircle : s.blocked ? Lock : Unlock, tone: s?.blocked == null ? 'neutral' : s.blocked ? 'warning' : 'neutral', text: s?.blocked == null ? none : s.blocked ? 'Bloqueado' : 'Desbloqueado', label: 'Bloqueio' },
    { key: 'power', Icon: s?.charging == null ? HelpCircle : s.charging ? BatteryCharging : Battery, tone: s?.charging == null ? 'neutral' : s.charging ? 'success' : 'warning', text: s?.charging == null ? none : s.charging ? 'Carregando' : 'Descarregando', label: 'Alimentação' },
  ];
}

/** Coluna "Status" da tabela: ícones com tooltip; o mesmo texto fica acessível para leitor de tela. */
export function TrackerStatusIcons({ row }: { row: TrackerRow }) {
  const items = statusItems(row).filter(item => item.key !== 'active' || !row.active);
  return (
    <ul className="flex items-center gap-3" aria-label="Status do equipamento">
      {items.map(({ key, Icon, tone, text, label }) => (
        <li key={key} className="inline-flex">
          <Tooltip content={`${label}: ${text}`}>
            <span className={cn('inline-flex', TONE_TEXT[tone])}>
              <Icon size={18} aria-hidden />
              <span className="sr-only">{label}: {text}</span>
            </span>
          </Tooltip>
        </li>
      ))}
    </ul>
  );
}
