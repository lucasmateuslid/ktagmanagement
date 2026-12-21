/**
 * Disposição de serviços sobrepostos na coluna de um técnico (visão dia).
 * Porte da `layoutEventsForTechnician` do Lock: serviços que se tocam formam um "cluster" e dividem
 * as faixas (lanes) lado a lado; clusters independentes ocupam a largura toda.
 */

export interface LayoutSource {
  /** Minuto do dia em que o serviço começa. */
  startMinute: number;
  durationMinutes: number;
}

export interface LayoutItem<T extends LayoutSource> {
  item: T;
  top: number;
  height: number;
  lane: number;
  laneCount: number;
}

export const EVENT_MIN_HEIGHT = 42;
const LANE_GAP = 3;

export function layoutDayEvents<T extends LayoutSource>(
  items: T[],
  timelineStartMinute: number,
  pixelsPerMinute: number,
  minHeight = EVENT_MIN_HEIGHT,
): LayoutItem<T>[] {
  const placed: LayoutItem<T>[] = items
    .map(item => ({
      item,
      top: (item.startMinute - timelineStartMinute) * pixelsPerMinute,
      height: Math.max(minHeight, item.durationMinutes * pixelsPerMinute),
      lane: 0,
      laneCount: 1,
    }))
    .sort((a, b) => a.top - b.top || b.height - a.height);

  let cluster: LayoutItem<T>[] = [];
  let clusterEnd = -Infinity;
  const finish = () => {
    if (!cluster.length) return;
    const laneEnds: number[] = [];
    cluster.forEach(entry => {
      const free = laneEnds.findIndex(end => end <= entry.top);
      entry.lane = free === -1 ? laneEnds.length : free;
      laneEnds[entry.lane] = entry.top + entry.height + LANE_GAP;
    });
    const laneCount = Math.max(1, laneEnds.length);
    cluster.forEach(entry => { entry.laneCount = laneCount; });
  };
  placed.forEach(entry => {
    if (cluster.length && entry.top >= clusterEnd) { finish(); cluster = []; clusterEnd = -Infinity; }
    cluster.push(entry);
    clusterEnd = Math.max(clusterEnd, entry.top + entry.height + LANE_GAP);
  });
  finish();
  return placed;
}

/** Posição horizontal CSS de uma faixa (8 px de respiro à esquerda, 12 px de folga total). */
export function laneBox(lane: number, laneCount: number): { left: string; width: string } {
  const width = 100 / laneCount;
  return { left: `calc(${lane * width}% + 8px)`, width: `calc(${width}% - 12px)` };
}

/** Escala da linha do tempo: px por minuto para cada "precisão" escolhida. */
export const ZOOM_OPTIONS = [10, 20, 30, 60] as const;
export type ZoomMinutes = (typeof ZOOM_OPTIONS)[number];
export const PIXELS_PER_MINUTE: Record<ZoomMinutes, number> = { 10: 3, 20: 2, 30: 1.5, 60: 1 };
