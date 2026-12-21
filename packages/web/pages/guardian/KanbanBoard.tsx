import * as React from 'react';
import { Link } from 'react-router-dom';
import { GripVertical } from 'lucide-react';
import { GUARDIAN_STATUS_LABEL, type GuardianTreatment } from '@ktag/shared';
import { Select } from '../../components/ui';
import { cn } from '../../lib/utils';
import {
  kanbanMove, silenceLabel, type GuardianRow, type KanbanColumn, type KanbanColumnId, type KanbanMove,
} from '../../utils/guardian';
import { BandBadge } from './parts';

export interface KanbanDrop { from: KanbanColumnId; to: KanbanColumnId; move: KanbanMove; row?: GuardianRow; treatment?: GuardianTreatment }

interface Props {
  columns: KanbanColumn[];
  /** Sem permissão de gerenciar, o quadro é só leitura. */
  canMove: boolean;
  busyVehicleId: string | null;
  onMove: (drop: KanbanDrop) => void;
}

const COLUMN_ACCENT: Partial<Record<KanbanColumnId, string>> = {
  untreated: 'bg-danger',
  review: 'bg-info',
  resolved: 'bg-success',
};

interface DragPayload { from: KanbanColumnId; vehicleId: string }
const MIME = 'application/x-guardian-card';

/**
 * Quadro Kanban da central de tratativas. Cada coluna é uma etapa do processo. Arrastar muda a etapa;
 * para teclado e toque cada cartão tem também o seletor "Mover para".
 */
