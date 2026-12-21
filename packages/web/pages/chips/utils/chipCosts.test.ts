import { describe, expect, it } from 'vitest';
import type { SimCard } from '../../../types';
import type { ChipRow } from './chipList';
import { buildChipCosts, buildChipTimeline, chipUsageOf, money } from './chipCosts';

const NOW = new Date(2026, 11, 20, 12).getTime();
const DAY = 86_400_000;
let seq = 0;
const chip = (overrides: Partial<SimCard> = {}, linked = false): ChipRow => {
  seq += 1;
  const sim = { id: `s${seq}`, iccid: `8955000000000000${String(seq).padStart(3, '0')}`, provider: 'algar', monthlyCost: 10, status: 'installed', stockEnteredAt: 0, createdAt: 0, updatedAt: 0, ...overrides } as SimCard;
  return { sim, code: `#${seq}`, tracker: linked ? { id: `t${seq}`, imei: `35${seq}` } : undefined };
};

describe('uso da linha', () => {
  it('comunicou em 30 dias = com uso; antes disso = parada', () => {
    expect(chipUsageOf(chip({ lastCommunicationAt: NOW - 29 * DAY }), NOW)?.usage).toBe('used');
    expect(chipUsageOf(chip({ lastCommunicationAt: NOW - 30 * DAY }), NOW)?.usage).toBe('used');
    expect(chipUsageOf(chip({ lastCommunicationAt: NOW - 31 * DAY }), NOW)).toMatchObject({ usage: 'idle', reason: 'stale', daysSilent: 31 });
  });
  it('estoque e devolvido sem comunicação são desperdício; instalado sem leitura é "sem dado"', () => {
    expect(chipUsageOf(chip({ status: 'in_stock' }), NOW)).toMatchObject({ usage: 'idle', reason: 'stock' });
    expect(chipUsageOf(chip({ status: 'reserved' }), NOW)).toMatchObject({ usage: 'idle', reason: 'stock' });
    expect(chipUsageOf(chip({ status: 'returned' }), NOW)).toMatchObject({ usage: 'idle', reason: 'returned' });
    expect(chipUsageOf(chip({ status: 'installed' }), NOW)?.usage).toBe('unknown');
  });
  it('baixado ou cancelado não é cobrado', () => {
    expect(chipUsageOf(chip({ status: 'retired' }), NOW)).toBeNull();
    expect(chipUsageOf(chip({ cancelledAt: NOW - DAY }), NOW)).toBeNull();
  });
});

describe('relatório de custos', () => {
  const rows = [
    chip({ provider: 'algar', monthlyCost: 12, lastCommunicationAt: NOW - DAY }, true),
    chip({ provider: 'algar', monthlyCost: 12, lastCommunicationAt: NOW - 2 * DAY }, true),
    chip({ provider: 'algar', monthlyCost: 12, lastCommunicationAt: NOW - 3 * DAY }, true),
    chip({ provider: 'algar', monthlyCost: 20, lastCommunicationAt: NOW - DAY }, true), // acima da mediana (12)
    chip({ provider: 'algar', monthlyCost: 12, status: 'in_stock' }), // parada
    chip({ provider: 'arqia', monthlyCost: 30, lastCommunicationAt: NOW - 90 * DAY }, true), // parada
    chip({ provider: 'arqia', monthlyCost: 9.9, status: 'installed' }, true), // sem dado
    chip({ provider: 'arqia', monthlyCost: 40, status: 'retired' }), // fora da conta
  ];
  const report = buildChipCosts(rows, NOW);

  it('soma só o que é cobrado, separando com uso, parado e sem dado', () => {
    expect(report.billedLines).toBe(7);
    expect(report.totalCents).toBe(1200 * 3 + 2000 + 1200 + 3000 + 990);
    expect(report.usedLines).toBe(4); expect(report.usedCents).toBe(5600);
    expect(report.idleLines).toBe(2); expect(report.idleCents).toBe(4200);
    expect(report.unknownLines).toBe(1); expect(report.unknownCents).toBe(990);
  });

  it('agrupa por operadora, da mais cara para a mais barata, com média por linha', () => {
    expect(report.byProvider.map(item => item.provider)).toEqual(['algar', 'arqia']);
    const algar = report.byProvider[0];
    expect(algar).toMatchObject({ lines: 5, totalCents: 6800, usedLines: 4, idleLines: 1, idleCents: 1200 });
    expect(algar.averageCents).toBe(1360);
    expect(report.byProvider[1]).toMatchObject({ lines: 2, totalCents: 3990, idleLines: 1, unknownLines: 1 });
  });

  it('lista as paradas pelo custo e só marca "acima do preço" quem não está parado', () => {
    expect(report.idle.map(item => item.costCents)).toEqual([3000, 1200]);
    expect(report.overpriced).toHaveLength(1);
    expect(report.overpriced[0]).toMatchObject({ costCents: 2000, medianCents: 1200, savingCents: 800 });
  });

  it('economia possível = linhas paradas + diferença das caras, sem contar duas vezes', () => {
    expect(report.savingCents).toBe(4200 + 800);
  });

  it('operadora com menos de 3 linhas pagas não gera comparação de preço', () => {
    const small = buildChipCosts([chip({ provider: 'arqia', monthlyCost: 10, lastCommunicationAt: NOW }, true), chip({ provider: 'arqia', monthlyCost: 40, lastCommunicationAt: NOW }, true)], NOW);
    expect(small.overpriced).toEqual([]);
  });

  it('avisa quando há linha sem valor cadastrado e formata em reais', () => {
    expect(buildChipCosts([chip({ monthlyCost: 0, lastCommunicationAt: NOW }, true)], NOW).missingCostLines).toBe(1);
    expect(money(123456).replace(/\s/g, ' ')).toBe('R$ 1.234,56');
  });

  it('sem chips devolve zeros', () => {
    expect(buildChipCosts([], NOW)).toMatchObject({ billedLines: 0, totalCents: 0, savingCents: 0, byProvider: [], idle: [], overpriced: [] });
  });
});

