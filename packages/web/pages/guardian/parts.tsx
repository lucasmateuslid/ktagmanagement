import * as React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Clock } from 'lucide-react';
import { GUARDIAN_STATUS_LABEL, type GuardianTreatment } from '@ktag/shared';
import { Badge } from '../../components/ui';
import { cn } from '../../lib/utils';
import { silenceLabel, type GuardianBand, type GuardianRow, type TreatmentState } from '../../utils/guardian';

type BadgeTone = React.ComponentProps<typeof Badge>['tone'];

export const STATE_LABEL: Record<TreatmentState, string> = {
  untreated: 'Sem tratativa',
  in_treatment: 'Em tratativa',
  pending_review: 'Análise pendente',
  ok: 'Em dia',
};

const STATE_TONE: Record<TreatmentState, BadgeTone> = {
  untreated: 'red',
  in_treatment: 'accent',
  pending_review: 'blue',
  ok: 'emerald',
};

export const stateLabelOf = (row: GuardianRow) =>
  row.state === 'in_treatment' && row.treatment ? `Em tratativa: ${GUARDIAN_STATUS_LABEL[row.treatment.status]}` : STATE_LABEL[row.state];

export function StateBadge({ row }: { row: GuardianRow }) {
  return <Badge tone={STATE_TONE[row.state]} size="xs">{stateLabelOf(row)}</Badge>;
}

/** Cor da faixa: verde recente, azul atrasada, âmbar até 3 dias, vermelho nas faixas longas, cinza para nunca. */
export function bandTone(band: GuardianBand): BadgeTone {
  if (band.kind === 'recent') return 'emerald';
  if (band.kind === 'delayed') return 'blue';
  if (band.kind === 'never') return 'zinc';
  if (band.kind === 'alert' && (band.severity ?? 0) >= 2) return 'red';
  return 'accent';
}

export const bandBarClass = (band: GuardianBand): string => {
  if (band.kind === 'recent') return 'bg-success';
  if (band.kind === 'delayed') return 'bg-info';
  if (band.kind === 'never') return 'bg-fg-3';
  if (band.kind === 'alert' && (band.severity ?? 0) >= 2) return 'bg-danger';
  return 'bg-warning';
};

export function BandBadge({ band }: { band: GuardianBand }) {
  return <Badge tone={bandTone(band)} size="xs">{band.label}</Badge>;
}

/** Linha da lista: um link real para a ficha do veículo, com placa, tempo sem comunicar e situação. */
export function VehicleRow({ row, className }: { row: GuardianRow; className?: string }) {
  const silence = silenceLabel(row);
  return (
    <Link
      to={`/guardian/${encodeURIComponent(row.vehicle.id)}`}
      className={cn(
        'group flex min-h-14 items-center gap-3 px-4 py-3 transition-colors duration-quick hover:bg-surface-2 focus-visible:bg-surface-2',
        className,
      )}
    >
      <div className="w-20 shrink-0 text-right sm:w-24">
        <p className={cn('font-display text-lg font-black leading-none tabular-nums', row.offline ? 'text-danger' : 'text-fg-1')}>{silence}</p>
        <p className="mt-1 flex items-center justify-end gap-1 text-2xs font-black uppercase text-fg-3">
          <Clock size={10} aria-hidden />{row.lastSeenAt === null ? 'sem sinal' : 'sem sinal há'}
        </p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-mono text-sm font-bold uppercase text-fg-1">{row.vehicle.plate}</span>
          <span className="truncate text-sm text-fg-2">{row.vehicle.model}</span>
        </p>
        <p className="mt-0.5 truncate text-caption text-fg-3">
          {[row.client?.name, row.company?.name].filter(Boolean).join(' · ') || 'Sem cliente vinculado'}
          {row.treatment?.assignedToName && row.state !== 'ok' ? ` · Responsável: ${row.treatment.assignedToName}` : ''}
        </p>
      </div>
      <div className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
        <BandBadge band={row.band} />
        <StateBadge row={row} />
      </div>
      <ChevronRight size={16} aria-hidden className="shrink-0 text-fg-3 transition-transform duration-quick group-hover:translate-x-0.5" />
    </Link>
  );
}

/** Em telas estreitas os selos vão para uma segunda linha dentro do próprio link. */
export function VehicleRowCompactBadges({ row }: { row: GuardianRow }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3 sm:hidden">
      <BandBadge band={row.band} />
      <StateBadge row={row} />
    </div>
  );
}

export function RowList({ rows, empty }: { rows: GuardianRow[]; empty?: React.ReactNode }) {
  if (!rows.length) return <>{empty}</>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
      {rows.map(row => (
        <li key={row.vehicle.id}>
          <VehicleRow row={row} />
          <VehicleRowCompactBadges row={row} />
        </li>
      ))}
    </ul>
  );
}

export const treatmentSummary = (treatment: GuardianTreatment) =>
  `${treatment.vehiclePlate}${treatment.vehicleModel ? ` · ${treatment.vehicleModel}` : ''}`;
