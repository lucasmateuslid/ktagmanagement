import * as React from 'react';
import { CalendarClock, MapPin, RefreshCw } from 'lucide-react';
import { Alert, Badge, Button, Field, Input, Skeleton } from '../../components/ui';
import { cn } from '../../lib/utils';
import { formatBrDate } from '../../utils/scheduleDates';
import { availableLabel, windowRange, type WindowOption } from '../../utils/scheduleRequestForm';
import type { WindowAvailabilityState } from './useWindowAvailability';

interface Props {
  state: WindowAvailabilityState;
  place: 'volante' | 'ponto_fixo';
  date: string;
  /** Há endereço escolhido (coordenadas): a região é a do endereço. */
  hasAddress: boolean;
  windowCode?: string;
  onSelect: (option: WindowOption) => void;
  onPickDate: (date: string) => void;
  onRetry: () => void;
  /** Horário digitado, usado como alternativa quando a consulta de vagas falha. */
  manualTime: string;
  onManualTime: (time: string) => void;
  error?: string;
}

/** Escolha da janela de atendimento (vagas da empresa) no lugar do horário livre; com alternativa manual se a API falhar. */
export function ScheduleWindowPicker({ state, place, date, hasAddress, windowCode, onSelect, onPickDate, onRetry, manualTime, onManualTime, error }: Props) {
  if (!date) {
    return <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-fg-2">Escolha a data para ver as janelas com vaga.</p>;
  }

  if (state.status === 'error') {
    return (
      <div className="space-y-3">
        <Alert tone="warning" title="Vagas indisponíveis no momento" action={<Button type="button" variant="outline" size="sm" onClick={onRetry}><RefreshCw size={14} aria-hidden />Tentar de novo</Button>}>
          {state.message} Informe o horário manualmente; a equipe confirma a disponibilidade depois.
        </Alert>
        <Field label="Horário (manual)" required error={error} className="max-w-xs">
          <Input type="time" value={manualTime} onChange={event => onManualTime(event.target.value)} />
        </Field>
      </div>
    );
  }

  if (state.status === 'loading' || state.status === 'idle') {
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Consultando vagas">
        <Skeleton h={20} w={220} />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{Array.from({ length: 8 }, (_, index) => <Skeleton key={index} h={64} rounded="xl" />)}</div>
      </div>
    );
  }

  const regular = state.options.filter(option => !option.extra);
  const extras = state.options.filter(option => option.extra);
  const anyFree = state.options.some(option => !option.disabled);
  const upcoming = state.days.filter(day => day.available).slice(0, 8);

  const renderGroup = (title: string | null, options: WindowOption[]) => options.length > 0 && (
    <div className="space-y-2">
      {title && <p className="m-eyebrow">{title}</p>}
      <div role="radiogroup" aria-label={title || 'Janelas de atendimento'} className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {options.map(option => {
          const selected = option.code === windowCode;
          return (
            <button
              key={option.code}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={option.disabled}
              onClick={() => onSelect(option)}
              className={cn(
                'flex min-h-16 flex-col items-start justify-center gap-0.5 rounded-xl border px-3 py-2 text-left transition-colors duration-quick active:scale-[0.98] disabled:cursor-not-allowed',
                selected ? 'border-accent bg-accent-soft text-fg-1 ring-2 ring-primary-500/30' : option.disabled ? 'border-line-2 bg-surface-2 text-fg-3 opacity-60' : 'border-line bg-surface text-fg-1 hover:border-line-strong',
              )}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="font-display text-base font-black uppercase">{option.code}</span>
                <span className={cn('text-2xs font-black uppercase', option.disabled ? 'text-fg-3' : option.available === 1 ? 'text-warning' : 'text-success')}>{option.disabled ? option.reason || 'Lotada' : availableLabel(option)}</span>
              </span>
              <span className="font-mono text-caption text-fg-2">{windowRange(option)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {place === 'volante' && (state.region
          ? <Badge tone="accent" icon={<MapPin size={12} aria-hidden />}>Região: {state.region.name}</Badge>
          : <Badge tone="neutral" icon={<MapPin size={12} aria-hidden />}>{hasAddress ? 'Região não identificada: vagas gerais' : 'Escolha o endereço para ver as vagas da região'}</Badge>)}
        <span className="text-caption text-fg-2">Vagas em {formatBrDate(date)}</span>
      </div>

      {place === 'volante' && upcoming.length > 0 && (
        <div className="space-y-2">
          <p className="m-eyebrow">Dias com vaga</p>
          <div className="flex flex-wrap gap-2">
            {upcoming.map(day => (
              <button key={day.date} type="button" aria-pressed={day.date === date} onClick={() => onPickDate(day.date)}
                className={cn('inline-flex min-h-10 items-center rounded-pill border px-3 text-caption font-bold tabular-nums transition-colors', day.date === date ? 'border-accent bg-accent-soft text-fg-1' : 'border-line bg-surface text-fg-2 hover:border-line-strong')}>
                {formatBrDate(day.date).slice(0, 5)}
              </button>
            ))}
          </div>
        </div>
      )}

      {renderGroup(null, regular)}
      {renderGroup('Fora do expediente', extras)}

      {state.options.length === 0 && (
        <Alert tone="warning" title="Nenhuma janela para esta data">{state.dateInRange ? 'A empresa não tem janelas ativas para este dia.' : 'A data está fora do período consultado. Escolha uma data a partir de hoje.'}</Alert>
      )}
      {state.options.length > 0 && !anyFree && (
        <Alert tone="warning" title="Sem vagas nesta data" action={state.next && state.next.date !== date ? (
          <Button type="button" variant="outline" size="sm" onClick={() => onPickDate(state.next!.date)}><CalendarClock size={14} aria-hidden />Próxima vaga</Button>
        ) : undefined}>
          {state.next && state.next.date !== date
            ? `Próxima disponibilidade: ${formatBrDate(state.next.date)}${state.next.startTime ? ` às ${state.next.startTime}` : ''}${state.next.windowName ? ` (${state.next.windowName})` : ''}.`
            : place === 'volante' ? 'Tente outra data ou outro endereço.' : 'Tente outra data ou outro ponto fixo.'}
        </Alert>
      )}
      {anyFree && state.next && state.next.date !== date && place === 'volante' && state.next.date < date && (
        <p className="text-caption text-fg-2">Há vaga mais cedo em {formatBrDate(state.next.date)}{state.next.startTime ? ` às ${state.next.startTime}` : ''}. <button type="button" className="font-bold text-accent hover:underline" onClick={() => onPickDate(state.next!.date)}>Usar esta data</button></p>
      )}
      {error && <p role="alert" className="text-caption font-medium text-danger">{error}</p>}
    </div>
  );
}
