import assert from 'node:assert/strict';
import test from 'node:test';
import type { TraccarPosition } from '@ktag/shared';
import { anchorId, observationOf, presentAnchor, processAnchors, withoutUndefined, type AnchorDoc, type MonitorDeps } from './vehicleAnchor.js';

const anchor = (over: Partial<AnchorDoc> = {}): AnchorDoc => ({
  tenantId: 'teste', vehicleId: 'v1', status: 'armed', action: 'notify_block', radiusM: 100, centerLat: -5.8, centerLon: -35.2, centerFixAt: 1_000, armedAt: 1_000,
  createdBy: 'u1', role: 'client', clientId: 'c1', target: { kind: 'tracker', trackerId: 't1', deviceId: 7 }, ...over,
});
const position = (id: number, metersNorth: number, over: Partial<TraccarPosition> = {}) => ({
  id, deviceId: 7, latitude: -5.8 + metersNorth / 111_195, longitude: -35.2, valid: true, speed: 10, fixTime: new Date(5_000 + id).toISOString(), ...over,
}) as TraccarPosition;

function harness(positions: Array<TraccarPosition | null>) {
  const fired: Array<{ anchor: AnchorDoc; distanceM: number }> = [];
  let call = 0;
  const deps: MonitorDeps = {
    getPosition: async () => positions[Math.min(call++, positions.length - 1)],
    fire: async (a, _obs, distanceM) => { fired.push({ anchor: a, distanceM }); },
  };
  return { deps, fired };
}

test('veículo sai do raio andando: dispara na segunda posição fora e tira a âncora da vigília', async () => {
  const anchors = new Map([[anchorId('teste', 'v1'), anchor({ armedAt: 2_000 })]]);
  const { deps, fired } = harness([position(3_100, 20), position(3_200, 400), position(3_300, 900)]);
  assert.equal(await processAnchors(anchors, deps), 0);
  assert.equal(await processAnchors(anchors, deps), 0);
  assert.equal(fired.length, 0);
  assert.equal(await processAnchors(anchors, deps), 1);
  assert.equal(fired.length, 1);
  assert.ok(fired[0].distanceM > 890 && fired[0].distanceM < 910);
  assert.equal(anchors.size, 0, 'depois de disparar não é vigiada de novo');
});

test('a mesma posição lida em rodadas seguidas não dispara', async () => {
  const anchors = new Map([[anchorId('teste', 'v1'), anchor({ armedAt: 2_000 })]]);
  const { deps, fired } = harness([position(3_500, 600)]);
  for (let i = 0; i < 4; i++) await processAnchors(anchors, deps);
  assert.equal(fired.length, 0);
});

test('aparelho sem posição ou com falha na consulta não derruba a rodada nem dispara', async () => {
  const anchors = new Map([[anchorId('teste', 'v1'), anchor()], [anchorId('teste', 'v2'), anchor({ vehicleId: 'v2', target: { kind: 'tracker', trackerId: 't2', deviceId: 8 } })]]);
  const fired: string[] = [];
  const deps: MonitorDeps = {
    getPosition: async deviceId => { if (deviceId === 8) throw new Error('Traccar fora do ar'); return null; },
    fire: async a => { fired.push(a.vehicleId); },
  };
  assert.equal(await processAnchors(anchors, deps), 0);
  assert.deepEqual(fired, []);
  assert.equal(anchors.size, 2);
});

test('posição de antes de armar não dispara, mesmo longe', async () => {
  const anchors = new Map([[anchorId('teste', 'v1'), anchor({ armedAt: 10_000 })]]);
  const { deps, fired } = harness([position(1, 900), position(2, 950), position(3, 980)]);
  for (let i = 0; i < 3; i++) await processAnchors(anchors, deps);
  assert.equal(fired.length, 0);
});

test('âncora refeita (novo armedAt) zera a contagem de posições fora do raio', async () => {
  const anchors = new Map([[anchorId('teste', 'v1'), anchor({ armedAt: 2_000 })]]);
  const { deps, fired } = harness([position(3_100, 500), position(3_200, 20), position(3_300, 500)]);
  await processAnchors(anchors, deps);
  anchors.set(anchorId('teste', 'v1'), anchor({ armedAt: 2_500 }));
  await processAnchors(anchors, deps);
  await processAnchors(anchors, deps);
  assert.equal(fired.length, 0);
});

test('o que vai para a tela não carrega quem criou, o papel nem o aparelho', () => {
  const view = presentAnchor(anchor()) as Record<string, unknown>;
  for (const key of ['tenantId', 'createdBy', 'role', 'clientId', 'target']) assert.equal(key in view, false);
  assert.equal(view.radiusM, 100);
});

test('observação ignora posição marcada como inválida pelo Traccar', () => {
  assert.equal(observationOf(position(1, 0, { valid: false }))!.valid, false);
  assert.equal(observationOf(null), null);
});

