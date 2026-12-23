
import React, { useEffect, useRef, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MapContainer, TileLayer, Marker, Polyline, useMap, Popup, Tooltip as MapTooltip, ZoomControl, CircleMarker, Circle } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import L from 'leaflet';
import { formatDistance, positionDivergence, positionSourceOf, trackerPositionId } from '@ktag/shared';
import { primarySourceOf } from '../lib/positionFailover';
import { LocationHistory, Vehicle, VehicleCategory, Tag } from '../types';
import { MotorcycleIcon as FaMotorcycle } from './icons/MotorcycleIcon';
import { BoatIcon, CarIcon as FaCar, PickupIcon, TruckIcon as FaTruck } from './icons/VehicleShapeIcons';
import { Package as FaBox, BatteryCharging, Check, Layers, LocateFixed } from 'lucide-react';
import { hasValidCoordinates } from '../pages/livemap/utils/livemapFilters';
import { vehicleEquipmentKind } from '../pages/livemap/utils/vehicleTracking';
import { HISTORY_SOURCE_COLOR, splitHistoryBySource } from '../pages/livemap/utils/historySource';

const RN_CENTER = { lat: -5.791008, lon: -35.208888 };
const escapeHtml = (value: string) => value.replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character] || character);

// Componente auxiliar para renderizar o ícone correto
const VehicleIconComponent = ({ type, catName, size = 16, className = '', isUnlinked = false }: { type?: string, catName?: string, size?: number, className?: string, isUnlinked?: boolean }) => {
  if (isUnlinked) return <FaBox size={size} className={className} />;
  
  const t = (type || '').toLowerCase();
  const n = (catName || '').toLowerCase();
  
  if (/jet\s?-?ski|moto aqu[aá]tica/.test(`${t} ${n}`)) return <BoatIcon size={size} className={className} />;
  if (/barco|lancha|veleiro|iate|n[aá]utic/.test(`${t} ${n}`)) return <BoatIcon size={size} className={className} />;
  if (t === 'motos' || n.includes('moto')) return <FaMotorcycle size={size} className={className} />;
  if (/pick-?up|picape|caminhonete/.test(`${t} ${n}`)) return <PickupIcon size={size} className={className} />;
  if (t === 'caminhoes' || n.includes('caminhão') || n.includes('truck')) return <FaTruck size={size} className={className} />;
  if (t === 'carros' || n.includes('carro') || n.includes('passeio')) return <FaCar size={size} className={className} />;
  
  // Tipo desconhecido: um carro é melhor que um "?" para quem só quer achar o veículo.
  return <FaCar size={size} className={className} />;
};

