import React, { useEffect, useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import type { SecurityIncident, SecurityInterestPoint, SecurityRoutePoint } from '@ktag/shared';
import { selectRecentRoutePoints } from '@ktag/shared';
import { SegmentedControl } from '../../../components/ui';
import { MAP_STYLES, MAP_STYLE_OPTIONS, type MapStyleKey } from '../mapStyles';
import { formatDateTime } from '../incidentUtils';
import { formatDuration } from '@ktag/shared';

const incidentIcon = L.divIcon({
  className: '',
  html: '<span style="display:block;width:18px;height:18px;border-radius:9999px;background:#f59e0b;border:3px solid #18181b;box-shadow:0 0 0 2px #f59e0b66"></span>',
  iconSize: [18, 18], iconAnchor: [9, 9],
});

const Fit: React.FC<{ points: Array<[number, number]> }> = ({ points }) => {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 17 });
    window.setTimeout(() => map.invalidateSize(), 250);
  }, [map, points]);
  return null;
};

interface Props {
  incident: SecurityIncident;
  route: SecurityRoutePoint[];
  interestPoints: SecurityInterestPoint[];
}

/** Mapa da ficha: local do sinistro, rota dos últimos 15 dias, últimas posições e locais de interesse. */
export const IncidentMap: React.FC<Props> = ({ incident, route, interestPoints }) => {
  const [style, setStyle] = useState<MapStyleKey>('google');
  const layer = MAP_STYLES[style];
  const recent = useMemo(() => selectRecentRoutePoints(route, 8), [route]);
  const occurrence = incident.occurrenceLocation;
  const fitPoints = useMemo<Array<[number, number]>>(() => [
    ...(occurrence ? [[occurrence.lat, occurrence.lon] as [number, number]] : []),
    ...recent.map(point => [point.lat, point.lon] as [number, number]),
    ...interestPoints.map(point => [point.lat, point.lon] as [number, number]),
    ...(incident.location ? [[incident.location.lat, incident.location.lon] as [number, number]] : []),
  ], [occurrence, recent, interestPoints, incident.location]);

  return (
    <div className="space-y-3">
      <SegmentedControl<MapStyleKey> aria-label="Estilo do mapa" value={style} onChange={setStyle} options={MAP_STYLE_OPTIONS} className="sm:max-w-md" />
      <div className="h-[22rem] overflow-hidden rounded-2xl border border-line bg-surface-2 lg:h-[28rem]">
        <MapContainer center={occurrence ? [occurrence.lat, occurrence.lon] : [-14.2, -51.9]} zoom={occurrence ? 15 : 4} scrollWheelZoom className="h-full w-full" aria-label="Mapa da ocorrência">
          <TileLayer key={style} url={layer.url} subdomains={layer.subdomains} attribution={layer.attribution} maxZoom={layer.maxZoom} />
          <Fit points={fitPoints} />
          {route.length > 1 && <Polyline positions={route.map(point => [point.lat, point.lon] as [number, number])} pathOptions={{ color: '#dc2626', weight: 3, opacity: 0.6 }} />}
          {recent.map((point, index) => (
            <CircleMarker key={`${point.timestamp}`} center={[point.lat, point.lon]} radius={index === 0 ? 8 : 5} pathOptions={{ color: '#2563eb', fillColor: '#3b82f6', fillOpacity: 0.85, weight: 2 }}>
              <Popup>{index === 0 ? 'Posição mais recente' : 'Posição recente'}<br />{formatDateTime(point.timestamp)}</Popup>
            </CircleMarker>
          ))}
          {interestPoints.map(point => (
            <CircleMarker key={point.id} center={[point.lat, point.lon]} radius={12} pathOptions={{ color: '#dc2626', fillColor: '#ef4444', fillOpacity: 0.35, weight: 2 }}>
              <Popup>
                <strong>Local de interesse</strong><br />{point.address || 'Endereço indisponível'}<br />
                {point.visitCount} {point.visitCount === 1 ? 'visita' : 'visitas'} · permanência {formatDuration(point.totalDwellMs)}
              </Popup>
            </CircleMarker>
          ))}
          {occurrence && (
            <Marker position={[occurrence.lat, occurrence.lon]} icon={incidentIcon}>
              <Popup><strong>Local do sinistro</strong><br />{occurrence.address || 'Endereço não informado'}<br />{formatDateTime(incident.timestamp)}</Popup>
            </Marker>
          )}
        </MapContainer>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-caption text-fg-2" aria-label="Legenda do mapa">
        <li><span aria-hidden className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-accent" />Local do sinistro</li>
        <li><span aria-hidden className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-info" />Últimas posições</li>
        <li><span aria-hidden className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-danger" />Locais de interesse</li>
      </ul>
    </div>
  );
};
