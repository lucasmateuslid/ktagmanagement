/**
 * Dados extras de uma posição do Traccar que o aplicativo do cliente mostra na ficha do veículo.
 * Só devolve o que o equipamento realmente informou: campo ausente fica de fora (nada de "0" inventado).
 */
export interface PositionTelemetry {
  /** Última vez que o equipamento falou com o servidor (pode ser mais recente que a posição). */
  communicatedAt?: number;
  ignition?: boolean;
  /** Hodômetro total em km (`totalDistance` do Traccar, em metros). */
  odometerKm?: number;
  /** Tensão da bateria do veículo em volts (`power`). */
  voltageV?: number;
}

interface RawPosition { serverTime?: string; attributes?: Record<string, unknown> | null }

const finite = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

export function positionTelemetry(raw: RawPosition): PositionTelemetry {
  const result: PositionTelemetry = {};
  const server = Date.parse(raw.serverTime || '');
  if (Number.isFinite(server) && server > 0) result.communicatedAt = server;
  const attributes = raw.attributes || {};
  if (typeof attributes.ignition === 'boolean') result.ignition = attributes.ignition;
  const distance = finite(attributes.totalDistance);
  if (distance !== undefined && distance >= 0) result.odometerKm = Math.round(distance / 100) / 10;
  const power = finite(attributes.power);
  if (power !== undefined && power > 0 && power < 100) result.voltageV = Math.round(power * 10) / 10;
  return result;
}
