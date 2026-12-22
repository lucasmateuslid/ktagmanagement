/**
 * Escolhas do cliente para um veículo (âncora e alertas). Ficam só neste aparelho (localStorage): o servidor
 * ainda não tem onde guardá-las nem quem as execute. A tela diz isso ao cliente em vez de fingir vigilância.
 */
export type AnchorAction = 'notify' | 'notify_block';
export type AlertKey = 'ignition' | 'speed' | 'anchor' | 'offline' | 'blocking' | 'battery';
export type DurationUnit = 'minutes' | 'hours' | 'days' | 'months';

export interface AnchorPrefs {
  enabled: boolean;
  radiusM: number;
  action: AnchorAction;
  centerLat?: number;
  centerLon?: number;
  centerLabel?: string;
  savedAt?: number;
}
export interface VehiclePrefs { anchor: AnchorPrefs; alerts: Record<AlertKey, boolean> }

export const RADIUS_MIN_M = 50;
export const RADIUS_MAX_M = 5000;
export const RADIUS_PRESETS_M = [100, 300, 500, 1000];

export interface AlertDefinition { key: AlertKey; label: string; needsTracker?: boolean; needsBlocking?: boolean }
export const ALERT_DEFINITIONS: AlertDefinition[] = [
  { key: 'ignition', label: 'Ignição ligada ou desligada', needsTracker: true },
  { key: 'speed', label: 'Excesso de velocidade' },
  { key: 'anchor', label: 'Saiu da âncora' },
  { key: 'offline', label: 'Ficou sem comunicar' },
  { key: 'blocking', label: 'Bloqueio e desbloqueio', needsBlocking: true },
  { key: 'battery', label: 'Bateria baixa', needsTracker: true },
];

export const DURATION_UNITS: { value: DurationUnit; one: string; many: string }[] = [
  { value: 'minutes', one: 'minuto', many: 'minutos' },
  { value: 'hours', one: 'hora', many: 'horas' },
  { value: 'days', one: 'dia', many: 'dias' },
  { value: 'months', one: 'mês', many: 'meses' },
];

export const defaultVehiclePrefs = (): VehiclePrefs => ({
  anchor: { enabled: false, radiusM: 300, action: 'notify' },
  alerts: { ignition: false, speed: false, anchor: false, offline: false, blocking: false, battery: false },
});

export const clampRadius = (meters: number): number => {
  if (!Number.isFinite(meters)) return 300;
  return Math.min(RADIUS_MAX_M, Math.max(RADIUS_MIN_M, Math.round(meters / 10) * 10));
};

export const formatRadius = (meters: number): string => {
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;
};

export function describeDuration(value: number, unit: DurationUnit): string {
  const amount = Number.isFinite(value) && value > 0 ? Math.floor(value) : 1;
  const names = DURATION_UNITS.find(item => item.value === unit) || DURATION_UNITS[1];
  return `${amount} ${amount === 1 ? names.one : names.many}`;
}

const storageKey = (vehicleId: string) => `monitora360:veiculo:${vehicleId}`;
const getStorage = (): Pick<Storage, 'getItem' | 'setItem'> | null => {
  try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
};

/** Lê as escolhas guardadas; qualquer valor estranho volta ao padrão em vez de quebrar a ficha. */
export function loadVehiclePrefs(vehicleId: string, storage = getStorage()): VehiclePrefs {
  const prefs = defaultVehiclePrefs();
  if (!storage || !vehicleId) return prefs;
  try {
    const raw = JSON.parse(storage.getItem(storageKey(vehicleId)) || 'null');
    if (!raw || typeof raw !== 'object') return prefs;
    const anchor = raw.anchor || {};
    prefs.anchor = {
      enabled: anchor.enabled === true,
      radiusM: clampRadius(Number(anchor.radiusM)),
      action: anchor.action === 'notify_block' ? 'notify_block' : 'notify',
      ...(Number.isFinite(anchor.centerLat) && Number.isFinite(anchor.centerLon) ? { centerLat: anchor.centerLat, centerLon: anchor.centerLon } : {}),
      ...(typeof anchor.centerLabel === 'string' ? { centerLabel: anchor.centerLabel.slice(0, 200) } : {}),
      ...(Number.isFinite(anchor.savedAt) ? { savedAt: anchor.savedAt } : {}),
    };
    for (const definition of ALERT_DEFINITIONS) prefs.alerts[definition.key] = raw.alerts?.[definition.key] === true;
  } catch { /* guardado corrompido: usa o padrão */ }
  return prefs;
}

export function saveVehiclePrefs(vehicleId: string, prefs: VehiclePrefs, storage = getStorage()): boolean {
  if (!storage || !vehicleId) return false;
  try { storage.setItem(storageKey(vehicleId), JSON.stringify(prefs)); return true; } catch { return false; }
}
