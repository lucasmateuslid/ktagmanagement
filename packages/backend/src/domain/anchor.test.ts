import assert from 'node:assert/strict';
import test from 'node:test';
import { ANCHOR_CONFIRMATIONS, anchorBlockRefusal, clampAnchorRadius, distanceMeters, stepAnchor, type AnchorBlockFacts, type AnchorObservation, type AnchorProgress } from './anchor.js';

const anchor = { centerLat: -5.8, centerLon: -35.2, radiusM: 100, armedAt: 1_000 };
// ~0,001° de latitude ≈ 111 m
const at = (metersNorth: number, over: Partial<AnchorObservation> = {}): AnchorObservation => ({ positionId: String(Math.random()), lat: anchor.centerLat + metersNorth / 111_195, lon: anchor.centerLon, valid: true, fixMs: 2_000, ...over });

test('distância em metros bate com a conta conhecida', () => {
  assert.ok(Math.abs(distanceMeters(0, 0, 0.001, 0) - 111.19) < 0.5);
  assert.equal(Math.round(distanceMeters(anchor.centerLat, anchor.centerLon, anchor.centerLat, anchor.centerLon)), 0);
});

test('raio fica entre 50 m e 5 km, de 10 em 10', () => {
  assert.equal(clampAnchorRadius(10), 50);
  assert.equal(clampAnchorRadius(99999), 5000);
  assert.equal(clampAnchorRadius(304), 300);
  assert.equal(clampAnchorRadius(NaN), 300);
});

test('dentro do raio, ou na folga do GPS, não dispara e zera a contagem', () => {
  let progress: AnchorProgress = { outside: 1 };
  for (const meters of [0, 90, 120]) {
    const step = stepAnchor(anchor, progress, at(meters));
    assert.equal(step.trigger, false); assert.equal(step.progress.outside, 0); progress = step.progress;
  }
});

test('só dispara na segunda posição diferente fora do raio', () => {
  const first = stepAnchor(anchor, { outside: 0 }, at(300));
  assert.equal(first.trigger, false); assert.equal(first.progress.outside, 1);
  const second = stepAnchor(anchor, first.progress, at(400));
  assert.equal(second.trigger, true); assert.equal(second.progress.outside, ANCHOR_CONFIRMATIONS);
  assert.ok(second.distanceM! > 390);
});

test('a mesma posição lida duas vezes conta uma vez', () => {
  const obs = at(300);
  const first = stepAnchor(anchor, { outside: 0 }, obs);
  const again = stepAnchor(anchor, first.progress, obs);
  assert.equal(again.trigger, false); assert.equal(again.ignored, 'already_seen'); assert.equal(again.progress.outside, 1);
});

test('salto isolado do GPS seguido de volta ao raio não dispara', () => {
  const jump = stepAnchor(anchor, { outside: 0 }, at(900));
  const back = stepAnchor(anchor, jump.progress, at(10));
  assert.equal(back.trigger, false); assert.equal(back.progress.outside, 0);
});

test('posição inválida, sem dados, de antes de armar ou na ilha nula não conta', () => {
  assert.equal(stepAnchor(anchor, { outside: 0 }, null).ignored, 'no_position');
  assert.equal(stepAnchor(anchor, { outside: 1 }, at(500, { valid: false })).ignored, 'invalid');
  assert.equal(stepAnchor(anchor, { outside: 1 }, { ...at(0), lat: 0, lon: 0 }).ignored, 'invalid');
  const early = stepAnchor(anchor, { outside: 1 }, at(500, { fixMs: 900 }));
  assert.equal(early.ignored, 'before_armed'); assert.equal(early.progress.outside, 1); assert.equal(early.trigger, false);
});

const facts: AnchorBlockFacts = { action: 'notify_block', tenantBlockingEnabled: true, trackerLinked: true, blockingDisabled: false, profileApproved: true, createdByClient: true, clientAllowed: true };
test('bloqueio no disparo reconfere a autorização de agora', () => {
  assert.equal(anchorBlockRefusal(facts), null);
  assert.match(anchorBlockRefusal({ ...facts, action: 'notify' })!, /só avisa/);
  for (const change of [{ tenantBlockingEnabled: false }, { trackerLinked: false }, { blockingDisabled: true }, { profileApproved: false }, { clientAllowed: false }] as Partial<AnchorBlockFacts>[]) {
    assert.ok(anchorBlockRefusal({ ...facts, ...change }));
  }
  assert.equal(anchorBlockRefusal({ ...facts, createdByClient: false, clientAllowed: false }), null);
});