test('withoutUndefined tira só os campos indefinidos (o Firestore recusa undefined)', () => {
  assert.deepEqual(withoutUndefined({ outcome: 'sent', note: undefined, sent: 0, reason: undefined }), { outcome: 'sent', sent: 0 });
});

// ── contingência: rastreador mudo → a âncora vigia a tag ─────────────────────────────────────────
const NOW = 100_000_000;
const MIN = 60_000;
const atFix = (deviceId: number, id: number, metersNorth: number, minutesAgo: number) =>
  position(id, metersNorth, { deviceId, fixTime: new Date(NOW - minutesAgo * MIN).toISOString() });

function failoverHarness(byDevice: Record<number, Array<TraccarPosition | null>>, over: Partial<MonitorDeps> = {}) {
  const fired: Array<{ source?: string; distanceM: number }> = [];
  const asked: number[] = [];
  const calls: Record<number, number> = {};
  const deps: MonitorDeps = {
    getPosition: async deviceId => { asked.push(deviceId); const list = byDevice[deviceId] || [null]; const i = calls[deviceId] = (calls[deviceId] ?? -1) + 1; return list[Math.min(i, list.length - 1)]; },
    fire: async (_a, _o, distanceM, source) => { fired.push({ source, distanceM }); },
    tagDeviceOf: async () => 9, now: () => NOW, failoverMs: 15 * MIN, ...over,
  };
  return { deps, fired, asked };
}

test('contingência: rastreador mudo há mais de 15 min e a tag saiu do raio → dispara pela tag, com 2 confirmações', async () => {
  const anchors = new Map([[anchorId('teste', 'v1'), anchor()]]);
  const { deps, fired } = failoverHarness({ 7: [atFix(7, 1, 0, 30)], 9: [atFix(9, 11, 500, 1), atFix(9, 12, 600, 0.5)] });
  assert.equal(await processAnchors(anchors, deps), 0);
  assert.equal(await processAnchors(anchors, deps), 1);
  assert.equal(fired.length, 1);
  assert.equal(fired[0].source, 'tag');
});

test('contingência: rastreador ativo → a tag nem é consultada e não dispara, mesmo longe', async () => {
  const anchors = new Map([[anchorId('teste', 'v1'), anchor()]]);
  const { deps, fired, asked } = failoverHarness({ 7: [atFix(7, 1, 10, 2)], 9: [atFix(9, 11, 900, 1)] });
  for (let i = 0; i < 3; i++) await processAnchors(anchors, deps);
  assert.equal(fired.length, 0);
  assert.equal(asked.includes(9), false);
});

test('contingência: tag mais velha que o rastreador, tag sem aparelho ou contingência desligada → continua no rastreador', async () => {
  for (const [label, byDevice, over] of [
    ['tag mais velha', { 7: [atFix(7, 1, 10, 30)], 9: [atFix(9, 11, 900, 45)] }, {}],
    ['tag sem aparelho', { 7: [atFix(7, 1, 10, 30)], 9: [atFix(9, 11, 900, 1)] }, { tagDeviceOf: async () => null }],
    ['desligada', { 7: [atFix(7, 1, 10, 30)], 9: [atFix(9, 11, 900, 1)] }, { failoverMs: 0 }],
  ] as Array<[string, Record<number, TraccarPosition[]>, Partial<MonitorDeps>]>) {
    const anchors = new Map([[anchorId('teste', 'v1'), anchor()]]);
    const { deps, fired } = failoverHarness(byDevice, over);
    for (let i = 0; i < 3; i++) await processAnchors(anchors, deps);
    assert.equal(fired.length, 0, label);
  }
});

test('contingência: trocar de equipamento zera a contagem (uma fora na tag + uma fora no rastreador não dispara)', async () => {
  const anchors = new Map([[anchorId('teste', 'v1'), anchor()]]);
  const { deps, fired } = failoverHarness({ 7: [atFix(7, 1, 0, 30), atFix(7, 2, 700, 0.2)], 9: [atFix(9, 11, 500, 1)] });
  await processAnchors(anchors, deps); // tag fora (1ª)
  await processAnchors(anchors, deps); // rastreador voltou e também fora: conta como 1ª do rastreador
  assert.equal(fired.length, 0);
});

test('contingência: rastreador sem nenhuma posição também passa a vigiar a tag', async () => {
  const anchors = new Map([[anchorId('teste', 'v1'), anchor()]]);
  const { deps, fired } = failoverHarness({ 7: [null], 9: [atFix(9, 11, 500, 1), atFix(9, 12, 600, 0.5)] });
  await processAnchors(anchors, deps); await processAnchors(anchors, deps);
  assert.equal(fired[0]?.source, 'tag');
});