describe('linha do tempo de custos', () => {
  const dec = (day: number) => new Date(2026, 11, day, 12).getTime();
  const at = (year: number, month: number, day = 10) => new Date(year, month, day, 12).getTime();
  const rows = [
    chip({ monthlyCost: 10, stockEnteredAt: at(2026, 5), lastCommunicationAt: dec(19) }, true), // desde jun/26, em uso
    chip({ monthlyCost: 20, stockEnteredAt: at(2026, 9), lastCommunicationAt: dec(19) }, true), // desde out/26, em uso
    chip({ monthlyCost: 30, stockEnteredAt: at(2026, 7), status: 'in_stock' }), // desde ago/26, parado
    chip({ monthlyCost: 40, stockEnteredAt: at(2026, 6), cancelledAt: at(2026, 9, 5), status: 'retired' }), // jul a out/26, cancelado
  ];
  const timeline = buildChipTimeline(rows, dec(20));
  const byKey = Object.fromEntries(timeline.points.map(point => [point.key, point]));

  it('tem 6 meses passados, o mês atual e 12 à frente, na ordem', () => {
    expect(timeline.points).toHaveLength(19);
    expect(timeline.points[0].key).toBe('2026-06');
    expect(timeline.points[6]).toMatchObject({ key: '2026-12', kind: 'current', label: 'dez/26' });
    expect(timeline.points[18].key).toBe('2027-12');
    expect(timeline.points.filter(point => point.kind === 'past')).toHaveLength(6);
  });

  it('meses passados contam só quem já era cobrado e ainda não tinha sido cancelado', () => {
    expect(byKey['2026-06'].baselineCents).toBe(1000);
    expect(byKey['2026-07'].baselineCents).toBe(1000 + 4000);
    expect(byKey['2026-08'].baselineCents).toBe(1000 + 3000 + 4000);
    expect(byKey['2026-10'].baselineCents).toBe(1000 + 2000 + 3000 + 4000); // cancelado em 5/out ainda cobra outubro
    expect(byKey['2026-11'].baselineCents).toBe(1000 + 2000 + 3000); // novembro já sem o cancelado
  });

  it('mês atual e seguintes mantêm o que é cobrado hoje; só o futuro tem corte e economia', () => {
    expect(byKey['2026-12']).toMatchObject({ baselineCents: 6000, withCutsCents: 6000, savedCents: 0 });
    expect(byKey['2027-01']).toMatchObject({ baselineCents: 6000, withCutsCents: 3000, savedCents: 3000 }); // corta a linha parada de R$ 30
    expect(byKey['2026-09'].savedCents).toBe(0);
  });

  it('acumulados e total dos próximos 12 meses', () => {
    expect(byKey['2026-12'].cumulativeBaselineCents).toBe(6000);
    expect(byKey['2027-01'].cumulativeBaselineCents).toBe(12000);
    expect(byKey['2027-01'].cumulativeSavedCents).toBe(3000);
    expect(byKey['2027-12'].cumulativeSavedCents).toBe(36000);
    expect(timeline.next12).toEqual({ baselineCents: 72000, withCutsCents: 36000, savedCents: 36000 });
    expect(timeline.pastIsEstimate).toBe(true);
  });

  it('virada de ano e sem chips', () => {
    expect(buildChipTimeline([], dec(20)).points.every(point => point.baselineCents === 0)).toBe(true);
    expect(buildChipTimeline([], new Date(2026, 0, 15).getTime()).points[0].key).toBe('2025-07');
  });
});
