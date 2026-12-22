import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, CarFront, CheckCircle2, ChevronRight, Clock, MapPin, RefreshCw } from 'lucide-react';
import type { LocationHistory, Tag, Vehicle, VehicleCategory } from '../../../types';
import { useNotification } from '../../../contexts/NotificationContext';
import { trackingApi } from '../../../services/trackingApi';
import { geocodingService } from '../../../services/geocoding';
import { VehicleKindIcon } from '../../../components/icons/VehicleKindIcon';
import { vehicleKind } from '../../livemap/utils/vehicleKind';
import { ageInMinutes, describeClientStatus, formatAge, locationSpeedKph, type ClientStatusTone } from '../../livemap/utils/clientVehicleStatus';
import { buildPanelTiles } from '../../livemap/utils/clientPanel';

const TONE_PILL: Record<ClientStatusTone, string> = {
  ok: 'bg-success-soft text-success',
  warn: 'bg-warning-soft text-warning',
  bad: 'bg-danger-soft text-danger',
  idle: 'bg-surface-2 text-fg-2',
};

const formatDateTime = (timestamp: number) => new Date(timestamp).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

interface ClientVehicleCardProps {
  vehicle: Vehicle;
  category?: VehicleCategory;
  tag?: Tag;
  /** Chamado depois de pedir posição nova ao equipamento, para recarregar a lista. */
  onRefreshed: () => void;
  /** Versão em lista (uma linha por veículo). */
  compact?: boolean;
}

