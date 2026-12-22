import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronUp, ExternalLink, History, MapPin, MapPinned, RefreshCw, Share2, Signpost } from 'lucide-react';
import type { LocationHistory, Vehicle, VehicleCategory } from '../../../types';
import { useNotification } from '../../../contexts/NotificationContext';
import { VehicleBlockingControls } from '../../../components/VehicleBlockingControls';
import { ClientVehicleSafety } from './ClientVehicleSafety';
import { VehicleKindIcon } from '../../../components/icons/VehicleKindIcon';
import { vehicleKind } from '../utils/vehicleKind';
import { CLIENT_TEXTS, describeClientStatus, mapsDirectionsUrl, mapsLocationUrl, type ClientStatusTone } from '../utils/clientVehicleStatus';
import { buildPanelSlots, extrasFromLocation, streetViewUrl, type ClientVehicleExtras } from '../utils/clientPanel';

const TONE_PILL: Record<ClientStatusTone, string> = {
  ok: 'bg-success-soft text-success',
  warn: 'bg-warning-soft text-warning',
  bad: 'bg-danger-soft text-danger',
  idle: 'bg-surface-2 text-fg-2',
};
const TONE_DOT: Record<ClientStatusTone, string> = { ok: 'bg-success', warn: 'bg-warning', bad: 'bg-danger', idle: 'bg-fg-3' };

