import { positionSourceOf, type PositionSource } from '@ktag/shared';
import type { LocationHistory } from '../../../types';

export type HistorySourceFilter = 'all' | PositionSource;

/** Cor da trilha por fonte, no mapa e na legenda do histórico. */
export const HISTORY_SOURCE_COLOR: Record<PositionSource, string> = { tag: '#d97706', tracker: '#0284c7' };

/** O histórico do veículo junta tag e rastreador; o `tagId` do ponto diz de qual veio. */
export const filterHistoryBySource = (items: LocationHistory[], filter: HistorySourceFilter): LocationHistory[] =>
  filter === 'all' ? items : items.filter(item => positionSourceOf(item.tagId) === filter);

export const historySourceCounts = (items: LocationHistory[]): Record<PositionSource, number> => {
  const counts = { tag: 0, tracker: 0 };
  items.forEach(item => { counts[positionSourceOf(item.tagId)] += 1; });
  return counts;
};

/** Pontos por fonte, na ordem recebida, só com as fontes que têm pontos (a trilha de uma fonte nunca liga pontos da outra). */
export const splitHistoryBySource = (items: LocationHistory[]): Partial<Record<PositionSource, LocationHistory[]>> => {
  const groups: Partial<Record<PositionSource, LocationHistory[]>> = {};
  items.forEach(item => { const source = positionSourceOf(item.tagId); (groups[source] ||= []).push(item); });
  return groups;
};
