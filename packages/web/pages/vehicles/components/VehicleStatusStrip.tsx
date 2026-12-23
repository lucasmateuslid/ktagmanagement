import React from 'react';
import { BatteryFull, BatteryLow, CalendarClock, Clock, Lock, MapPin, Wifi, WifiOff } from 'lucide-react';
import { Button, Skeleton } from '../../../components/ui';
import { cn } from '../../../lib/utils';
import type { RecordPart } from '../hooks/useVehicleRecord';
import type { PositionLineReading, StatusTone, StripItem } from '../utils/vehicleStatus';

const TONE_TEXT: Record<StatusTone, string> = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  neutral: 'text-fg-1',
};

const ICON_TONE: Record<StatusTone, string> = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  neutral: 'text-fg-3',
};

function ItemIcon({ item }: { item: StripItem }) {
  const tone = item.reading?.tone ?? 'neutral';
  const className = ICON_TONE[tone];
  switch (item.key) {
    case 'communication': return tone === 'success' ? <Wifi size={14} aria-hidden className={className} /> : <WifiOff size={14} aria-hidden className={className} />;
    case 'battery': return tone === 'danger' || tone === 'warning' ? <BatteryLow size={14} aria-hidden className={className} /> : <BatteryFull size={14} aria-hidden className={className} />;
    case 'blocking': return <Lock size={14} aria-hidden className={className} />;
    default: return <CalendarClock size={14} aria-hidden className={className} />;
  }
}

function Cell({ item, onRetry }: { item: StripItem; onRetry: (part: RecordPart) => void }) {
  return (
    <div className="min-w-0 bg-surface p-4">
      <dt className="flex items-center gap-2 text-label-xs uppercase text-fg-3">
        <ItemIcon item={item} />
        {item.label}
      </dt>
      <dd className="mt-2">
        {item.loading || !item.reading ? (
          <div role="status" aria-label={`Carregando ${item.label.toLowerCase()}`}>
            <Skeleton h={20} className="w-28" />
            <Skeleton h={14} className="mt-2 w-20" />
          </div>
        ) : (
          <>
            <p className={cn('break-words text-base font-bold', TONE_TEXT[item.reading.tone])}>{item.reading.value}</p>
            {item.reading.hint && <p className="mt-1 break-words text-caption text-fg-2">{item.reading.hint}</p>}
            {item.retryPart && (
              <Button type="button" variant="link" className="mt-1 h-10 px-0" onClick={() => onRetry(item.retryPart as RecordPart)}>
                Tentar novamente
              </Button>
            )}
          </>
        )}
      </dd>
    </div>
  );
}

interface Props {
  items: StripItem[];
  position: PositionLineReading;
  /** Há tag ou rastreador vinculado: sem isso o mapa não tem o que mostrar. */
  hasTracking: boolean;
  onRetry: (part: RecordPart) => void;
}

/**
 * Situação do veículo em uma olhada: comunicação, bateria, último comando de bloqueio e próximo serviço,
 * mais a última posição. Só leitura: nenhum botão daqui envia, agenda ou cancela comando.
 */
export function VehicleStatusStrip({ items, position, hasTracking, onRetry }: Props) {
  return (
    <section aria-label="Situação do veículo" className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
      <dl className="grid grid-cols-1 gap-px bg-line sm:grid-cols-2 lg:grid-cols-4">
        {items.map(item => <Cell key={item.key} item={item} onRetry={onRetry} />)}
      </dl>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1 border-t border-line px-4 py-3 text-sm">
        <MapPin size={16} aria-hidden className="mt-0.5 shrink-0 text-fg-3" />
        <p className="min-w-0 flex-1 text-fg-1">
          <span className="font-bold">Última posição: </span>
          {position.at === null ? (
            <span className="text-fg-2">
              {position.address ? `${position.address}. ` : ''}
              {position.timeLabel}.
              {!hasTracking && ' Vincule uma tag ou rastreador para acompanhar no mapa.'}
            </span>
          ) : (
            <>
              <span className="break-words">{position.address ?? 'Endereço ainda não disponível'}</span>
              <span className="text-fg-2">, </span>
              <span className="font-mono">{position.timeLabel}</span>
              {position.ageLabel && <span className="ml-1 text-fg-2">({position.ageLabel})</span>}
            </>
          )}
        </p>
        {position.old && (
          <span className="inline-flex items-center gap-1 text-caption font-bold text-warning">
            <Clock size={14} aria-hidden /> Posição antiga
          </span>
        )}
      </div>
    </section>
  );
}
