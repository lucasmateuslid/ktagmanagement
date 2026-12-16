import { describe, expect, it } from 'vitest';
import { EVENT_MIN_HEIGHT, laneBox, layoutDayEvents, PIXELS_PER_MINUTE } from './layout';

const item = (id: string, startMinute: number, durationMinutes: number) => ({ id, startMinute, durationMinutes });
const find = (list: ReturnType<typeof layoutDayEvents<ReturnType<typeof item>>>, id: string) => list.find(entry => entry.item.id === id)!;

describe('layoutDayEvents', () => {
  it('posiciona pelo início e pela duração com a escala de pixels', () => {
    const [a] = layoutDayEvents([item('a', 9 * 60, 60)], 8 * 60, PIXELS_PER_MINUTE[20]);
    expect(a).toMatchObject({ top: 120, height: 120, lane: 0, laneCount: 1 });
  });

  it('serviços em sequência não dividem faixa', () => {
    const list = layoutDayEvents([item('a', 480, 60), item('b', 600, 60)], 480, 2);
    expect(list.map(entry => [entry.lane, entry.laneCount])).toEqual([[0, 1], [0, 1]]);
  });

  it('serviços sobrepostos ficam lado a lado em faixas distintas', () => {
    const list = layoutDayEvents([item('a', 480, 60), item('b', 510, 60)], 480, 2);
    expect(find(list, 'a')).toMatchObject({ lane: 0, laneCount: 2 });
    expect(find(list, 'b')).toMatchObject({ lane: 1, laneCount: 2 });
  });

  it('reaproveita a primeira faixa livre e isola clusters independentes', () => {
    const list = layoutDayEvents([item('a', 480, 120), item('b', 490, 30), item('c', 540, 30), item('d', 720, 60)], 480, 2);
    expect(find(list, 'c')).toMatchObject({ lane: 1, laneCount: 2 });
    expect(find(list, 'd')).toMatchObject({ lane: 0, laneCount: 1 });
  });

  it('serviço curto ganha a altura mínima (e a vaga da faixa considera essa altura)', () => {
    const list = layoutDayEvents([item('a', 480, 5), item('b', 490, 5)], 480, 1);
    expect(find(list, 'a').height).toBe(EVENT_MIN_HEIGHT);
    expect(find(list, 'b')).toMatchObject({ lane: 1, laneCount: 2 });
  });

  it('laneBox divide a largura em partes iguais com respiro', () => {
    expect(laneBox(1, 2)).toEqual({ left: 'calc(50% + 8px)', width: 'calc(50% - 12px)' });
  });
});
