/** Faixa de comunicação de um equipamento rastreador (última comunicação vs. agora). */
export type CommunicationBand = 'online' | 'up_to_24h' | 'up_to_36h' | 'over_36h' | 'never' | 'unknown';

export const ONLINE_WINDOW_MS = 5 * 60_000;
export const HOUR_MS = 60 * 60_000;

/**
 * Classifica a última comunicação.
 * - `online`: até 5 min; `up_to_24h`: até 24 h; `up_to_36h`: até 36 h; `over_36h`: mais de 36 h.
 * - `never`: o equipamento nunca comunicou (sem data); `unknown`: valor inválido (não é possível afirmar).
 * Datas no futuro (relógio do dispositivo adiantado) contam como online.
 */
export function communicationBand(lastAt: number | string | Date | null | undefined, now: number = Date.now()): CommunicationBand {
  if (lastAt === null || lastAt === undefined || lastAt === '' || lastAt === 0) return 'never';
  const time = lastAt instanceof Date ? lastAt.getTime() : typeof lastAt === 'number' ? lastAt : Date.parse(lastAt);
  if (!Number.isFinite(time) || time < 0) return 'unknown';
  const age = now - time;
  if (age <= ONLINE_WINDOW_MS) return 'online';
  if (age <= 24 * HOUR_MS) return 'up_to_24h';
  if (age <= 36 * HOUR_MS) return 'up_to_36h';
  return 'over_36h';
}

export const COMMUNICATION_BAND_LABEL: Record<CommunicationBand, string> = {
  online: 'Online',
  up_to_24h: 'Até 24 h',
  up_to_36h: 'Até 36 h',
  over_36h: 'Mais de 36 h',
  never: 'Nunca comunicou',
  unknown: 'Sem informação',
};

/** Telemetria de um rastreador devolvida por GET /api/trackers/status. */
export interface TrackerStatusEntry {
  id: string;
  band: CommunicationBand;
  lastConnectionAt: number | null;
  lastPositionAt: number | null;
  ignition: boolean | null;
  blocked: boolean | null;
  /** Alimentação externa: true = carregando (fonte externa), false = descarregando (bateria interna). */
  charging: boolean | null;
  batteryLevel: number | null;
  powerVoltage: number | null;
  source: 'traccar' | 'cache' | 'sim' | 'none';
}

export interface TrackerStatusResponse {
  items: TrackerStatusEntry[];
  warning?: string;
  generatedAt: number;
}

export interface TrackerServerConfig {
  tcp?: { host: string; port: number };
  udp?: { host: string; port: number };
}

export interface TrackerCommandOption { key: string; label: string; description?: string; disabledReason?: string }
export interface TrackerCommandRecord { id: string; key: string; label: string; userId?: string; userName?: string; at: number; status: 'sent' | 'failed' | 'unknown'; message?: string }
export interface TrackerLogEntry { id: string; at: number; userId?: string; userName?: string; kind: 'audit' | 'assignment' | 'blocking' | 'command'; description: string }
