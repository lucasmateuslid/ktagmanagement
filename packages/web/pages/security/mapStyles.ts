export type MapStyleKey = 'google' | 'satellite' | 'hybrid' | 'osm';

export const MAP_STYLES: Record<MapStyleKey, { label: string; url: string; subdomains: string[]; attribution: string; maxZoom: number }> = {
  google: { label: 'Google', url: 'https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', subdomains: ['0', '1', '2', '3'], attribution: 'Map data © Google', maxZoom: 20 },
  satellite: { label: 'Satélite', url: 'https://mt{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', subdomains: ['0', '1', '2', '3'], attribution: 'Imagery © Google', maxZoom: 20 },
  hybrid: { label: 'Híbrido', url: 'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', subdomains: ['0', '1', '2', '3'], attribution: 'Map data © Google', maxZoom: 20 },
  osm: { label: 'Ruas (OSM)', url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', subdomains: ['a', 'b', 'c'], attribution: '© OpenStreetMap', maxZoom: 19 },
};

export const MAP_STYLE_OPTIONS = (Object.keys(MAP_STYLES) as MapStyleKey[]).map(value => ({ value, label: MAP_STYLES[value].label }));
