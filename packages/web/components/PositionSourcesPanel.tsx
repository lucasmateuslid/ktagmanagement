import React from 'react';
import { MapPin } from 'lucide-react';
import { POSITION_SOURCE_LABEL, POSITION_SOURCE_ROLE, type PositionDivergence, type PositionSource } from '@ktag/shared';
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
  /** Fonte da posição do veículo: o rastreador; a tag se ele não tem posição ou está mudo (contingência). */
  current: PositionSource | null;
  divergence: PositionDivergence;
  now?: number;
  className?: string;
}

function SourceLine({ source, row, isCurrent, now, silent }: { source: PositionSource; row: PositionSourceRow; isCurrent: boolean; now: number; silent: boolean }) {
  const { position } = row;
  return (
    <li className="flex items-start gap-3 py-3">
      <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-fg-2"><MapPin size={16} aria-hidden /></div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-fg-1">{POSITION_SOURCE_LABEL[source]}</span>
          {row.equipmentId && <span className="truncate font-mono text-caption text-fg-3">{row.equipmentId}</span>}
          {silent ? <Badge tone="amber" size="xs">Sem comunicar</Badge> : <Badge tone={isCurrent ? 'accent' : 'neutral'} size="xs">{isCurrent ? 'Principal' : POSITION_SOURCE_ROLE[source]}</Badge>}
          {isCurrent && <span className="text-2xs font-semibold text-fg-2">Posição do veículo</span>}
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
 * As duas posições de um veículo que tem tag E rastreador, lado a lado (rastreador principal, tag como redundância), com o aviso de divergência.
 * Uso interno: o cliente final continua vendo uma posição só.
 */
export function PositionSourcesPanel({ tag, tracker, current, divergence, now = Date.now(), className }: Props) {
  const notice = divergenceNotice(divergence);
  // Contingência: o veículo tem rastreador com posição, mas a principal passou a ser a da tag (rastreador mudo).
  const failover = current === 'tag' && Boolean(tracker?.position);
  return (
    <div className={className}>
      {failover && tracker?.position && (
        <Alert tone="warning" title="A tag assumiu como posição principal" className="mb-2">
          O rastreador está sem comunicar ({timeAgo(tracker.position.timestamp, now)}). A posição do veículo passou a ser a da tag e volta para o rastreador assim que ele comunicar de novo.
        </Alert>
      )}
      <ul className="divide-y divide-line" aria-label="Posição por equipamento">
        {tracker && <SourceLine source="tracker" row={tracker} isCurrent={current === 'tracker'} now={now} silent={failover} />}
        {tag && <SourceLine source="tag" row={tag} isCurrent={current === 'tag'} now={now} silent={false} />}
      </ul>
      {notice && (notice.tone === 'warning'
        ? <Alert tone="warning" title={notice.title} className="mt-2">{notice.text}</Alert>
        : <p className="mt-2 text-caption text-fg-2"><span className="font-semibold text-fg-1">{notice.title}.</span> {notice.text}</p>)}
    </div>
  );
}
