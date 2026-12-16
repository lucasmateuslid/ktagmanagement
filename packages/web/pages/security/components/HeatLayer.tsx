import { useEffect } from 'react';
import L from 'leaflet';
import { useMap } from 'react-leaflet';

/** Ponto [lat, lon, intensidade 0..1]. */
export type HeatPoint = [number, number, number];

let heatReady: Promise<void> | null = null;
/** leaflet.heat é um UMD que espera `L` global: expõe o Leaflet e importa o plugin uma única vez. */
const loadHeatPlugin = () => {
  heatReady ||= (async () => {
    (window as unknown as { L: typeof L }).L = L;
    await import('leaflet.heat');
  })();
  return heatReady;
};

export const HeatLayer: React.FC<{ points: HeatPoint[]; radius?: number; blur?: number }> = ({ points, radius = 26, blur = 22 }) => {
  const map = useMap();
  useEffect(() => {
    let layer: L.Layer | null = null;
    let cancelled = false;
    void loadHeatPlugin().then(() => {
      if (cancelled) return;
      layer = (L as unknown as { heatLayer: (data: HeatPoint[], options: object) => L.Layer }).heatLayer(points, {
        radius, blur, maxZoom: 14, minOpacity: 0.35,
        gradient: { 0.2: '#3b82f6', 0.45: '#facc15', 0.7: '#f97316', 1: '#dc2626' },
      });
      layer.addTo(map);
    });
    return () => { cancelled = true; if (layer) map.removeLayer(layer); };
  }, [map, points, radius, blur]);
  return null;
};
