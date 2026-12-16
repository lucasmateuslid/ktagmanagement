import * as React from 'react';
import type { OperationalConfig } from '@ktag/shared';
import { SchedulingApiError, schedulingApi } from '../../services/schedulingApi';
import { isISODate } from '../../utils/scheduleDates';
import { fixedPointWindowOptions, salesWindowOptions, type WindowOption } from '../../utils/scheduleRequestForm';

export interface NextAvailability { date: string; windowCode: string; windowName?: string; startTime?: string }
export interface DayChip { date: string; available: boolean }

export type WindowAvailabilityState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; options: WindowOption[]; region?: { id: string; name: string }; next?: NextAvailability | null; days: DayChip[]; dateInRange: boolean }
  | { status: 'error'; message: string };

interface Params {
  /** Desligado na edição: o horário continua livre. */
  enabled: boolean;
  place: 'volante' | 'ponto_fixo' | null;
  date: string;
  lat: number;
  lng: number;
  technicianId: string;
  config: OperationalConfig;
}

const friendly = (error: unknown): string => {
  if (error instanceof SchedulingApiError) {
    if (error.status === 404) return 'A consulta de vagas ainda não está disponível neste servidor.';
    if (error.status === 0) return 'Sem conexão com o servidor de agenda.';
    if (error.status === 401 || error.status === 403) return 'Você não tem permissão para consultar as vagas.';
    return error.message || 'Não foi possível consultar as vagas.';
  }
  return error instanceof Error && error.message ? error.message : 'Não foi possível consultar as vagas.';
};

/** Vagas por janela para a data escolhida: domicílio (consulta de vendas por endereço) ou ponto fixo (agenda do técnico). */
export function useWindowAvailability({ enabled, place, date, lat, lng, technicianId, config }: Params): { state: WindowAvailabilityState; reload: () => void } {
  const [result, setResult] = React.useState<{ key: string; state: WindowAvailabilityState } | null>(null);
  const [nonce, setNonce] = React.useState(0);
  const hasPoint = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
  const lookahead = Math.min(30, Math.max(1, config.nextAvailabilityDays || 14));
  const active = enabled && Boolean(place) && isISODate(date) && !(place === 'ponto_fixo' && !technicianId);
  // Cada consulta tem uma chave; resultado de outra chave (dado antigo) é tratado como "carregando".
  const key = `${nonce}|${place}|${date}|${technicianId}|${hasPoint ? `${lat},${lng}` : ''}|${lookahead}|${config.defaultServiceDurationMinutes}`;

  React.useEffect(() => {
    if (!active) return;
    let cancelled = false;

    const run = async (): Promise<WindowAvailabilityState> => {
      if (place === 'volante') {
        const response = await schedulingApi.salesAvailability({
          date, days: lookahead, durationMinutes: config.defaultServiceDurationMinutes,
          ...(hasPoint ? { lat, lng } : {}),
        });
        const days = response.days || [];
        const day = days.find(item => item.date === date);
        return {
          status: 'ready',
          options: salesWindowOptions(day?.windows),
          region: response.region ? { id: response.region.id, name: response.region.name } : undefined,
          next: (response.nextAvailable as NextAvailability | null | undefined) ?? null,
          days: days.map(item => ({ date: item.date, available: item.windows.some(window => window.available > 0) })),
          dateInRange: Boolean(day),
        };
      }
      const response = await schedulingApi.availability(date, 'fixed', { durationMinutes: config.defaultServiceDurationMinutes });
      const resource = response.availability.technicians.find(item => item.technicianId === technicianId);
      return { status: 'ready', options: fixedPointWindowOptions(resource, config.windows), next: null, days: [], dateInRange: true };
    };

    run()
      .then(state => { if (!cancelled) setResult({ key, state }); })
      .catch(error => { if (!cancelled) setResult({ key, state: { status: 'error', message: friendly(error) } }); });
    return () => { cancelled = true; };
  }, [active, key, place, date, technicianId, hasPoint, lat, lng, lookahead, config.defaultServiceDurationMinutes, config.windows]);

  const state: WindowAvailabilityState = !active ? { status: 'idle' } : result && result.key === key ? result.state : { status: 'loading' };
  return { state, reload: () => setNonce(value => value + 1) };
}
