import * as React from 'react';
import { Badge, Checkbox } from '../../components/ui';
import type { OperationalConfig } from '@ktag/shared';
import { cn } from '../../lib/utils';
import { Input } from '../../components/ui';
import {
  BUSINESS_DAYS, WEEKDAY_LABELS, WEEKDAY_NAMES, copyDay, dayVagas, extraWindows, regularWindows, removeExtras, setDayTimes, toggleWindow, weekVagas,
  type WeeklyPlan,
} from './utils/weeklyPlan';

interface Props {
  plan: WeeklyPlan;
  onChange: (plan: WeeklyPlan) => void;
  config: OperationalConfig;
  allowExtras: boolean;
  onAllowExtrasChange: (value: boolean) => void;
  disabled?: boolean;
}

/** Dias × janelas da empresa: cada célula marcada é 1 vaga daquele técnico naquele dia e janela. */
export function TechnicianWeeklyGrid({ plan, onChange, config, allowExtras, onAllowExtrasChange, disabled }: Props) {
  const regular = regularWindows(config);
  const extras = extraWindows(config);
  const windows = [...regular, ...(allowExtras ? extras : [])];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-2xl text-caption text-fg-2">Marque as janelas em que o técnico atende em cada dia. Cada janela marcada é uma vaga. Dias sem marcação ficam sem atendimento.</p>
        <Badge tone="accent" size="sm">{weekVagas(plan)} vagas na semana</Badge>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[44rem] border-collapse text-sm">
          <thead>
            <tr className="bg-surface-2 text-left">
              <th scope="col" className="px-3 py-2 text-label-xs font-black uppercase text-fg-2">Dia</th>
              {windows.map(window => (
                <th key={window.code} scope="col" className="px-1 py-2 text-center">
                  <span className="block text-label-xs font-black uppercase text-fg-1">{window.code}</span>
                  <span className="block font-mono text-2xs font-medium text-fg-3">{window.startTime}</span>
                </th>
              ))}
              <th scope="col" className="px-3 py-2 text-center text-label-xs font-black uppercase text-fg-2">Expediente</th>
              <th scope="col" className="px-3 py-2 text-center text-label-xs font-black uppercase text-fg-2">Vagas</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {plan.map((day, dayOfWeek) => (
              <tr key={dayOfWeek} className={cn(!day.windows.length && 'bg-surface-2/40')}>
                <th scope="row" className="px-3 py-1.5 text-left font-black uppercase text-fg-1"><abbr title={WEEKDAY_NAMES[dayOfWeek]} className="no-underline">{WEEKDAY_LABELS[dayOfWeek]}</abbr></th>
                {windows.map(window => {
                  const checked = day.windows.includes(window.code);
                  return (
                    <td key={window.code} className="px-1 py-1 text-center">
                      <button
                        type="button"
                        disabled={disabled}
                        aria-pressed={checked}
                        aria-label={`${WEEKDAY_NAMES[dayOfWeek]}, janela ${window.code}, ${window.startTime} às ${window.endTime}`}
                        onClick={() => onChange(toggleWindow(plan, dayOfWeek, window.code, config))}
                        className={cn(
                          'h-10 w-full min-w-10 rounded-md text-xs font-black transition-colors duration-quick active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-60',
                          checked ? 'bg-accent text-fg-on-accent' : 'bg-surface-2 text-fg-3 hover:bg-line',
                        )}
                      >
                        {checked ? '1' : '·'}
                      </button>
                    </td>
                  );
                })}
                <td className="px-3 py-1">
                  <div className="flex items-center justify-center gap-1">
                    <Input type="time" disabled={disabled || !day.windows.length} value={day.startTime} aria-label={`${WEEKDAY_NAMES[dayOfWeek]}: início do expediente`} onChange={event => onChange(setDayTimes(plan, dayOfWeek, { startTime: event.target.value }))} className="h-10 w-28 px-2" />
                    <span aria-hidden className="text-fg-3">–</span>
                    <Input type="time" disabled={disabled || !day.windows.length} value={day.endTime} aria-label={`${WEEKDAY_NAMES[dayOfWeek]}: fim do expediente`} onChange={event => onChange(setDayTimes(plan, dayOfWeek, { endTime: event.target.value }))} className="h-10 w-28 px-2" />
                  </div>
                </td>
                <td className="px-3 py-1 text-center">
                  <span className="font-display text-base font-black tabular-nums text-fg-1">{dayVagas(day)}</span>
                  {day.windows.length > 0 && !disabled && (
                    <button type="button" onClick={() => onChange(copyDay(plan, dayOfWeek, BUSINESS_DAYS))} className="ml-2 inline-flex min-h-10 items-center rounded-md px-2 text-2xs font-black uppercase text-accent hover:bg-surface-2" title="Copiar este dia para segunda a sexta">
                      Copiar p/ seg–sex
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {extras.length > 0 && (
        <Checkbox
          checked={allowExtras}
          disabled={disabled}
          onChange={value => { onAllowExtrasChange(value); if (!value) onChange(removeExtras(plan, config)); }}
        >
          Permitir janelas extras ({extras.map(window => window.code).join(', ')})
        </Checkbox>
      )}
    </div>
  );
}
