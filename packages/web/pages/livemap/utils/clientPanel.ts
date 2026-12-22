import type { LocationHistory } from '../../../types';
import { locationSpeedKph } from './clientVehicleStatus';

/**
 * Dados do painel da ficha que o sistema ainda não coleta (ou só coleta de alguns equipamentos).
 * A ficha já sabe mostrá-los: quando o backend passar a preencher estes campos, os quadros aparecem
 * sozinhos. Enquanto vierem vazios, o quadro não é desenhado (cliente não vê espaço vazio).
 */
export interface ClientVehicleExtras {
  ignition?: boolean;
  voltageV?: number;
  odometerKm?: number;
  maxSpeedTodayKph?: number;
}

/**
 * Telemetria de uma posição do Traccar (mesma leitura do servidor, `positionTelemetry`): só devolve o que o
 * equipamento informou. `totalDistance` vem em metros e `power` em volts.
 */
export function telemetryFromTraccar(serverTime: string | undefined, attributes?: Record<string, unknown> | null): Pick<LocationHistory, 'communicatedAt' | 'ignition' | 'odometerKm' | 'voltageV'> {
  const result: Pick<LocationHistory, 'communicatedAt' | 'ignition' | 'odometerKm' | 'voltageV'> = {};
  const server = Date.parse(serverTime || '');
  if (Number.isFinite(server) && server > 0) result.communicatedAt = server;
  const data = attributes || {};
  if (typeof data.ignition === 'boolean') result.ignition = data.ignition;
  if (finite(data.totalDistance) && data.totalDistance >= 0) result.odometerKm = Math.round(data.totalDistance / 100) / 10;
  if (finite(data.power) && data.power > 0 && data.power < 100) result.voltageV = Math.round(data.power * 10) / 10;
  return result;
}

/** Dados extras que a posição já traz (ignição, hodômetro, tensão); o que faltar fica de fora. */
export function extrasFromLocation(location?: LocationHistory): ClientVehicleExtras {
  if (!location) return {};
  const extras: ClientVehicleExtras = {};
  if (typeof location.ignition === 'boolean') extras.ignition = location.ignition;
  if (Number.isFinite(location.odometerKm)) extras.odometerKm = location.odometerKm;
  if (Number.isFinite(location.voltageV)) extras.voltageV = location.voltageV;
  return extras;
}

export interface PanelTile { id: 'speed' | 'battery' | 'ignition' | 'voltage' | 'odometer' | 'maxSpeed'; label: string; value: string }

const number = (value: number, digits = 0) => value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export function buildPanelTiles(location?: LocationHistory, extras: ClientVehicleExtras = {}): PanelTile[] {
  const tiles: PanelTile[] = [];
  const speed = locationSpeedKph(location);
  if (speed !== null) tiles.push({ id: 'speed', label: 'Velocidade', value: `${number(speed)} km/h` });
  if (extras.ignition !== undefined) tiles.push({ id: 'ignition', label: 'Ignição', value: extras.ignition ? 'Ligada' : 'Desligada' });
  if (finite(extras.maxSpeedTodayKph)) tiles.push({ id: 'maxSpeed', label: 'Máxima hoje', value: `${number(extras.maxSpeedTodayKph)} km/h` });
  if (finite(extras.odometerKm)) tiles.push({ id: 'odometer', label: 'Odômetro', value: `${number(extras.odometerKm)} km` });
  if (finite(extras.voltageV)) tiles.push({ id: 'voltage', label: 'Voltagem', value: `${number(extras.voltageV, 1)} V` });
  if (location?.battery && finite(location.battery.level)) tiles.push({ id: 'battery', label: 'Bateria do aparelho', value: `${number(location.battery.level)}%` });
  return tiles;
}

export interface PanelSlot { id: PanelTile['id']; label: string; value: string | null; missing: string }

/**
 * Painel completo da ficha: os seis quadros aparecem sempre. Sem dado, o quadro mostra "—" e o motivo,
 * para o cliente saber se falta o equipamento informar ou se o sistema ainda não calcula.
 * `equipment`: o rastreador informa ignição, hodômetro e voltagem; a K-TAG só localiza.
 */