export function KanbanBoard({ columns, canMove, busyVehicleId, onMove }: Props) {
  const [dragging, setDragging] = React.useState<DragPayload | null>(null);
  const [over, setOver] = React.useState<KanbanColumnId | null>(null);

  const find = (payload: DragPayload): Pick<KanbanDrop, 'row' | 'treatment'> => {
    const column = columns.find(item => item.id === payload.from);
    return {
      row: column?.rows.find(row => row.vehicle.id === payload.vehicleId),
      treatment: column?.resolved?.find(item => item.vehicleId === payload.vehicleId),
    };
  };

  const drop = (to: KanbanColumnId, payload: DragPayload | null) => {
    setOver(null); setDragging(null);
    if (!payload || !canMove) return;
    const target = find(payload);
    const move = kanbanMove(payload.from, to, { offline: target.row?.offline });
    if (!move) return;
    onMove({ from: payload.from, to, move, ...target });
  };

  const targets = (from: KanbanColumnId, offline?: boolean) =>
    columns.filter(column => kanbanMove(from, column.id, { offline })).map(column => ({ value: column.id, label: column.title }));

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0" role="region" aria-label="Quadro de tratativas">
      <div className="flex min-h-[calc(100dvh-26rem)] min-w-max items-stretch gap-3 lg:min-w-0 lg:[&>*]:min-w-64 lg:[&>*]:flex-1">
        {columns.map(column => {
          const count = column.id === 'resolved' ? column.resolved?.length ?? 0 : column.rows.length;
          const accepts = Boolean(dragging && canMove && kanbanMove(dragging.from, column.id, { offline: find(dragging).row?.offline }));
          return (
            <section
              key={column.id}
              aria-label={`${column.title}, ${count}`}
              onDragOver={event => { if (accepts) { event.preventDefault(); setOver(column.id); } }}
              onDragLeave={() => setOver(current => (current === column.id ? null : current))}
              onDrop={event => {
                event.preventDefault();
                let payload = dragging;
                try { payload = JSON.parse(event.dataTransfer.getData(MIME)) as DragPayload; } catch { /* usa o estado local */ }
                drop(column.id, payload);
              }}
              className={cn(
                'flex w-72 shrink-0 flex-col rounded-2xl border bg-surface-2 transition-colors duration-quick lg:w-auto',
                over === column.id ? 'border-accent bg-primary-500/10' : 'border-line',
                dragging && !accepts && dragging.from !== column.id && 'opacity-60',
              )}
            >
              <header className="space-y-1 border-b border-line px-3 py-3">
                <div className="flex items-center gap-2">
                  <span className={cn('h-4 w-1 shrink-0 rounded-pill', COLUMN_ACCENT[column.id] ?? 'bg-accent')} aria-hidden />
                  <h3 className="min-w-0 flex-1 truncate text-label-sm font-black uppercase text-fg-1">{column.title}</h3>
                  <span className="rounded-pill bg-surface px-2 py-0.5 text-caption font-black tabular-nums text-fg-2">{count.toLocaleString('pt-BR')}</span>
                </div>
                <p className="text-caption text-fg-3">{column.hint}</p>
              </header>
              <ul className="flex-1 space-y-2 overflow-y-auto p-2 lg:max-h-[calc(100dvh-20rem)]">
                {column.id === 'resolved'
                  ? (column.resolved ?? []).map(item => (
                    <li key={item.id}>
                      <KanbanTreatmentCard
                        treatment={item}
                        draggable={canMove}
                        onDragStart={() => setDragging({ from: 'resolved', vehicleId: item.vehicleId })}
                        onDragEnd={() => { setDragging(null); setOver(null); }}
                        moveControl={canMove ? (
                          <MoveSelect
                            options={targets('resolved')}
                            onPick={to => drop(to as KanbanColumnId, { from: 'resolved', vehicleId: item.vehicleId })}
                            disabled={busyVehicleId === item.vehicleId}
                          />
                        ) : null}
                      />
                    </li>
                  ))
                  : column.rows.map(row => (
                    <li key={row.vehicle.id}>
                      <KanbanCard
                        row={row}
                        busy={busyVehicleId === row.vehicle.id}
                        draggable={canMove}
                        onDragStart={() => setDragging({ from: column.id, vehicleId: row.vehicle.id })}
                        onDragEnd={() => { setDragging(null); setOver(null); }}
                        moveControl={canMove ? (
                          <MoveSelect
                            options={targets(column.id, row.offline)}
                            onPick={to => drop(to as KanbanColumnId, { from: column.id, vehicleId: row.vehicle.id })}
                            disabled={busyVehicleId === row.vehicle.id}
                          />
                        ) : null}
                      />
                    </li>
                  ))}
                {count === 0 && <li className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-caption text-fg-3">Nenhum veículo nesta etapa.</li>}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function MoveSelect({ options, onPick, disabled }: { options: Array<{ value: string; label: string }>; onPick: (to: string) => void; disabled?: boolean }) {
  if (!options.length) return null;
  return <Select<string> value={undefined} onChange={onPick} options={options} placeholder="Mover para…" disabled={disabled} className="h-10" />;
}

interface CardChrome { draggable: boolean; onDragStart: () => void; onDragEnd: () => void; moveControl: React.ReactNode }

function KanbanCard({ row, busy, draggable, onDragStart, onDragEnd, moveControl }: CardChrome & { row: GuardianRow; busy: boolean }) {
  return (
    <article
      draggable={draggable}
      onDragStart={event => {
        event.dataTransfer.setData(MIME, JSON.stringify({ from: row.state === 'pending_review' ? 'review' : row.state === 'untreated' ? 'untreated' : row.treatment?.status ?? 'untreated', vehicleId: row.vehicle.id }));
        event.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      aria-busy={busy}
      className={cn('space-y-2 rounded-xl border border-line bg-surface p-3 shadow-sm', draggable && 'cursor-grab active:cursor-grabbing', busy && 'opacity-60')}
    >
      <div className="flex items-start gap-2">
        {draggable && <GripVertical size={14} aria-hidden className="mt-1 shrink-0 text-fg-3" />}
        <Link to={`/guardian/${encodeURIComponent(row.vehicle.id)}`} className="min-w-0 flex-1 hover:text-accent">
          <p className="font-mono text-sm font-bold uppercase text-fg-1">{row.vehicle.plate}</p>
          <p className="truncate text-caption text-fg-2">{row.vehicle.model}</p>
        </Link>
        <p className="shrink-0 text-right font-display text-base font-black leading-none tabular-nums text-danger">{silenceLabel(row)}</p>
      </div>
      <p className="truncate text-caption text-fg-3">{row.client?.name || 'Sem cliente vinculado'}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <BandBadge band={row.band} />
        {row.treatment?.assignedToName && <span className="truncate text-2xs font-black uppercase text-fg-3">{row.treatment.assignedToName}</span>}
      </div>
      {moveControl}
    </article>
  );
}

function KanbanTreatmentCard({ treatment, draggable, onDragStart, onDragEnd, moveControl }: CardChrome & { treatment: GuardianTreatment }) {
  return (
    <article
      draggable={draggable}
      onDragStart={event => {
        event.dataTransfer.setData(MIME, JSON.stringify({ from: 'resolved', vehicleId: treatment.vehicleId }));
        event.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={cn('space-y-2 rounded-xl border border-line bg-surface p-3 shadow-sm', draggable && 'cursor-grab active:cursor-grabbing')}
    >
      <Link to={`/guardian/${encodeURIComponent(treatment.vehicleId)}`} className="block hover:text-accent">
        <p className="font-mono text-sm font-bold uppercase text-fg-1">{treatment.vehiclePlate}</p>
        <p className="truncate text-caption text-fg-2">{treatment.vehicleModel}</p>
      </Link>
      <p className="text-caption text-fg-3">
        {GUARDIAN_STATUS_LABEL.resolved}{treatment.resolvedAt ? ` em ${new Date(treatment.resolvedAt).toLocaleDateString('pt-BR')}` : ''}
      </p>
      {moveControl}
    </article>
  );
}