/** "22/12/2026 08:03": data e hora completas, para o cliente conferir quando o equipamento falou. */
export const formatDateTime = (timestamp: number) => {
  const date = new Date(timestamp);
  return `${date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};

/** "às 14:05" se for de hoje, senão "em 21/12 às 14:05". */
export function formatUpdatedAt(timestamp: number, now = Date.now()): string {
  const date = new Date(timestamp);
  const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const sameDay = new Date(now).toDateString() === date.toDateString();
  return sameDay ? `às ${time}` : `em ${date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${time}`;
}

interface ClientVehicleSheetProps {
  vehicle?: Vehicle;
  category?: VehicleCategory;
  lastLoc?: LocationHistory;
  resolvedAddress?: string;
  /** Ignição, voltagem, odômetro e máxima do dia: o quadro aparece quando o dado chegar. */
  extras?: ClientVehicleExtras;
  isExpanded: boolean;
  toggleExpanded: () => void;
  onBack: () => void;
  onFetchHistory: () => void;
  onRefresh: () => Promise<{ status: string; error?: string }>;
  /** Círculo da âncora para o mapa desenhar (null quando não há). */
  /** Onde a ficha está na tela (janela), para o mapa centralizar o veículo na parte livre. */
  onLayout?: (rect: { top: number; left: number; right: number; bottom: number } | null) => void;
  onAnchorZone?: (zone: { lat: number; lon: number; radiusM: number; saved: boolean } | null) => void;
}

const secondaryAction = 'flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl bg-surface-2 px-1 text-xs font-semibold text-fg-1 transition-colors duration-quick active:bg-line disabled:opacity-40';

export const ClientVehicleSheet: React.FC<ClientVehicleSheetProps> = ({
  vehicle, category, lastLoc, resolvedAddress, extras, isExpanded, toggleExpanded, onBack, onFetchHistory, onRefresh, onAnchorZone, onLayout,
}) => {
  const { addNotification } = useNotification();
  const [now, setNow] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const asideRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = asideRef.current;
    if (!element || !onLayout) return;
    const report = () => { const box = element.getBoundingClientRect(); onLayout({ top: box.top, left: box.left, right: box.right, bottom: box.bottom }); };
    report();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(report);
    observer?.observe(element);
    window.addEventListener('resize', report);
    return () => { observer?.disconnect(); window.removeEventListener('resize', report); onLayout(null); };
  }, [onLayout]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const status = describeClientStatus(lastLoc, now);
  const kind = vehicleKind(vehicle, category);
  const hasTracker = Boolean(vehicle?.trackerId);
  // O campo `clientBlockingAllowed` nem sempre chega ao app do cliente: só `false` explícito esconde o bloqueio; o servidor decide o resto.
  const canBlock = hasTracker && vehicle?.clientBlockingAllowed !== false;
  const slots = buildPanelSlots(lastLoc, { ...extrasFromLocation(lastLoc), ...extras }, hasTracker ? 'tracker' : 'tag');
  const details = [vehicle?.model, vehicle?.color, vehicle?.year].filter(Boolean).join(' · ');

  const share = async () => {
    if (!lastLoc) return;
    const url = mapsLocationUrl(lastLoc.lat, lastLoc.lon);
    const text = `${vehicle?.plate ? `${vehicle.plate} — ` : ''}${status.label}`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: vehicle?.plate || 'Localização', text, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      addNotification('success', 'Link copiado', 'Cole em uma conversa para enviar a localização.');
    } catch (error) {
      if ((error as DOMException)?.name === 'AbortError') return; // o cliente fechou a folha de compartilhar
      addNotification('error', 'Não foi possível compartilhar', 'Tente novamente em instantes.');
    }
  };

  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const result = await onRefresh();
      if (result.status === 'error') throw new Error(result.error || 'O equipamento não respondeu.');
      addNotification(result.status === 'updated' ? 'success' : 'info', result.status === 'updated' ? 'Posição atualizada' : 'Sem posição nova', result.status === 'updated' ? 'Recebemos a posição mais recente.' : 'O equipamento ainda não enviou nada novo.');
    } catch (error) {
      addNotification('error', 'Não conseguimos atualizar', error instanceof Error ? error.message : 'Tente novamente em instantes.');
    } finally {
      setRefreshing(false);
    }
  };

  const open = (url: string) => window.open(url, '_blank', 'noopener,noreferrer');

  return (
    <aside
      ref={asideRef}
      aria-label="Ficha do veículo"
      className="absolute inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-dropdown flex max-h-[72dvh] flex-col overflow-hidden rounded-t-card border border-line bg-surface shadow-float md:bottom-0 md:left-4 md:right-auto md:top-4 md:max-h-none md:w-96 md:rounded-card"
    >
      <div className="flex shrink-0 items-center gap-3 px-4 pb-2 pt-3">
        <button type="button" onClick={onBack} aria-label="Voltar para a lista de veículos" className="-ml-2 flex h-10 w-10 items-center justify-center rounded-xl text-fg-2 active:bg-surface-2"><ChevronLeft size={22} /></button>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent"><VehicleKindIcon kind={kind} size={30} /></div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-black uppercase leading-tight tracking-tight text-fg-1">{vehicle?.plate || 'Veículo'}</h2>
          {details && <p className="truncate text-xs text-fg-2">{details}</p>}
        </div>
        <button type="button" onClick={refresh} disabled={refreshing || !vehicle} aria-label="Atualizar posição" className="flex h-10 w-10 items-center justify-center rounded-xl text-fg-2 active:bg-surface-2 disabled:opacity-40"><RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} /></button>
        <button type="button" onClick={toggleExpanded} aria-label={isExpanded ? 'Recolher ficha' : 'Abrir ficha'} aria-expanded={isExpanded} className="flex h-10 w-10 items-center justify-center rounded-xl text-fg-2 active:bg-surface-2">{isExpanded ? <ChevronDown size={20} /> : <ChevronUp size={20} />}</button>
      </div>

      <div className="px-4 pb-3">
        <p role="status" className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-bold ${TONE_PILL[status.tone]}`}><span className={`h-2 w-2 rounded-full ${TONE_DOT[status.tone]}`} />{status.label}</p>
      </div>

      {isExpanded && (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4 custom-scrollbar">
          {vehicle?.photoUrl && <img src={vehicle.photoUrl} alt={`Foto do veículo ${vehicle.plate}`} className="h-40 w-full rounded-2xl object-cover" />}

          {status.help && <p className="rounded-2xl bg-surface-2 p-3 text-xs leading-relaxed text-fg-2">{status.help}</p>}

          {lastLoc ? (
            <>
              <div className="flex items-start gap-3 rounded-2xl border border-line bg-accent-soft p-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface text-accent"><MapPin size={20} aria-hidden /></span>
                <div className="min-w-0">
                  <p className="text-2xs font-black uppercase tracking-wider text-fg-2">Onde está agora</p>
                  <p className="mt-0.5 text-base font-bold leading-snug text-fg-1">{resolvedAddress || 'Buscando o endereço…'}</p>
                </div>
              </div>
              <dl aria-label="Horários" className={`grid gap-2 ${lastLoc.communicatedAt ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <div className="rounded-2xl bg-surface-2 px-3 py-2.5">
                  <dt className="text-2xs font-bold uppercase tracking-wider text-fg-3">Posicionou</dt>
                  <dd className="mt-1 font-mono text-sm font-bold text-fg-1">{formatDateTime(lastLoc.timestamp)}</dd>
                </div>
                {lastLoc.communicatedAt ? (
                  <div className="rounded-2xl bg-surface-2 px-3 py-2.5">
                    <dt className="text-2xs font-bold uppercase tracking-wider text-fg-3">Comunicou</dt>
                    <dd className="mt-1 font-mono text-sm font-bold text-fg-1">{formatDateTime(lastLoc.communicatedAt)}</dd>
                  </div>
                ) : null}
              </dl>
            </>
          ) : <p className="text-sm text-fg-2">{CLIENT_TEXTS.noPosition}</p>}

          <button type="button" onClick={onFetchHistory} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-fg-on-accent transition-colors duration-quick hover:bg-accent-hover"><History size={18} />Histórico</button>

          <dl aria-label="Painel do veículo" className="grid grid-cols-2 gap-2">
            {slots.map(slot => (
              <div key={slot.id} className="rounded-2xl bg-surface-2 px-3 py-2.5">
                <dt className="text-2xs font-bold uppercase tracking-wider text-fg-3">{slot.label}</dt>
                {slot.value !== null
                  ? <dd className="mt-1 text-base font-black text-fg-1">{slot.value}</dd>
                  : <dd className="mt-1"><span className="text-base font-black text-fg-3" aria-label="Sem dado">—</span><span className="block text-2xs leading-tight text-fg-3">{slot.missing}</span></dd>}
              </div>
            ))}
          </dl>

          {vehicle && canBlock && <VehicleBlockingControls key={`bloqueio-${vehicle.id}`} vehicleId={vehicle.id} variant="client" />}

          {vehicle && (
            <ClientVehicleSafety
              key={`seguranca-${vehicle.id}`}
              vehicleId={vehicle.id}
              position={lastLoc ? { lat: lastLoc.lat, lon: lastLoc.lon, address: resolvedAddress } : undefined}
              canBlock={canBlock}
              hasTracker={hasTracker}
              onAnchorZone={onAnchorZone}
            />
          )}

          <div className="grid grid-cols-4 gap-2">
            <button type="button" onClick={toggleExpanded} className={secondaryAction}><MapPinned size={20} />Ver no mapa</button>
            <button type="button" onClick={share} disabled={!lastLoc} className={secondaryAction}><Share2 size={20} />Compartilhar</button>
            <button type="button" onClick={() => lastLoc && open(mapsDirectionsUrl(lastLoc.lat, lastLoc.lon))} disabled={!lastLoc} className={secondaryAction}><ExternalLink size={20} />Abrir no Maps</button>
            <button type="button" onClick={() => lastLoc && open(streetViewUrl(lastLoc.lat, lastLoc.lon))} disabled={!lastLoc} className={secondaryAction}><Signpost size={20} />Ver a rua</button>
          </div>

          {vehicle && (
            <dl aria-label="Dados do veículo" className="divide-y divide-line rounded-2xl border border-line text-sm">
              {[['Modelo', vehicle.model], ['Cor', vehicle.color], ['Ano', vehicle.year]].filter(([, value]) => value).map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3 px-3 py-2.5"><dt className="text-fg-2">{label}</dt><dd className="font-semibold text-fg-1">{value}</dd></div>
              ))}
            </dl>
          )}
        </div>
      )}
    </aside>
  );
};
