import React from 'react';
import { cn } from '../../../lib/utils';
import { getStatusStyle, statusPillLabel } from '../utils/scheduleStatusUtils';

/** Pílula de status em caixa-alta (texto sempre presente: o estado nunca depende só da cor). */
export const ScheduleStatusBadge: React.FC<{ status: string; className?: string }> = ({ status, className }) => (
  <span
    title={status}
    className={cn('inline-flex w-fit max-w-full items-center rounded-full px-4 py-1.5 text-left text-2xs leading-tight font-black uppercase tracking-widest', getStatusStyle(status).badge, className)}
  >
    {statusPillLabel(status)}
  </span>
);