const createVehicleIcon = (
    isSelected: boolean, 
    categoryType?: string, 
    categoryName?: string, 
    color = '#f59e0b', 
    isUnlinked = false,
    showPlates = false,
    plateText = '',
    equipmentKind: 'tag' | 'tracker' | 'both' | 'none' = 'none',
    showSourceBadge = true,
    /** Tag de um veículo que também tem rastreador: pino menor e tracejado (a posição principal é a do rastreador). */
    isRedundant = false
) => {
  const size = isSelected ? 20 : 16;
  const pin = isRedundant ? (isSelected ? 42 : 30) : (isSelected ? 48 : 36);
  
  // Renderiza o componente React Icon para string HTML
  const iconHtml = renderToStaticMarkup(
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' }}>
        <VehicleIconComponent type={categoryType} catName={categoryName} size={size} isUnlinked={isUnlinked} />
    </div>
  );
  
  // Se for unlinked, muda a cor do pin
  const bg = isUnlinked ? (isSelected ? '#eab308' : '#ca8a04') : (isSelected ? color : '#ffffff');
  const textColor = isUnlinked ? '#ffffff' : (isSelected ? '#000000' : '#18181b');
  const sourceBadge = !showSourceBadge ? '' : equipmentKind === 'both' ? 'T+R' : equipmentKind === 'tracker' ? 'R' : equipmentKind === 'tag' ? 'T' : '';
  const sourceColor = equipmentKind === 'both' ? '#7c3aed' : equipmentKind === 'tracker' ? '#0284c7' : '#d97706';

  // Badge HTML (condicional)
  const badgeLines = [showPlates && plateText && !isUnlinked ? escapeHtml(plateText) : ''].filter(Boolean);
  const badgeHtml = badgeLines.length ? `
    <div style="
        position: absolute;
        bottom: ${isSelected ? '54px' : '42px'};
        left: 50%;
        transform: translateX(-50%);
        background-color: #09090b;
        color: #ffffff;
        padding: 2px 6px;
        border-radius: 4px;
        font-family: 'Manrope', sans-serif;
        font-size: 10px;
        font-weight: 800;
        text-transform: uppercase;
        white-space: nowrap;
        box-shadow: 0 2px 4px rgba(0,0,0,0.2);
        border: 1px solid #27272a;
        z-index: 1000;
        max-width: 210px;
        overflow: hidden;
        text-overflow: ellipsis;
        ${badgeLines.length > 1 ? 'line-height: 1.35;' : ''}
    ">
        ${badgeLines.join('<br>')}
        <div style="
            position: absolute;
            bottom: -4px;
            left: 50%;
            transform: translateX(-50%);
            width: 0; 
            height: 0; 
            border-left: 4px solid transparent;
            border-right: 4px solid transparent;
            border-top: 4px solid #09090b;
        "></div>
    </div>
  ` : '';

  return L.divIcon({
    className: 'custom-div-icon',
    html: `
      <div style="position: relative;">
          ${badgeHtml}
          <div style="
              background: ${bg};
              width: ${pin}px;
              height: ${pin}px;
              border: ${isSelected ? '4px' : '3px'} ${isRedundant ? 'dashed' : 'solid'} ${isSelected ? '#ffffff' : '#18181b'};
              opacity: ${isRedundant ? 0.92 : 1};
              border-radius: 50%;
              display: flex;
              align-items: center;
              justify-content: center;
              box-shadow: 0 10px 25px rgba(0,0,0,0.3);
              transform: translate(-50%, -50%);
              transition: all 0.3s ease;
              color: ${textColor};
          ">
              ${iconHtml}
          </div>
          ${sourceBadge ? `<div style="position:absolute;left:${isSelected ? '11px' : '7px'};top:${isSelected ? '8px' : '6px'};background:${sourceColor};color:#fff;border:2px solid #fff;border-radius:6px;padding:1px 3px;font-size:8px;font-weight:900;line-height:1;white-space:nowrap;box-shadow:0 2px 4px #0004">${sourceBadge}</div>` : ''}
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0]
  });
};

// Custom Cluster Icon
const createClusterCustomIcon = function (cluster: any) {
  return L.divIcon({
    html: `<div>${cluster.getChildCount()}</div>`,
    className: 'marker-cluster-custom',
    iconSize: L.point(40, 40, true),
  });
};

/** Retângulo (em coordenadas da janela) que a ficha do cliente ocupa sobre o mapa. */
export interface ViewportRect { top: number; left: number; right: number; bottom: number }

/** Quanto do mapa a ficha cobre: embaixo (celular) ou na lateral esquerda (tela larga). */
const coveredInsets = (map: L.Map, rect?: ViewportRect | null) => {
  if (!rect) return { left: 0, bottom: 0 };
  const box = map.getContainer().getBoundingClientRect();
  const wide = rect.right - rect.left > box.width * 0.8;
  if (wide) return { left: 0, bottom: Math.max(0, Math.min(box.height * 0.85, box.bottom - rect.top)) };
  return { left: Math.max(0, Math.min(box.width * 0.6, rect.right - box.left + 8)), bottom: 0 };
};

/**
 * Mapa do cliente: o veículo selecionado fica no centro da parte livre do mapa (a que a ficha não cobre).
 * Com a ficha recolhida ele fica no meio; com a ficha levantada, mais acima. Recentraliza quando a ficha muda de altura.
 */
const ClientFocus = ({ lat, lon, focusKey, zoom, obstruction, paused }: { lat: number; lon: number; focusKey: string; zoom: number; obstruction?: ViewportRect | null; paused: boolean }) => {
  const map = useMap();
  const lastKey = useRef('');
  const lastInsets = useRef('');
  const latest = useRef({ lat, lon });
  useEffect(() => { latest.current = { lat, lon }; });
  const top = obstruction?.top, left = obstruction?.left, right = obstruction?.right, bottom = obstruction?.bottom;

  useEffect(() => {
    if (paused) return;
    const insets = coveredInsets(map, obstruction);
    const insetsKey = `${Math.round(insets.left)}:${Math.round(insets.bottom)}`;
    const newVehicle = focusKey !== lastKey.current;
    if (!focusKey || (!newVehicle && insetsKey === lastInsets.current)) return;
    lastKey.current = focusKey;
    lastInsets.current = insetsKey;
    map.setView([latest.current.lat, latest.current.lon], newVehicle ? zoom : map.getZoom(), { animate: false });
    map.panBy([-insets.left / 2, insets.bottom / 2], { animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, focusKey, zoom, paused, top, left, right, bottom]);
  return null;
};

const FocusMapOnce = ({ lat, lon, focusKey, zoom, offsetForPanel = false }: { lat: number; lon: number; focusKey: string; zoom?: number; offsetForPanel?: boolean }) => {
  const map = useMap();
  const lastFocusKey = useRef('');
  useEffect(() => {
    if (!focusKey || lastFocusKey.current === focusKey) return;
    lastFocusKey.current = focusKey;
    map.setView([lat, lon], zoom || map.getZoom(), { animate: false });
    // Deixa o marcador na área livre à direita da ficha, como no mapa de referência.
    const width = map.getContainer().clientWidth;
    if (offsetForPanel && width >= 900) map.panBy([-Math.min(360, width * 0.23), 0], { animate: true, duration: 0.5 });
  }, [focusKey, lat, lon, map, offsetForPanel, zoom]);
  return null;
};

// Centraliza o mapa na maior concentração de veículos do tenant na primeira carga.
// Usa fitBounds para escolher zoom automaticamente. Não dispara novamente após a
// primeira vez (hasFitted ref), então o usuário pode navegar livremente depois.
const FitFleetBounds = ({ locations, enabled, fitVersion }: { locations: LocationHistory[]; enabled: boolean; fitVersion: number }) => {
  const map = useMap();
  const hasFitted = useRef(false);
  const lastVersion = useRef(fitVersion);
  useEffect(() => {
    if (lastVersion.current !== fitVersion) { lastVersion.current = fitVersion; hasFitted.current = false; }
    if (!enabled || hasFitted.current || locations.length === 0) return;
    hasFitted.current = true;
    // A frota pode ter veículos espalhados pelo país. Abre na região com maior
    // concentração, mantendo os outros acessíveis por pan e zoom.
    let focus = locations;
    if (locations.length > 2) {
      let best: LocationHistory[] = [];
      for (const candidate of locations.slice(0, 200)) {
        const nearby = locations.filter(point => Math.abs(point.lat - candidate.lat) <= 0.16 && Math.abs(point.lon - candidate.lon) <= 0.16);
        if (nearby.length > best.length) best = nearby;
      }
      if (best.length > 1) focus = best;
    }
    const lls = focus.map(l => [l.lat, l.lon] as [number, number]);
    if (lls.length === 1) {
      map.setView(lls[0], 14, { animate: true });
    } else {
      map.fitBounds(L.latLngBounds(lls), { paddingTopLeft: [45, 45], paddingBottomRight: [45, 45], maxZoom: 12, animate: true });
    }
  }, [enabled, fitVersion, locations, map]);
  return null;
};

/** Área da âncora do cliente: círculo no mapa; o enquadramento deixa o círculo acima da ficha que cobre a parte de baixo. */
export interface AnchorZone { lat: number; lon: number; radiusM: number; saved: boolean }

const AnchorZoneLayer = ({ zone, obstruction }: { zone: AnchorZone; obstruction?: ViewportRect | null }) => {
  const map = useMap();
  const { lat, lon, radiusM } = zone;
  const top = obstruction?.top, left = obstruction?.left, right = obstruction?.right, bottom = obstruction?.bottom;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const bounds = L.latLng(lat, lon).toBounds(radiusM * 2);
      const covered = coveredInsets(map, obstruction);
      map.fitBounds(bounds, {
        animate: false, maxZoom: 18,
        paddingTopLeft: [covered.left + 28, 28],
        paddingBottomRight: [28, covered.bottom + 28],
      });
    }, 120);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, lat, lon, radiusM, top, left, right, bottom]);
  return (
    <Circle
      center={[lat, lon]}
      radius={radiusM}
      pathOptions={{ color: '#f59e0b', weight: 3, dashArray: zone.saved ? undefined : '8 8', fillColor: '#f59e0b', fillOpacity: zone.saved ? 0.22 : 0.14 }}
    />
  );
};

const FitHistoryBounds = ({ locations }: { locations: LocationHistory[] }) => {
  const map = useMap();
  const hasFitted = useRef(false);
  const hasLocations = locations.length > 0;
  useEffect(() => {
    if (hasFitted.current || !hasLocations) return;
    hasFitted.current = true;
    const bounds = L.latLngBounds(locations.map(item => [item.lat, item.lon] as [number, number]));
    if (!bounds.isValid()) return;

    const container = map.getContainer();
    const isMobile = container.clientWidth < 768;
    map.fitBounds(bounds, {
      paddingTopLeft: isMobile ? [28, 36] : [70, 70],
      // No celular o histórico ocupa a metade inferior; no desktop ele ocupa
      // a lateral direita. O trajeto inicial fica visível na área livre.
      paddingBottomRight: isMobile
        ? [28, Math.round(container.clientHeight * 0.54)]
        : [500, 70],
      maxZoom: 17,
      animate: true,
    });
    // O enquadramento é apenas uma ajuda inicial. Depois disso o zoom e o pan
    // pertencem ao usuário, mesmo quando endereços ou novos pontos atualizam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLocations, map]);
  return null;
};

const ResponsiveMapSize = () => {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer(); const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    observer.observe(container); window.setTimeout(() => map.invalidateSize({ animate: false }), 0);
    return () => observer.disconnect();
  }, [map]);
  return null;
};

/** Botão "minha localização": centraliza o mapa onde o cliente está (pede permissão do aparelho só ao tocar). */
const LocateMeButton = ({ className }: { className: string }) => {
  const map = useMap();
  const [position, setPosition] = useState<[number, number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const wrapper = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (wrapper.current) L.DomEvent.disableClickPropagation(wrapper.current); }, []);
  const locate = () => {
    if (busy || !('geolocation' in navigator)) { setFailed(true); return; }
    setBusy(true);
    setFailed(false);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { const next: [number, number] = [coords.latitude, coords.longitude]; setPosition(next); map.flyTo(next, Math.max(map.getZoom(), 16)); setBusy(false); },
      () => { setFailed(true); setBusy(false); },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  };
  return (
    <>
      <div ref={wrapper} className={className}>
        <button type="button" onClick={locate} disabled={busy} aria-label="Minha localização" title={failed ? 'Não foi possível obter sua localização. Verifique a permissão do aparelho.' : 'Minha localização'} className={`flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface shadow-lg transition-transform active:scale-[0.98] disabled:opacity-60 ${failed ? 'text-danger' : 'text-accent'}`}>
          <LocateFixed size={18} className={busy ? 'animate-pulse' : ''} />
        </button>
      </div>
      {position && <CircleMarker center={position} radius={8} pathOptions={{ color: '#ffffff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }} />}
    </>
  );
};

interface MapProps {
  locations: LocationHistory[];
  isFleetMode?: boolean; 
  vehicles?: Vehicle[];
  tags?: Tag[];
  categories?: VehicleCategory[];
  highlightedTagId?: string;
  selectionFocusKey?: number;
  fleetFitVersion?: number;
  showPlates?: boolean; // Nova prop
  /** Selo T / R / T+R no pin: detalhe técnico da operação, o cliente final não vê. */
  showSourceBadge?: boolean;
  /** Veículo com tag E rastreador: desenha as duas posições (um pino por fonte) e, se divergirem, a linha entre elas. Uso interno. */
  showBothSources?: boolean;
  /** Mapa do cliente final: controles livres da lista no topo, sem zoom por botão e com "minha localização". */
  clientMode?: boolean;
  /** Círculo da âncora que o cliente está montando ou já salvou. */
  anchorZone?: AnchorZone | null;
  /** Onde a ficha do cliente está na tela: o veículo selecionado fica centrado na parte livre. */
  obstruction?: ViewportRect | null;
  onMarkerClick?: (tagId: string) => void;
  mapProvider?: 'osm' | 'google';
  focusLocation?: LocationHistory | null;
  replayLocation?: LocationHistory | null;
  replayTrail?: LocationHistory[];
}

type MapLayer = 'streets' | 'google' | 'satellite' | 'hybrid';

const MAP_LAYERS: Array<{ id: MapLayer; label: string; description: string }> = [
  { id: 'streets', label: 'Ruas', description: 'Mapa claro' },
  { id: 'google', label: 'Google', description: 'Mapa padrão' },
  { id: 'satellite', label: 'Satélite', description: 'Imagem aérea' },
  { id: 'hybrid', label: 'Híbrido', description: 'Imagem com ruas' },
];

const initialMapLayer = (provider: 'osm' | 'google'): MapLayer => {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem('ktag-livemap-layer');
      if (MAP_LAYERS.some(option => option.id === saved)) return saved as MapLayer;
    } catch { /* armazenamento pode estar bloqueado */ }
  }
  return provider === 'google' ? 'google' : 'streets';
};

export const MapComponent: React.FC<MapProps> = ({ 
  locations, 
  isFleetMode = false, 
  vehicles = [], 
  tags = [],
  categories = [],
  highlightedTagId, 
  selectionFocusKey = 0,
  fleetFitVersion = 0,
  showPlates = false, // Default false
  showSourceBadge = true,
  showBothSources = false,
  clientMode = false,
  anchorZone = null,
  obstruction = null,
  onMarkerClick,
  mapProvider = 'osm', focusLocation = null, replayLocation = null, replayTrail = [],
}) => {
  const [layer, setLayer] = useState<MapLayer>(() => initialMapLayer(mapProvider));
  const [tileErrors, setTileErrors] = useState(0);
  const [isLayerMenuOpen, setIsLayerMenuOpen] = useState(false);
  const tileErrorCount = useRef(0);
  const tileUrl = layer === 'satellite'
    ? 'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}'
    : layer === 'hybrid'
      ? 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}'
      : layer === 'google'
        ? 'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  const selectLayer = (nextLayer: MapLayer) => {
    tileErrorCount.current = 0;
    setTileErrors(0);
    setLayer(nextLayer);
    setIsLayerMenuOpen(false);
    try { window.localStorage.setItem('ktag-livemap-layer', nextLayer); } catch { /* armazenamento pode estar bloqueado */ }
  };

  const handleTileError = () => {
    tileErrorCount.current += 1;
    setTileErrors(tileErrorCount.current);
    if (tileErrorCount.current < 3 || layer === 'streets') return;
    setLayer('streets');
    setIsLayerMenuOpen(false);
    try { window.localStorage.setItem('ktag-livemap-layer', 'streets'); } catch { /* armazenamento pode estar bloqueado */ }
  };
  
  // Protege o Leaflet inclusive de registros históricos gravados por versões
  // antigas sem latitude/longitude.
  const safeLocations = locations.filter(hasValidCoordinates);
  const safeFocusLocation = hasValidCoordinates(focusLocation) ? focusLocation : null;
  const safeReplayLocation = hasValidCoordinates(replayLocation) ? replayLocation : null;
  const safeReplayTrail = replayTrail.filter(hasValidCoordinates);
  // Seleção por veículo: com as duas fontes visíveis, selecionar uma destaca (e mantém no mapa) a outra também.
  const selectedVehicle = highlightedTagId && showBothSources
    ? vehicles.find(v => v.tagId === highlightedTagId || (v.trackerId && trackerPositionId(v.trackerId) === highlightedTagId)) : undefined;
  const highlightedIds = new Set<string>(highlightedTagId ? [highlightedTagId] : []);
  if (selectedVehicle?.tagId) highlightedIds.add(selectedVehicle.tagId);
  if (selectedVehicle?.trackerId) highlightedIds.add(trackerPositionId(selectedVehicle.trackerId));
  // Foco na entrada aberta (rastreador ou tag); se ela não tem posição, na outra do mesmo veículo.
  const highlightedLoc = highlightedTagId
    ? safeLocations.find(l => l.tagId === highlightedTagId) || safeLocations.find(l => highlightedIds.has(l.tagId)) || null
    : null;
  const displayLocations = highlightedLoc ? safeLocations.filter(l => highlightedIds.has(l.tagId)) : safeLocations;
  // Linha entre as duas posições do veículo selecionado, só quando divergem (ver positionDivergence).
  const selectedTagLoc = selectedVehicle?.tagId ? displayLocations.find(l => l.tagId === selectedVehicle.tagId) : undefined;
  const selectedTrackerLoc = selectedVehicle?.trackerId ? displayLocations.find(l => l.tagId === trackerPositionId(selectedVehicle.trackerId!)) : undefined;
  const divergence = selectedTagLoc && selectedTrackerLoc ? positionDivergence(selectedTagLoc, selectedTrackerLoc) : null;
  const routeLocations = isFleetMode
    ? safeLocations
    : [...safeLocations].sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));

  const historyGroups = isFleetMode || !showBothSources ? {} : splitHistoryBySource(routeLocations);

  // Última posição de cada equipamento: decide, por veículo com tag e rastreador, qual pino é o principal (e se a tag assumiu).
  const latestByEquipment = new Map<string, LocationHistory>();
  if (showBothSources) safeLocations.forEach(l => { const known = latestByEquipment.get(l.tagId); if (!known || l.timestamp > known.timestamp) latestByEquipment.set(l.tagId, l); });

  const renderMarkers = (locs: LocationHistory[]) => {
    return locs.map((loc) => {
        const isSelected = highlightedIds.has(loc.tagId);
        // Pontos de histórico trazem o vehicleId: sem ele a moto virava "?" quando o tagId do ponto não casava com o veículo.
        const vehicle = (loc.vehicleId ? vehicles.find(v => v.id === loc.vehicleId) : undefined)
          || vehicles.find(v => v.tagId === loc.tagId || (v.trackerId && `tracker:${v.trackerId}` === loc.tagId));
        const tag = tags.find(t => t.id === loc.tagId);
        const vehicleKind = vehicle ? vehicleEquipmentKind(vehicle) : 'tag';
        // Pino por fonte (T ou R) quando as duas aparecem; senão o selo continua descrevendo o veículo (T, R ou T+R).
        const equipmentKind = showBothSources && vehicleKind === 'both' ? positionSourceOf(loc.tagId) : vehicleKind;
        // Principal: o rastreador; a tag assume se ele está mudo (contingência). O outro pino é a redundância.
        const primarySource = showBothSources && vehicle && vehicle.tagId && vehicle.trackerId && vehicleKind === 'both'
          ? primarySourceOf(latestByEquipment.get(vehicle.tagId), latestByEquipment.get(trackerPositionId(vehicle.trackerId))) : null;
        const isRedundant = Boolean(primarySource) && positionSourceOf(loc.tagId) !== primarySource;
        const tagTookOver = primarySource === 'tag';
        
        const isUnlinked = !vehicle;
        const category = vehicle ? categories.find(c => c.id === vehicle.type) : undefined;

        // Lógica de cor por tempo de comunicação
        const getCommColor = () => {
            if (!loc.timestamp) return '#71717a'; // Cinza se sem tempo
            const now = Date.now();
            const diffMin = (now - loc.timestamp) / 60000;
            const diffHours = diffMin / 60;

            if (diffMin >= 0 && diffMin <= 5) return '#10b981';
            if (diffMin <= 30) return '#f59e0b';
            if (diffHours <= 3) return '#f97316';
            return '#ef4444'; // Vermelho
        };

        const statusColor = getCommColor();

        return (
          <Marker 
              key={loc.tagId} 
              position={[loc.lat, loc.lon]} 
              icon={createVehicleIcon(
                  isSelected, 
                  category?.fipeType || vehicle?.type,
                  category?.name, 
                  statusColor, 
                  isUnlinked, 
                  showPlates, // Passa estado
                  vehicle?.plate,
                  equipmentKind,
                  showSourceBadge,
                  isRedundant
              )}
              eventHandlers={{ click: () => onMarkerClick?.(loc.tagId) }}
          >
              {!isFleetMode && <Popup closeButton={false} className="custom-popup" offset={[0, -20]}>
                  <div className="min-w-[180px] p-1 font-sans">
                      <div className="flex items-center justify-between mb-2">
                          <h3 className="text-sm font-black text-zinc-900 uppercase tracking-tight">
                              {vehicle ? vehicle.plate : (tag?.name || 'Tag S/ Vínculo')}
                          </h3>
                          <span className={`text-[8px] font-black text-white px-1.5 py-0.5 rounded uppercase tracking-widest ${isUnlinked ? 'bg-amber-500' : (vehicle?.status === 'stolen' ? 'bg-red-600' : vehicle?.status === 'maintenance' ? 'bg-amber-500' : 'bg-emerald-500')}`}>
                              {isUnlinked ? 'ESTOQUE' : (vehicle?.status === 'stolen' ? 'ROUBO' : vehicle?.status === 'maintenance' ? 'MANUT' : 'ATIVO')}
                          </span>
                      </div>
                      <div className="mb-2 flex items-center gap-2 text-[9px] font-bold uppercase text-zinc-600">
                        {showSourceBadge && <>
                        <span className="rounded bg-zinc-100 px-2 py-1">{vehicleKind === 'both' ? 'Tag + rastreador' : vehicleKind === 'tracker' ? 'Rastreador' : 'Tag'}</span>
                        <span>Posição: {loc.tagId.startsWith('tracker:') ? (tagTookOver ? 'rastreador (sem comunicar)' : 'rastreador') : vehicleKind === 'both' ? (tagTookOver ? 'tag (assumiu como principal)' : 'tag (redundância)') : 'tag'}</span>
                        </>}
                      </div>

                      <div className="flex items-center gap-2 mb-2 bg-zinc-100 p-1.5 rounded-lg border border-zinc-200">
                          <div className="text-zinc-500">
                              <VehicleIconComponent type={category?.fipeType} catName={category?.name} size={16} isUnlinked={isUnlinked} />
                          </div>
                          <div className="flex flex-col">
                            <span className="text-[10px] font-black text-zinc-700 uppercase leading-none">{vehicle ? vehicle.model : (tag?.accessoryId || 'N/A')}</span>
                            <span className="text-[8px] font-bold text-zinc-400 uppercase tracking-widest">{isUnlinked ? 'Sem Vínculo' : (category?.name || 'Geral')}</span>
                          </div>
                      </div>

                      {loc.battery && (
                          <div className="flex items-center gap-2 mb-2 px-1.5">
                              <BatteryCharging size={12} style={{ color: loc.battery.color }} />
                              <div className="flex flex-col">
                                  <span className="text-[9px] font-black uppercase tracking-widest" style={{ color: loc.battery.color }}>
                                      Bateria {loc.battery.label}
                                  </span>
                                  <div className="w-full h-1 bg-zinc-200 rounded-full mt-0.5 overflow-hidden">
                                      <div className="h-full rounded-full" style={{ width: `${loc.battery.level}%`, backgroundColor: loc.battery.color }}></div>
                                  </div>
                              </div>
                          </div>
                      )}

                      <div className="pt-2 border-t border-zinc-100 flex items-center justify-between text-[9px] font-mono text-zinc-400">
                          <span>{new Date(loc.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          <span>{new Date(loc.timestamp).toLocaleDateString()}</span>
                      </div>
                  </div>
              </Popup>}
          </Marker>
        )
    });
  };

  return (
    <div className="h-full w-full relative">
        <MapContainer 
          center={highlightedLoc ? [highlightedLoc.lat, highlightedLoc.lon] : (safeLocations.length > 0 ? [safeLocations[0].lat, safeLocations[0].lon] : [RN_CENTER.lat, RN_CENTER.lon])}
          zoom={highlightedLoc ? 17 : 13} 
          zoomControl={false}
          maxZoom={22}
          maxBounds={[[-85, -180], [85, 180]]}
          maxBoundsViscosity={1}
          worldCopyJump={false}
          className="h-full w-full"
        >
          <TileLayer key={layer} url={tileUrl} maxZoom={22} maxNativeZoom={layer === 'streets' ? 19 : 22} attribution={layer === 'streets' ? '&copy; OpenStreetMap contributors' : '&copy; Google'} className={layer === 'streets' ? 'map-light-tiles' : undefined} eventHandlers={{ tileerror: handleTileError }} />
          {!clientMode && <ZoomControl position="bottomleft" />}
          {clientMode && isFleetMode && <LocateMeButton className="absolute right-3 top-16 z-[700]" />}
          <ResponsiveMapSize />
          {anchorZone && <AnchorZoneLayer zone={anchorZone} obstruction={obstruction} />}
          
          {/* Centraliza na frota do tenant na primeira carga (por-tenant, sem hardcode) */}
          {isFleetMode && <FitFleetBounds locations={safeLocations} enabled={!highlightedTagId} fitVersion={fleetFitVersion} />}
          {!isFleetMode && <FitHistoryBounds locations={routeLocations} />}
          {highlightedLoc && (clientMode
            ? <ClientFocus lat={highlightedLoc.lat} lon={highlightedLoc.lon} focusKey={`vehicle:${highlightedTagId}:${selectionFocusKey}`} zoom={17} obstruction={obstruction} paused={Boolean(anchorZone)} />
            : <FocusMapOnce lat={highlightedLoc.lat} lon={highlightedLoc.lon} focusKey={`vehicle:${highlightedTagId}:${selectionFocusKey}`} zoom={17} offsetForPanel />)}
          {safeFocusLocation && <FocusMapOnce lat={safeFocusLocation.lat} lon={safeFocusLocation.lon} focusKey={`history:${safeFocusLocation.id}`} zoom={18} />}

          {isFleetMode ? (
              highlightedTagId ? (
                  <>
                    {renderMarkers(displayLocations)}
                    {divergence?.state === 'diverged' && selectedTagLoc && selectedTrackerLoc && (
                      <Polyline positions={[[selectedTagLoc.lat, selectedTagLoc.lon], [selectedTrackerLoc.lat, selectedTrackerLoc.lon]]} color="#dc2626" weight={3} dashArray="6 8" opacity={0.9}>
                        <MapTooltip permanent direction="center" className="text-2xs font-bold">{`Divergência ${formatDistance(divergence.distanceM!)}`}</MapTooltip>
                      </Polyline>
                    )}
                  </>
              ) : (
                  <MarkerClusterGroup
                    iconCreateFunction={createClusterCustomIcon}
                    spiderfyOnMaxZoom={true}
                    showCoverageOnHover={false}
                  >
                    {renderMarkers(displayLocations)}
                  </MarkerClusterGroup>
              )
          ) : (
              <>
                {/* Histórico com as duas fontes: uma trilha por fonte, cada uma na sua cor (nunca liga um ponto da tag a um do rastreador). */}
                {historyGroups.tag?.length && historyGroups.tracker?.length ? (['tag', 'tracker'] as const).map(source => (
                  <Polyline
                    key={source}
                    positions={historyGroups[source]!.map(l => [l.lat, l.lon] as [number, number])}
                    color={HISTORY_SOURCE_COLOR[source]}
                    weight={5}
                    opacity={0.75}
                    lineCap="round"
                    lineJoin="round"
                  />
                )) : (
                <Polyline 
                    positions={routeLocations.map(l => [l.lat, l.lon] as [number, number])}
                    color="#f59e0b" 
                    weight={5} 
                    opacity={0.7} 
                    lineCap="round"
                    lineJoin="round"
                />)}
                {safeReplayTrail.length > 1 && <Polyline positions={safeReplayTrail.map(l => [l.lat, l.lon] as [number, number])} color="#0ea5e9" weight={7} opacity={0.95} lineCap="round" lineJoin="round" />}
                
                {/* Pontos intermediários */}
                {routeLocations.map((loc, idx) => (
                    <Marker 
                        key={loc.id || idx}
                        position={[loc.lat, loc.lon]}
                        icon={L.divIcon({
                            className: 'custom-div-icon',
                            html: `<div style="background: #f59e0b; width: 12px; height: 12px; border-radius: 50%; border: 2px solid white; box-shadow: 0 1px 3px rgba(0,0,0,0.3); transform: translate(-50%, -50%);"></div>`,
                            iconSize: [0, 0],
                            iconAnchor: [0, 0]
                        })}
                    >
                        <Popup className="font-sans text-xs">
                           <div className="font-bold">{new Date(loc.timestamp).toLocaleString()}</div>
                           {loc.battery && <div>Bat: {loc.battery.level}%</div>}
                        </Popup>
                    </Marker>
                ))}

                {routeLocations.length > 0 && (
                    <Marker 
                        position={[routeLocations[0].lat, routeLocations[0].lon]}
                        icon={createVehicleIcon(true, undefined, undefined, '#10b981', false, showPlates, 'INÍCIO')}
                    />
                )}
                
                {routeLocations.length > 1 && (
                    <Marker 
                        position={[routeLocations[routeLocations.length-1].lat, routeLocations[routeLocations.length-1].lon]}
                        icon={createVehicleIcon(true, undefined, undefined, '#ef4444', false, showPlates, 'FIM/ATUAL')}
                    />
                )}
                {safeReplayLocation && (
                    <Marker position={[safeReplayLocation.lat, safeReplayLocation.lon]} zIndexOffset={2000} icon={createVehicleIcon(true, undefined, undefined, '#0ea5e9', false, true, 'REPLAY')}>
                        <Popup className="font-sans text-xs"><div className="font-bold">{new Date(safeReplayLocation.timestamp).toLocaleString()}</div></Popup>
                    </Marker>
                )}
              </>
          )}
        </MapContainer>
        <div className={`absolute z-[700] ${isFleetMode && !clientMode ? 'right-3 top-[176px] sm:top-4' : 'right-3 top-3 md:right-4 md:top-4'}`}>
          <button type="button" onClick={() => setIsLayerMenuOpen(open => !open)} aria-expanded={isLayerMenuOpen} aria-label="Escolher estilo do mapa" className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 bg-white text-sky-600 shadow-lg transition-transform active:scale-[0.98] dark:border-zinc-700 dark:bg-zinc-900 dark:text-sky-400">
            <Layers size={18} />
          </button>
          {isLayerMenuOpen && (
            <div className="absolute right-0 top-[calc(100%+8px)] w-48 overflow-hidden rounded-2xl border border-zinc-200 bg-white/95 p-2 shadow-2xl backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/95" role="group" aria-label="Estilo do mapa">
              {MAP_LAYERS.map(option => (
                <button key={option.id} type="button" onClick={() => selectLayer(option.id)} className={`flex min-h-10 w-full items-center justify-between rounded-xl px-3 text-left transition-colors ${layer === option.id ? 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400' : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800'}`}>
                  <span>
                    <span className="block text-[11px] font-black">{option.label}</span>
                    <span className="block text-[9px] font-medium text-zinc-400">{option.description}</span>
                  </span>
                  {layer === option.id && <Check size={16} className="text-amber-600" strokeWidth={3} />}
                </button>
              ))}
            </div>
          )}
        </div>
        {tileErrors >= 3 && layer === 'streets' && <div className="absolute bottom-20 left-1/2 z-[800] -translate-x-1/2 rounded-xl bg-danger-soft px-4 py-2 text-xs font-bold text-danger md:bottom-4">Falha de rede no mapa. Tentando novamente em Ruas.</div>}
    </div>
  );
};