/** Cartão do veículo na home do cliente: foto (ou ícone do tipo), placa, status, endereço e última posição. */
export const ClientVehicleCard: React.FC<ClientVehicleCardProps> = ({ vehicle, category, tag, onRefreshed, compact = false }) => {
  const navigate = useNavigate();
  const { addNotification } = useNotification();
  const lastPos = vehicle.lastPosition as LocationHistory | undefined;
  const status = describeClientStatus(lastPos);
  const speed = locationSpeedKph(lastPos);
  const chips = buildPanelTiles(lastPos).filter(tile => tile.id !== 'speed');
  const hasEquipment = Boolean(vehicle.tagId || vehicle.trackerId);
  const [resolved, setResolved] = useState<{ key: string; text: string } | null>(null);
  const [updating, setUpdating] = useState(false);
  const [updated, setUpdated] = useState(false);

  const lat = lastPos?.lat;
  const lon = lastPos?.lon;
  const hasAddress = Boolean(lastPos?.address);
  const coordinateKey = `${lat},${lon}`;
  useEffect(() => {
    if (lat === undefined || lon === undefined || hasAddress) return;
    let mounted = true;
    geocodingService.reverseGeocode(lat, lon)
      .then(text => { if (mounted) setResolved({ key: coordinateKey, text }); })
      .catch(() => { if (mounted) setResolved({ key: coordinateKey, text: 'Endereço indisponível' }); });
    return () => { mounted = false; };
  }, [lat, lon, hasAddress, coordinateKey]);
  const address = !lastPos ? 'Sem posição registrada' : lastPos.address || (resolved?.key === coordinateKey ? resolved.text : 'Buscando endereço…');

  const open = () => { if (hasEquipment) navigate(`/map?vehicleId=${encodeURIComponent(vehicle.id)}`); };

  const refresh = async (event: React.MouseEvent) => {
    event.stopPropagation();
    if ((!tag && !vehicle.trackerId) || updating) return;
    setUpdating(true);
    setUpdated(false);
    try {
      const result = tag ? await trackingApi.refreshTag(tag.id) : await trackingApi.vehiclePosition(vehicle.id);
      const outcome = 'status' in result ? result.status : result.degraded ? 'error' : 'unchanged';
      if (outcome === 'error') throw new Error(result.error || 'O equipamento não respondeu.');
      addNotification(outcome === 'updated' ? 'success' : 'info', outcome === 'updated' ? 'Posição atualizada' : 'Sem posição nova', outcome === 'updated' ? 'Recebemos a posição mais recente.' : 'O equipamento ainda não enviou nada novo.');
      setUpdated(outcome === 'updated');
      window.setTimeout(() => setUpdated(false), 3000);
      onRefreshed();
    } catch (error) {
      addNotification('error', 'Não conseguimos atualizar', error instanceof Error ? error.message : 'Tente novamente em instantes.');
    } finally {
      setUpdating(false);
    }
  };

  const details = [vehicle.model, vehicle.color].filter(Boolean).join(' · ');
  const kind = vehicleKind(vehicle, category);
  const interactive = hasEquipment
    ? { role: 'link', tabIndex: 0, 'aria-label': `Ver ${vehicle.plate} no mapa`, onClick: open, onKeyDown: (event: React.KeyboardEvent) => { if (event.key === 'Enter') open(); } }
    : {};
  const refreshButton = (tag || vehicle.trackerId) && (
    <button type="button" onClick={refresh} disabled={updating} aria-label="Atualizar posição" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-fg-2 active:bg-line disabled:opacity-50">
      {updated ? <CheckCircle2 size={16} className="text-success" /> : <RefreshCw size={16} className={updating ? 'animate-spin' : ''} />}
    </button>
  );
  const statusPill = (
    <span role="status" className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-2xs font-black uppercase tracking-wider ${TONE_PILL[status.tone]}`}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />{status.label}
    </span>
  );

  if (compact) {
    return (
      <article {...interactive} className={`flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-sm ${hasEquipment ? 'cursor-pointer active:bg-surface-2' : ''}`}>
        {vehicle.photoUrl
          ? <img src={vehicle.photoUrl} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
          : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-fg-2"><VehicleKindIcon kind={kind} size={30} /></span>}
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-black uppercase tracking-tight text-fg-1">{vehicle.plate}</h3>
          {details && <p className="truncate text-2xs text-fg-2">{details}</p>}
          <p className="mt-0.5 flex items-center gap-1 truncate text-2xs text-fg-3"><MapPin size={10} aria-hidden className="shrink-0" /><span className="truncate">{address}</span></p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span role="status" className={`rounded-full px-2 py-0.5 text-2xs font-bold ${TONE_PILL[status.tone]}`}>{status.label}</span>
          <span className="font-mono text-2xs text-fg-3">{lastPos?.timestamp ? formatAge(ageInMinutes(lastPos.timestamp) ?? 0) : '—'}</span>
        </div>
      </article>
    );
  }

  return (
    <article {...interactive} className={`overflow-hidden rounded-card-lg border border-line bg-surface shadow-sm ${hasEquipment ? 'cursor-pointer active:bg-surface-2' : ''}`}>
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          {vehicle.photoUrl
            ? <img src={vehicle.photoUrl} alt="" className="h-16 w-24 shrink-0 rounded-2xl object-cover" />
            : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-surface-2 text-fg-2"><VehicleKindIcon kind={kind} size={36} /></span>}
          <div className="flex flex-col items-end gap-2">
            {statusPill}
            {speed !== null && <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-bold text-fg-1">{speed} km/h</span>}
          </div>
        </div>

        <div className="mt-4 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-2xl font-display font-black uppercase leading-none tracking-tight text-fg-1">{vehicle.plate}</h3>
            {details && <p className="mt-1.5 truncate text-xs font-bold uppercase tracking-wide text-fg-2">{details}</p>}
          </div>
          {hasEquipment && <ChevronRight size={18} aria-hidden className="mt-1 shrink-0 text-fg-3" />}
        </div>

        {chips.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {chips.map(chip => <li key={chip.id} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs text-fg-2"><span className="text-fg-3">{chip.label}</span> <span className="font-semibold text-fg-1">{chip.value}</span></li>)}
          </ul>
        )}

        <div className="mt-4 border-t border-line pt-4">
          <p className="flex items-start gap-3 text-sm font-medium leading-snug text-fg-1"><MapPin size={16} aria-hidden className="mt-0.5 shrink-0 text-accent" /><span className="line-clamp-2">{address}</span></p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <p className="flex min-w-0 items-center gap-2 text-xs text-fg-3"><Clock size={12} aria-hidden className="shrink-0" /><span className="truncate font-mono font-bold">{lastPos?.timestamp ? `Última posição ${formatDateTime(lastPos.timestamp)}` : 'Sem localização'}</span></p>
            {refreshButton}
          </div>
        </div>
      </div>
    </article>
  );
};

/** Resumo no topo da home do cliente: frota monitorada e horário da última atualização da lista. */
export const ClientSummaryCard: React.FC<{ count: number; updatedAt: number; refreshing: boolean; onRefresh: () => void }> = ({ count, updatedAt, refreshing, onRefresh }) => (
  <section aria-label="Resumo" className="relative overflow-hidden rounded-card-lg border border-zinc-800 bg-zinc-900 p-7 shadow-xl">
    <div className="relative z-10">
      <p className="text-6xl font-display font-black leading-none tracking-tighter text-primary-500">{count}</p>
      <p className="mt-2 text-2xs font-black uppercase tracking-[0.2em] text-zinc-400">{count === 1 ? 'Veículo monitorado' : 'Frota monitorada'}</p>
      <div className="mt-5 flex items-center gap-2">
        <span className="flex w-fit items-center gap-2 rounded-full border border-white/5 bg-black/20 px-3 py-1 font-mono text-2xs text-zinc-300">
          <Activity size={10} aria-hidden className="text-emerald-500" />Atualizado {new Date(updatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
        </span>
        <button type="button" onClick={onRefresh} disabled={refreshing} aria-label="Atualizar lista" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-zinc-200 active:bg-white/20 disabled:opacity-50"><RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /></button>
      </div>
    </div>
    <CarFront aria-hidden size={150} strokeWidth={1} className="pointer-events-none absolute -bottom-6 -right-6 -rotate-[10deg] text-zinc-800/60" />
  </section>
);
