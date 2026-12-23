import { hasValidSourcePosition, type PositionDivergence, type PositionSource } from '@ktag/shared';
import type { PositionSourceRow } from '../../../components/PositionSourcesPanel';

export interface VehiclePositions {
  tag: PositionSourceRow | null;
  tracker: PositionSourceRow | null;
  current: PositionSource | null;
  divergence: PositionDivergence;
}

const STATES = new Set(['single', 'inactive', 'skewed', 'aligned', 'diverged']);
const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

function parseRow(value: unknown): PositionSourceRow | null {
  const row = value as { equipmentId?: unknown; position?: Record<string, unknown> | null } | null;
  if (!row || typeof row !== 'object') return null;
  const p = row.position;
  const position = p && hasValidSourcePosition({ lat: num(p.lat) as number, lon: num(p.lon) as number, timestamp: num(p.timestamp) as number })
    ? { lat: p.lat as number, lon: p.lon as number, timestamp: p.timestamp as number, address: typeof p.address === 'string' ? p.address : null }
    : null;
  return { equipmentId: typeof row.equipmentId === 'string' ? row.equipmentId : null, position };
}

/** Lê a resposta de `GET /api/vehicles/:id/positions`. `null` quando o formato não é o esperado (a ficha mostra erro, nunca dado inventado). */
export function parseVehiclePositions(body: unknown): VehiclePositions | null {
  const data = (body as { ok?: unknown; data?: Record<string, unknown> } | null)?.data;
  if (!data || typeof data !== 'object') return null;
  const divergence = data.divergence as Partial<PositionDivergence> | undefined;
  if (!divergence || typeof divergence.state !== 'string' || !STATES.has(divergence.state)) return null;
  const current = data.current === 'tag' || data.current === 'tracker' ? data.current : null;
  return {
    tag: parseRow(data.tag), tracker: parseRow(data.tracker), current,
    divergence: { state: divergence.state, distanceM: num(divergence.distanceM), skewMs: num(divergence.skewMs), toleranceM: num(divergence.toleranceM) },
  };
}
