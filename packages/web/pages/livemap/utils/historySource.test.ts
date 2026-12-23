import { describe, expect, it } from 'vitest';
import type { LocationHistory } from '../../../types';
import { filterHistoryBySource, historySourceCounts, splitHistoryBySource } from './historySource';

const point = (id: string, tagId: string, timestamp: number) => ({ id, tagId, timestamp, lat: -8, lon: -35 }) as LocationHistory;
const items = [point('a', 'tag-1', 3), point('b', 'tracker:9', 2), point('c', 'tag-1', 1), point('d', 'tracker:9', 0)];

describe('histórico por fonte', () => {
  it('filtra por tag, por rastreador ou deixa tudo', () => {
    expect(filterHistoryBySource(items, 'all')).toBe(items);
    expect(filterHistoryBySource(items, 'tag').map(p => p.id)).toEqual(['a', 'c']);
    expect(filterHistoryBySource(items, 'tracker').map(p => p.id)).toEqual(['b', 'd']);
  });

  it('conta os pontos de cada fonte', () => {
    expect(historySourceCounts(items)).toEqual({ tag: 2, tracker: 2 });
    expect(historySourceCounts([])).toEqual({ tag: 0, tracker: 0 });
  });

  it('separa a trilha por fonte sem misturar e sem criar fonte vazia', () => {
    const groups = splitHistoryBySource(items);
    expect(groups.tag?.map(p => p.id)).toEqual(['a', 'c']);
    expect(groups.tracker?.map(p => p.id)).toEqual(['b', 'd']);
    expect(splitHistoryBySource([point('x', 'tag-1', 1)])).toEqual({ tag: [expect.objectContaining({ id: 'x' })] });
  });
});
