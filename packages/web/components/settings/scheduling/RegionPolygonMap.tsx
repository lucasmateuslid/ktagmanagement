import * as React from 'react';
import { MapContainer, Marker, Polygon, Polyline, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import type { OperationalRegion } from '@ktag/shared';
import { polygonBounds, roundCoordinate, type LatLng } from '../../../utils/schedulingConfigForm';

const FALLBACK_CENTER: LatLng = { lat: -15.78, lng: -47.93 };

const vertexIcon = (color: string, first: boolean) => L.divIcon({
  className: '',
  html: `<span style="display:block;width:14px;height:14px;border-radius:${first ? '3px' : '50%'};background:#fff;border:3px solid ${color};box-shadow:0 1px 4px rgba(0,0,0,.45)"></span>`,
  iconSize: [14, 14],
  iconAnchor: [7, 7],
});

function ClickToAdd({ active, onAdd }: { active: boolean; onAdd: (point: LatLng) => void }) {
  useMapEvents({ click: event => { if (active) onAdd({ lat: roundCoordinate(event.latlng.lat), lng: roundCoordinate(event.latlng.lng) }); } });
  return null;
}

function FitOnce({ polygon, center }: { polygon: LatLng[]; center: LatLng }) {
  const map = useMap();
  const done = React.useRef(false);
  React.useEffect(() => {
    if (done.current) return;
    done.current = true;
    const bounds = polygonBounds(polygon);
    if (bounds && polygon.length > 1) map.fitBounds(bounds, { padding: [32, 32], maxZoom: 16 });
    else map.setView([center.lat, center.lng], polygon.length ? 15 : 12);
  }, [map, polygon, center]);
  // Recalcula o tamanho depois do layout; cancela se a tela sair antes (mapa já removido).
  React.useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 250);
    return () => window.clearTimeout(timer);
  }, [map]);
  return null;
}

/** Editor de polígono: clique no mapa para criar vértices, arraste para ajustar. */
export function RegionPolygonMap({
  polygon, onChange, color = '#3b82f6', center, others, drawing, regionKey,
}: {
  polygon: LatLng[];
  onChange: (polygon: LatLng[]) => void;
  color?: string;
  center?: LatLng;
  others: OperationalRegion[];
  drawing: boolean;
  /** Remonta o mapa ao trocar de região (reenquadra o polígono). */
  regionKey: string;
}) {
  const base = center || polygon[0] || others.find(item => item.polygon?.length)?.polygon?.[0] || FALLBACK_CENTER;
  const positions = polygon.map(point => [point.lat, point.lng] as [number, number]);
  return (
    <div className={`isolate overflow-hidden rounded-xl border border-line ${drawing ? 'cursor-crosshair' : ''}`}>
      <MapContainer key={regionKey} center={[base.lat, base.lng]} zoom={12} scrollWheelZoom className="h-80 w-full sm:h-96" style={{ cursor: drawing ? 'crosshair' : undefined }}>
        <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <FitOnce polygon={polygon} center={base} />
        <ClickToAdd active={drawing} onAdd={point => onChange([...polygon, point])} />
        {others.filter(item => item.polygon && item.polygon.length >= 3).map(item => (
          <Polygon key={item.id} positions={item.polygon!.map(point => [point.lat, point.lng] as [number, number])} pathOptions={{ color: item.color || '#71717a', weight: 1, fillOpacity: 0.08, dashArray: '4 4', interactive: false }} />
        ))}
        {polygon.length >= 3
          ? <Polygon positions={positions} pathOptions={{ color, weight: 2, fillColor: color, fillOpacity: 0.2, interactive: false }} />
          : polygon.length === 2 && <Polyline positions={positions} pathOptions={{ color, weight: 2, dashArray: '6 6', interactive: false }} />}
        {polygon.map((point, index) => (
          <Marker
            key={`${index}-${polygon.length}`}
            position={[point.lat, point.lng]}
            draggable
            icon={vertexIcon(color, index === 0)}
            eventHandlers={{
              dragend: event => {
                const { lat, lng } = (event.target as L.Marker).getLatLng();
                onChange(polygon.map((item, i) => (i === index ? { lat: roundCoordinate(lat), lng: roundCoordinate(lng) } : item)));
              },
            }}
          />
        ))}
      </MapContainer>
    </div>
  );
}
