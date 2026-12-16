import React from 'react';
import type { OperationalAvailabilityResult, OperationalWindow, RegionStatus } from '@ktag/shared';
import { cn } from '../../lib/utils';
import { REGION_STATUS_CLASS } from './serviceStyle';

export const regionChipText = (code: string, status: RegionStatus, available: number) =>
  `${code}: ${status === 'FULL' ? 'LOTADO' : status === 'CONDITIONAL' ? 'CONDICIONAL' : `${available} VAGA${available === 1 ? '' : 'S'}`}`;

/** Capacidade por região (já agrupada por `groupName` pelo motor), uma faixa rolável. */
export const RegionStrip: React.FC<{ availability: OperationalAvailabilityResult; windows: OperationalWindow[] }> = ({ availability, windows }) => {
  if (!availability.regionCapacity.length) return null;
  const codes = new Set(windows.map(window => window.code));
  return (
    <div className="flex gap-3 overflow-x-auto border-b border-line p-4 custom-scrollbar" role="list" aria-label="Capacidade por região">
      {availability.regionCapacity.map(region => (
        <div role="listitem" key={region.regionIds.join('|')} className="min-w-64 shrink-0 rounded-2xl border border-line p-3">
          <h4 className="text-2xs font-black uppercase tracking-widest text-fg-1">{region.regionName}</h4>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {region.windows.filter(item => codes.has(item.code)).map(item => (
              <span key={item.code} className={cn('rounded-lg px-2 py-1 text-2xs font-black', REGION_STATUS_CLASS[item.status])}>{regionChipText(item.code, item.status, item.available)}</span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};
