import React from 'react';
import { MapPin } from 'lucide-react';
import { POSITION_SOURCE_LABEL, formatDistance, type PositionDivergence, type PositionSource } from '@ktag/shared';
import { Alert, Badge } from './ui';
import { divergenceNotice } from '../pages/livemap/utils/positionSourcesView';
import { formatDateTime, timeAgo } from '../pages/vehicles/utils/vehicleLabels';

export interface SourcePositionView {
  lat: number;
  lon: number;
  timestamp: number;
  address?: string | null;
}

export interface PositionSourceRow {
  /** Id do equipamento (tag ou IMEI do rastreador), só para exibir. */
  equipmentId?: string | null;
  position: SourcePositionView | null;
}

interface Props {
  tag: PositionSourceRow | null;
  tracker: PositionSourceRow | null;
  /** Fonte da posição atual (a mais recente; empate: rastreador). */
  current: PositionSource | null;
  divergence: PositionDivergence;
  now?: number;
  className?: string;
}

function SourceLine({ source, row, isCurrent, now }: { source: PositionSource; row: PositionSourceRow; isCurrent: boolean; now: number }) {
  const { position } = row;
  return (
    <li className="flex items-start gap-3 py-3">
      <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-fg-2"><MapPin size={16} aria-hidden /></div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-fg-1">{POSITION_SOURCE_LABEL[source]}</span>
          {row.equipmentId && <span className="truncate font-mono text-caption text-fg-3">{row.equipmentId}</span>}
          {isCurrent && <Badge tone="accent" size="xs">Posição atual</Badge>}
        </div>
        {position ? (
          <>
            <p className="mt-1 text-caption text-fg-2">
              <span className="font-mono tabular-nums">{formatDateTime(position.timestamp)}</span>
              <span className="ml-1">({timeAgo(position.timestamp, now)})</span>
            </p>
            <p className="font-mono text-caption tabular-nums text-fg-2">{position.lat.toFixed(5)}, {position.lon.toFixed(5)}</p>
            {position.address && <p className="mt-0.5 text-caption text-fg-2">{position.address}</p>}
          </>
        ) : <p className="mt-1 text-caption text-fg-3">Sem posição registrada.</p>}
      </div>
    </li>
  );
}

/**
 * As duas posições de um veículo que tem tag E rastreador, lado a lado, com o aviso de divergência.
 * Uso interno: o cliente final continua vendo uma posição só.
 */
export function PositionSourcesPanel({ tag, tracker, current, divergence, now = Date.now(), className }: Props) {
  const notice = divergenceNotice(divergence);
  return (
    <div className={className}>
      <ul className="divide-y divide-line" aria-label="Posição por equipamento">
        {tag && <SourceLine source="tag" row={tag} isCurrent={current === 'tag'} now={now} />}
        {tracker && <SourceLine source="tracker" row={tracker} isCurrent={current === 'tracker'} now={now} />}
      </ul>
      {notice && (notice.tone === 'warning'
        ? <Alert tone="warning" title={notice.title} className="mt-2">{notice.text}</Alert>
        : <p className="mt-2 text-caption text-fg-2"><span className="font-semibold text-fg-1">{notice.title}.</span> {notice.text}</p>)}
    </div>
  );
}

/** Uma linha para listas: "Tag há 2 min · Rastreador há 8 min" e, se divergirem, o selo com a distância. */
export function SourceSummary({ tag, tracker, divergence, now = Date.now(), className }: {
  tag?: SourcePositionView | null; tracker?: SourcePositionView | null; divergence: PositionDivergence; now?: number; className?: string;
}) {
  const part = (label: string, position?: SourcePositionView | null) => `${label} ${position ? timeAgo(position.timestamp, now) : 'sem posição'}`;
  return (
    <span className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-2xs text-fg-2 ${className || ''}`}>
      <span>{part(POSITION_SOURCE_LABEL.tag, tag)}</span>
      <span aria-hidden>·</span>
      <span>{part(POSITION_SOURCE_LABEL.tracker, tracker)}</span>
      {divergence.state === 'diverged' && <Badge tone="red" size="xs">Divergência {formatDistance(divergence.distanceM!)}</Badge>}
    </span>
  );
}
