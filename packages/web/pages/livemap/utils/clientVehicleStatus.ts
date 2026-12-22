import type { LocationHistory, Vehicle } from '../../../types';

/**
 * Textos que o cliente final lê. RASCUNHO: aguardam revisão do texto final;
 * ficam todos aqui para trocar sem mexer nas telas.
 */
export const CLIENT_TEXTS = {
  noPosition: 'Ainda não recebemos a primeira posição deste veículo.', // RASCUNHO
  delayedHelp: 'O aparelho está sem enviar posição. Pode ser garagem, túnel ou área sem sinal. Se continuar assim por muito tempo, fale com a gente.', // RASCUNHO
  searchPlaceholder: 'Buscar por placa ou modelo', // RASCUNHO
  noResults: 'Nenhum veículo encontrado.', // RASCUNHO
} as const;

export type ClientStatusTone = 'ok' | 'warn' | 'bad' | 'idle';

export interface ClientVehicleStatus {
  /** Frase curta e em palavras ("Parado", "Sem sinal há 3 h"). */
  label: string;
  tone: ClientStatusTone;
  moving: boolean;
  /** Orientação para o cliente quando algo pede atenção. */
  help?: string;
}

/** Movimento abaixo disto é ruído de GPS (mesmo limite do bloqueio remoto). */
const MOVING_KPH = 3;
const KNOTS_TO_KPH = 1.852;

export const ONLINE_MAX_MINUTES = 5;
export const DELAYED_MAX_MINUTES = 12 * 60;

export function ageInMinutes(timestamp: number | undefined, now = Date.now()): number | null {
  if (!Number.isFinite(timestamp) || !timestamp || timestamp <= 0) return null;
  return Math.max(0, Math.floor((now - timestamp) / 60_000));
}

export function formatAge(minutes: number): string {
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  if (minutes < 1440) return `há ${Math.floor(minutes / 60)} h`;
  const days = Math.floor(minutes / 1440);
  return `há ${days} ${days === 1 ? 'dia' : 'dias'}`;
}

/** Posições do Traccar chegam em nós; as da K-TAG não trazem velocidade. */
export function locationSpeedKph(location?: Pick<LocationHistory, 'speed' | 'provider'>): number | null {
  if (!location || !Number.isFinite(location.speed) || (location.speed as number) < 0) return null;
  if (location.provider !== 'traccar') return null;
  return Math.round((location.speed as number) * KNOTS_TO_KPH);
}

export function describeClientStatus(location: LocationHistory | undefined, now = Date.now()): ClientVehicleStatus {
  const minutes = ageInMinutes(location?.timestamp, now);
  if (minutes === null) return { label: 'Sem posição', tone: 'idle', moving: false, help: CLIENT_TEXTS.noPosition };
  if (minutes <= ONLINE_MAX_MINUTES) {
    const kph = locationSpeedKph(location);
    return kph !== null && kph > MOVING_KPH
      ? { label: `Em movimento · ${kph} km/h`, tone: 'ok', moving: true }
      : { label: 'Parado', tone: 'ok', moving: false };
  }
  if (minutes <= DELAYED_MAX_MINUTES) return { label: `Sem atualização ${formatAge(minutes)}`, tone: 'warn', moving: false, help: CLIENT_TEXTS.delayedHelp };
  return { label: `Sem sinal ${formatAge(minutes)}`, tone: 'bad', moving: false, help: CLIENT_TEXTS.delayedHelp };
}

/** Maiúsculas, sem acento e sem hífen/espaço: "abc-1234", "ABC 1234" e "abc1234" são a mesma placa. */
export const normalizeSearchText = (value: string) => value
  .normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Busca única do cliente: placa ou modelo (cor e ano ajudam quando há vários iguais). */
export function searchClientVehicles<T extends Pick<Vehicle, 'plate' | 'model' | 'color' | 'year'>>(vehicles: T[], term: string): T[] {
  const query = normalizeSearchText(term);
  if (!query) return vehicles;
  return vehicles.filter(vehicle => normalizeSearchText([vehicle.plate, vehicle.model, vehicle.color, vehicle.year].filter(Boolean).join(' ')).includes(query));
}

/** Com poucos veículos a lista cabe na tela: a busca só atrapalha. */
export const CLIENT_SEARCH_MIN_VEHICLES = 4;
export const showClientSearch = (vehicleCount: number) => vehicleCount >= CLIENT_SEARCH_MIN_VEHICLES;

/** Links de mapa para "Abrir no Maps" e "Compartilhar". */
export const mapsDirectionsUrl = (lat: number, lon: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;
export const mapsLocationUrl = (lat: number, lon: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`;
