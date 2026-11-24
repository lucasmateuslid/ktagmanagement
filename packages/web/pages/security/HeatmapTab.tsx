import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet';
import type L from 'leaflet';
import { Flame, LocateFixed } from 'lucide-react';
import type { HeatmapResult, IncidentFilters } from '@ktag/shared';
import { Button, EmptyState, SectionHeader, SegmentedControl, Skeleton } from '../../components/ui';
import { securityApi } from '../../services/securityApi';
import { HeatLayer, type HeatPoint } from './components/HeatLayer';
import { MAP_STYLES, MAP_STYLE_OPTIONS, type MapStyleKey } from './mapStyles';
import { formatDateTime, periodStart, type PeriodKey } from './incidentUtils';

const BRAZIL_BOUNDS: L.LatLngBoundsLiteral = [[-34, -74], [5.5, -34]];

const FitBounds: React.FC<{ bounds: L.LatLngBoundsLiteral | null; trigger: number }> = ({ bounds, trigger }) => {
  const map = useMap();
  useEffect(() => { if (bounds) map.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 }); }, [map, bounds, trigger]);
  return null;
};

export const HeatmapTab: React.FC = () => {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<PeriodKey>('12m');
  const [type, setType] = useState<'all' | 'theft' | 'robbery'>('all');
  const [status, setStatus] = useState<'all' | 'open' | 'recovered' | 'lost'>('all');
  const [style, setStyle] = useState<MapStyleKey>('google');
  const [state, setState] = useState<{ key: string; data?: HeatmapResult & { generatedAt: number }; error?: string } | null>(null);
  const [fitTick, setFitTick] = useState(0);
  const [fitBrazil, setFitBrazil] = useState(false);
  const key = `${period}|${type}|${status}`;
  const loading = state?.key !== key;
  const data = state?.key === key ? state.data ?? null : (state?.data ?? null);
  const error = state?.key === key ? state.error ?? null : null;

  useEffect(() => {
    let cancelled = false;
    const filters: IncidentFilters = {
      from: periodStart(period), type: type === 'all' ? undefined : type, status: status === 'all' ? undefined : status,
    };
    securityApi.heatmap(filters)
      .then(result => { if (!cancelled) { setState({ key, data: result }); setFitTick(tick => tick + 1); } })
      .catch(e => { if (!cancelled) setState({ key, error: (e as Error).message }); });
    return () => { cancelled = true; };
  }, [key, period, type, status]);

  const maxCount = useMemo(() => Math.max(1, ...(data?.points.map(point => point.count) ?? [1])), [data]);
  const heatPoints = useMemo<HeatPoint[]>(() => (data?.points ?? []).map(point => [point.lat, point.lon, point.count / maxCount]), [data, maxCount]);
  const bounds = useMemo<L.LatLngBoundsLiteral | null>(() => {
    if (fitBrazil) return BRAZIL_BOUNDS;
    if (!data?.points.length) return null;
    const lats = data.points.map(p => p.lat), lons = data.points.map(p => p.lon);
    return [[Math.min(...lats), Math.min(...lons)], [Math.max(...lats), Math.max(...lons)]];
  }, [data, fitBrazil]);
  const layer = MAP_STYLES[style];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-2">
          <SegmentedControl<PeriodKey> aria-label="Período" className="w-fit [&_button]:whitespace-nowrap [&_button]:px-3" value={period} onChange={setPeriod}
            options={[{ value: '30d', label: '30 d' }, { value: '90d', label: '90 d' }, { value: '12m', label: '12 m' }, { value: 'all', label: 'Tudo' }]} />
          <SegmentedControl<typeof type> aria-label="Tipo" className="w-fit [&_button]:whitespace-nowrap [&_button]:px-3" value={type} onChange={setType}
            options={[{ value: 'all', label: 'Todos' }, { value: 'theft', label: 'Furto' }, { value: 'robbery', label: 'Roubo' }]} />
          <SegmentedControl<typeof status> aria-label="Situação" className="w-fit [&_button]:whitespace-nowrap [&_button]:px-3" value={status} onChange={setStatus}
            options={[{ value: 'all', label: 'Todas' }, { value: 'open', label: 'Abertas' }, { value: 'recovered', label: 'Recup.' }, { value: 'lost', label: 'Perdas' }]} />
        </div>
        <div className="flex flex-wrap items-center gap-2 xl:ml-auto">
          <SegmentedControl<MapStyleKey> aria-label="Estilo do mapa" className="w-fit [&_button]:whitespace-nowrap [&_button]:px-3" value={style} onChange={setStyle} options={MAP_STYLE_OPTIONS} />
          <Button variant="outline" onClick={() => { setFitBrazil(false); setFitTick(t => t + 1); }}><LocateFixed size={14} aria-hidden /> Ocorrências</Button>
          <Button variant="outline" onClick={() => { setFitBrazil(true); setFitTick(t => t + 1); }}>Brasil</Button>
        </div>
      </div>

      {error ? (
        <EmptyState icon={<Flame size={22} aria-hidden />} title="Não foi possível carregar o mapa de calor" description={error} />
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="relative h-[28rem] overflow-hidden rounded-2xl border border-line bg-surface-2 shadow-sm lg:h-[34rem]">
            {loading && <Skeleton className="absolute inset-0 z-overlay" />}
            <MapContainer center={[-14.2, -51.9]} zoom={4} scrollWheelZoom className="h-full w-full" aria-label="Mapa de calor das ocorrências">
              <TileLayer key={style} url={layer.url} subdomains={layer.subdomains} attribution={layer.attribution} maxZoom={layer.maxZoom} />
              <FitBounds bounds={bounds} trigger={fitTick} />
              {heatPoints.length > 0 && <HeatLayer points={heatPoints} />}
              {(data?.points ?? []).map(point => (
                <CircleMarker
                  key={`${point.lat},${point.lon}`} center={[point.lat, point.lon]} radius={6 + Math.min(10, point.count * 2)}
                  pathOptions={{ color: '#dc2626', fillColor: '#dc2626', fillOpacity: 0.25, weight: 1 }}
                >
                  <Popup>
                    <strong>{point.count} {point.count === 1 ? 'ocorrência' : 'ocorrências'}</strong><br />
                    {point.address || 'Endereço não informado'}<br />
                    Última: {formatDateTime(point.lastAt)}<br />
                    {point.incidentIds.slice(0, 3).map(id => (
                      <button key={id} type="button" className="mr-2 underline" onClick={() => navigate(`/security/incidents/${id}`)}>Abrir ficha</button>
                    ))}
                  </Popup>
                </CircleMarker>
              ))}
            </MapContainer>
          </div>

          <aside className="space-y-4">
            <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
              <SectionHeader>Resumo</SectionHeader>
              <p className="mt-3 font-display text-3xl font-semibold text-fg-1">{data?.total ?? '—'}</p>
              <p className="text-caption text-fg-2">ocorrências no mapa</p>
              {!!data?.withoutLocation && <p className="mt-3 rounded-xl bg-primary-500/10 p-3 text-caption text-fg-1">{data.withoutLocation} sem coordenadas ficam fora do mapa.</p>}
            </section>
            <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
              <SectionHeader variant="neutral">Áreas com mais incidência</SectionHeader>
              <ol className="mt-3 space-y-2">
                {(data?.areas ?? []).slice(0, 8).map((area, index) => (
                  <li key={area.label} className="flex items-baseline justify-between gap-3 text-caption">
                    <span className="min-w-0 truncate text-fg-1"><span className="mr-2 font-mono text-fg-3">{index + 1}</span>{area.label}</span>
                    <span className="font-mono font-bold text-fg-1">{area.count}</span>
                  </li>
                ))}
                {!data?.areas.length && <li className="text-caption text-fg-3">Sem dados no período.</li>}
              </ol>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
};
