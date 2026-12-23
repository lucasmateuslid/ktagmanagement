import type { ReadState } from '../../../lib/readHealth';

/**
 * Regra pura de confiança da visão geral: para cada número e para o painel de atenção, decide se os
 * dados por trás dele estão carregando, confiáveis ou falharam. A tela nunca mostra 0 quando a leitura
 * falhou, e nunca diz "em dia" quando não conseguiu verificar tudo.
 */

/** `off`: módulo desligado para este papel (sem permissão). `denied`: o servidor negou a coleção. Os dois seguem o comportamento de hoje. */
export type SourceStatus = 'loading' | 'ok' | 'stale' | 'failed' | 'denied' | 'off';
export type Readiness = 'loading' | 'ready' | 'failed';

export type OverviewSource =
  | 'tags' | 'vehicles' | 'companies' | 'categories' | 'technicians' | 'clients'
  | 'schedules' | 'guardian' | 'thefts';
export type SourceStatuses = Record<OverviewSource, SourceStatus>;

/** Fontes de cada bloco da tela. */
export const BLOCK_SOURCES = {
  vehicles: ['vehicles'],
  clients: ['clients'],
  servicesOpen: ['schedules'],
  servicesCompleted: ['schedules'],
  monthIndicators: ['schedules'],
  today: ['schedules'],
  tagSignal: ['vehicles', 'tags', 'guardian'],
  thefts: ['thefts'],
  noTag: ['vehicles'],
  tagsTotal: ['tags'],
  activeTags: ['tags'],
  activations: ['tags'],
  vehiclesTotal: ['vehicles'],
  categories: ['vehicles', 'categories'],
  stock: ['tags', 'vehicles', 'schedules'],
  ownership: ['vehicles'],
  growth: ['vehicles'],
  regionals: ['vehicles', 'companies'],
  noCommunication: ['vehicles'],
  requesters: ['schedules'],
  installers: ['schedules', 'technicians'],
  serviceTypes: ['schedules'],
  demand: ['schedules'],
} as const satisfies Record<string, readonly OverviewSource[]>;

export type OverviewBlock = keyof typeof BLOCK_SOURCES;

/** Estado de uma coleção lida por `storage.get*`. Enquanto a carga roda, o registro global pode guardar falha de outra tela: ignorar. */
export function collectionStatus(read: ReadState | undefined, loading: boolean): SourceStatus {
  if (loading) return 'loading';
  return read ?? 'ok';
}

/** Estado de uma fonte que não passa pelo registro de saúde (assinatura da agenda, API do Guardião, roubos e furtos). `denied`: o servidor negou, como em `collectionStatus`. */
export function subscriptionStatus(input: { loaded: boolean; error: boolean; denied?: boolean }): SourceStatus {
  if (input.denied) return 'denied';
  if (input.error) return 'failed';
  return input.loaded ? 'ok' : 'loading';
}

function combine(list: readonly SourceStatus[]): Readiness {
  if (list.includes('failed')) return 'failed';
  if (list.includes('loading')) return 'loading';
  return 'ready';
}

export function blockReadiness(block: OverviewBlock, statuses: SourceStatuses): Readiness {
  return combine(BLOCK_SOURCES[block].map(source => statuses[source]));
}

export const KPI_UNAVAILABLE = '—';
export const KPI_UNAVAILABLE_HINT = 'Não foi possível carregar';

/** Texto do valor: `null` enquanto carrega (a tela desenha Skeleton), "—" se falhou, número formatado se confiável. */
export function kpiValueText(readiness: Readiness, value: number): string | null {
  if (readiness === 'loading') return null;
  if (readiness === 'failed') return KPI_UNAVAILABLE;
  return value.toLocaleString('pt-BR');
}

export function kpiHint<T>(readiness: Readiness, hint: T): T | string {
  return readiness === 'failed' ? KPI_UNAVAILABLE_HINT : hint;
}

export interface AttentionReadiness {
  state: Readiness;
  /** Cada grupo de itens só entra se a fonte dele foi lida com sucesso. */
  useGuardian: boolean;
  useIncidents: boolean;
  useSchedules: boolean;
  useVehicles: boolean;
}

const usable = (status: SourceStatus) => status === 'ok' || status === 'stale' || status === 'denied' || status === 'off';

/**
 * O painel mostra os itens que deu para calcular. O Guardião depende das fichas (sem elas, todo offline
 * parece "sem tratativa"), dos veículos e das tags. O estado do painel só é `ready` com todas as fontes lidas.
 */
export function attentionReadiness(statuses: SourceStatuses): AttentionReadiness {
  const relevant: OverviewSource[] = ['vehicles', 'schedules', 'guardian', 'thefts'];
  if (statuses.guardian !== 'off') relevant.push('tags');
  const state = combine(relevant.map(source => statuses[source]));
  return {
    state,
    useGuardian: [statuses.guardian, statuses.vehicles, statuses.tags].every(usable),
    useIncidents: usable(statuses.thefts),
    useSchedules: usable(statuses.schedules),
    useVehicles: usable(statuses.vehicles),
  };
}
