import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet';
import { AlertTriangle, CheckCircle2, Clock, MapPin, ShieldAlert } from 'lucide-react';
import type { PublicTrackingResponse } from '@ktag/shared';
import { Badge, EmptyState, Skeleton } from '../components/ui';
import { SecurityApiError, fetchPublicTracking } from '../services/securityApi';
import { MAP_STYLES } from './security/mapStyles';
import { formatDateTime } from './security/incidentUtils';

const REFRESH_MS = 60_000;

const Recenter: React.FC<{ lat: number; lon: number }> = ({ lat, lon }) => {
  const map = useMap();
  useEffect(() => { map.setView([lat, lon], Math.max(map.getZoom(), 16), { animate: true }); }, [map, lat, lon]);
  return null;
};

/** Página pública (sem login) do link de monitoramento. O token do endereço é a credencial. */
export const PublicTracking: React.FC = () => {
  const { token = '' } = useParams();
  const [data, setData] = useState<PublicTrackingResponse | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    let stopped = false;
    const poll = () => fetchPublicTracking(token, true)
      .then(result => {
        if (cancelled) return;
        setData(result); setError(null);
        stopped = !result.live;
      })
      .catch(e => {
        if (cancelled) return;
        const status = e instanceof SecurityApiError ? e.status : 0;
        // Link inválido, expirado ou revogado é definitivo; falhas de rede mantêm a última posição e tentam de novo.
        if (status === 404 || status === 410) { stopped = true; setData(null); }
        setError({ status, message: (e as Error).message || 'Não foi possível atualizar o rastreamento.' });
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    void poll();
    const timer = window.setInterval(() => { if (!stopped && !document.hidden) void poll(); }, REFRESH_MS);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [token]);

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-app p-6" role="status" aria-label="Carregando rastreamento"><Skeleton className="h-40 w-full max-w-md" /></div>;
  }

  if (!data) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-app p-6">
        <EmptyState
          icon={<AlertTriangle size={22} aria-hidden />}
          title={error?.status === 410 ? 'Link expirado ou desativado' : 'Link inválido'}
          description={error?.status === 410 ? 'Solicite um novo link ao responsável pela ocorrência.' : error?.message || 'O endereço informado não corresponde a nenhum rastreamento.'}
        />
      </main>
    );
  }

  const layer = MAP_STYLES.google;
  const location = data.location;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-app">
      <header className="z-header flex items-center justify-between gap-4 border-b border-line bg-surface p-4 shadow-sm md:p-6">
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-danger text-white"><ShieldAlert size={24} aria-hidden /></div>
          <div className="min-w-0">
            <p className="m-eyebrow m-eyebrow-accent">Canal de emergência</p>
            <h1 className="truncate font-display text-lg font-black uppercase tracking-tight text-fg-1">Rastreamento · <span className="font-mono tracking-widest">{data.plate}</span></h1>
          </div>
        </div>
        {data.live && <Badge tone="red"><span aria-hidden className="mr-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-danger" />Tempo real</Badge>}
      </header>

      <main className="relative flex-1">
        {location ? (
          <MapContainer center={[location.lat, location.lon]} zoom={16} scrollWheelZoom className="h-full w-full" aria-label="Última posição do veículo">
            <TileLayer url={layer.url} subdomains={layer.subdomains} attribution={layer.attribution} maxZoom={layer.maxZoom} />
            <Recenter lat={location.lat} lon={location.lon} />
            <CircleMarker center={[location.lat, location.lon]} radius={11} pathOptions={{ color: '#ffffff', weight: 3, fillColor: '#dc2626', fillOpacity: 1 }}>
              <Popup>{data.plate}<br />{location.address || `${location.lat.toFixed(6)}, ${location.lon.toFixed(6)}`}</Popup>
            </CircleMarker>
          </MapContainer>
        ) : (
          <div className="flex h-full items-center justify-center p-6"><EmptyState icon={<MapPin size={22} aria-hidden />} title="Aguardando sinal" description="Ainda não há uma posição disponível para este veículo. A página atualiza sozinha." /></div>
        )}

        <section aria-label="Dados do veículo" className="absolute inset-x-4 bottom-4 z-dropdown rounded-card border border-line bg-surface/95 p-5 shadow-2xl backdrop-blur-md md:inset-x-auto md:right-6 md:w-80">
          <h2 className="font-display text-xl font-black uppercase tracking-tight text-fg-1"><span className="font-mono tracking-widest">{data.plate}</span></h2>
          {data.model && <p className="text-label-sm uppercase text-fg-2">{data.model}</p>}
          <dl className="mt-4 space-y-3">
            <div className="flex items-start gap-3"><MapPin size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden /><div><dt className="m-eyebrow">Última localização</dt><dd className="mt-1 text-sm text-fg-1">{location ? (location.address || `${location.lat.toFixed(6)}, ${location.lon.toFixed(6)}`) : '—'}</dd></div></div>
            <div className="flex items-start gap-3"><Clock size={16} className="mt-0.5 shrink-0 text-info" aria-hidden /><div><dt className="m-eyebrow">Posição de</dt><dd className="mt-1 text-sm text-fg-1">{formatDateTime(location?.at)}</dd></div></div>
          </dl>
          {data.status === 'recovered' && <p className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-500/10 p-3 text-label-xs uppercase text-success"><CheckCircle2 size={16} aria-hidden />Veículo recuperado</p>}
          {error && data.live && <p role="status" className="mt-4 text-caption text-warning">Sem conexão com o servidor. Mantendo a última posição conhecida.</p>}
          <p className="mt-4 text-caption text-fg-3">Link válido até {formatDateTime(data.expiresAt)}.</p>
        </section>
      </main>

      <footer className="border-t border-line bg-surface p-3 text-center">
        <p className="text-2xs font-bold uppercase tracking-widest text-fg-3">Uso exclusivo das autoridades. O compartilhamento indevido é crime.</p>
      </footer>
    </div>
  );
};