export function buildPanelSlots(location: LocationHistory | undefined, extras: ClientVehicleExtras = {}, equipment: 'tracker' | 'tag' = 'tag'): PanelSlot[] {
  const speed = locationSpeedKph(location);
  const unreported = equipment === 'tracker' ? 'O rastreador ainda não informou' : 'A K-TAG só localiza, não informa';
  const slots: PanelSlot[] = [
    { id: 'speed', label: 'Velocidade', value: speed !== null ? `${number(speed)} km/h` : null, missing: equipment === 'tag' ? 'A K-TAG não informa velocidade' : 'Sem posição recente' },
    { id: 'ignition', label: 'Ignição', value: extras.ignition === undefined ? null : extras.ignition ? 'Ligada' : 'Desligada', missing: unreported },
    { id: 'maxSpeed', label: 'Máxima hoje', value: finite(extras.maxSpeedTodayKph) ? `${number(extras.maxSpeedTodayKph)} km/h` : null, missing: 'Falta calcular pelo histórico do dia' },
    { id: 'odometer', label: 'Odômetro', value: finite(extras.odometerKm) ? `${number(extras.odometerKm)} km` : null, missing: unreported },
  ];
  if (!finite(extras.voltageV) && location?.battery && finite(location.battery.level)) {
    slots.push({ id: 'battery', label: 'Bateria do aparelho', value: `${number(location.battery.level)}%`, missing: unreported });
  } else {
    slots.push({ id: 'voltage', label: 'Voltagem da bateria', value: finite(extras.voltageV) ? `${number(extras.voltageV, 1)} V` : null, missing: unreported });
  }
  return slots;
}

/** Street View abre direto no app/site do Google, sem chave de API. */
export const streetViewUrl = (lat: number, lon: number) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lon}`;

/** Contato da empresa que o cliente vê na aba Contato (cadastrado em Configurações). */
/** `phone` é o telefone comercial (nome mantido para não perder o que as empresas já cadastraram). */
export interface SupportContact { phone?: string; emergencyPhone?: string; whatsapp?: string; email?: string; site?: string; hours?: string }

export type ContactKind = 'phone' | 'emergency' | 'whatsapp' | 'email' | 'site';
export interface ContactLink { kind: ContactKind; label: string; value: string; href: string }

const digitsOnly = (value: string) => value.replace(/\D/g, '');
/** Número brasileiro sem DDI (10 ou 11 dígitos) ganha o 55. */
const withCountry = (digits: string) => (digits.length === 10 || digits.length === 11 ? `55${digits}` : digits);

function formatPhone(digits: string): string {
  const national = digits.startsWith('55') && digits.length > 11 ? digits.slice(2) : digits;
  if (national.length === 11) return `(${national.slice(0, 2)}) ${national.slice(2, 7)}-${national.slice(7)}`;
  if (national.length === 10) return `(${national.slice(0, 2)}) ${national.slice(2, 6)}-${national.slice(6)}`;
  return national;
}

export function normalizeSiteUrl(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(candidate);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export function contactLinks(contact?: SupportContact | null): ContactLink[] {
  if (!contact) return [];
  const links: ContactLink[] = [];
  const phone = withCountry(digitsOnly(contact.phone || ''));
  if (phone.length >= 12) links.push({ kind: 'phone', label: 'Ligar comercial', value: formatPhone(phone), href: `tel:+${phone}` });
  const emergency = withCountry(digitsOnly(contact.emergencyPhone || ''));
  if (emergency.length >= 12) links.push({ kind: 'emergency', label: 'Ligar emergência', value: formatPhone(emergency), href: `tel:+${emergency}` });
  const whatsapp = withCountry(digitsOnly(contact.whatsapp || ''));
  if (whatsapp.length >= 12) links.push({ kind: 'whatsapp', label: 'WhatsApp', value: formatPhone(whatsapp), href: `https://wa.me/${whatsapp}` });
  const email = (contact.email || '').trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) links.push({ kind: 'email', label: 'E-mail', value: email, href: `mailto:${email}` });
  const site = normalizeSiteUrl(contact.site || '');
  if (site) links.push({ kind: 'site', label: 'Site', value: site.replace(/^https?:\/\//, '').replace(/\/$/, ''), href: site });
  return links;
}
