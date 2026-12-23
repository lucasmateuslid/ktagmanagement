import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIVERGENCE_ACTIVE_WINDOW_MS, DIVERGENCE_DISTANCE_M, distanceMeters, failoverMsFromMinutes, formatDistance, isTagFailover, isTrackerPositionId, primaryPosition, primarySource,
  PRIMARY_FAILOVER_DEFAULT_MS, positionDivergence, positionSourceOf, trackerPositionId,
} from './positionSources';

const now = Date.UTC(2026, 11, 23, 12, 0, 0);
const at = (secondsAgo: number, extra: Record<string, unknown> = {}) => ({ lat: -8.05, lon: -34.9, timestamp: now - secondsAgo * 1000, ...extra });
/** ~1 m de latitude = 1 / 111 195 grau. */
const northOf = (point: { lat: number; lon: number }, meters: number) => ({ ...point, lat: point.lat + meters / 111_195 });

test('ids: o prefixo tracker: identifica a fonte', () => {
  assert.equal(trackerPositionId('abc'), 'tracker:abc');
  assert.equal(isTrackerPositionId('tracker:abc'), true);
  assert.equal(isTrackerPositionId('tag-1'), false);
  assert.equal(positionSourceOf('tracker:abc'), 'tracker');
  assert.equal(positionSourceOf('tag-1'), 'tag');
  assert.equal(positionSourceOf(undefined), 'tag');
});

test('primaryPosition: o rastreador vence sempre, mesmo com a tag mais nova ou no empate', () => {
  const tag = at(10, { id: 'tag' }); const older = at(600, { id: 'tracker' });
  assert.equal(primaryPosition(tag, older, now)?.id, 'tracker', 'tag mais nova não vence');
  assert.equal(primaryPosition(at(60, { id: 'tag' }), at(60, { id: 'tracker' }), now)?.id, 'tracker');
  assert.equal(primaryPosition(at(600, { id: 'tag' }), at(10, { id: 'tracker' }), now)?.id, 'tracker');
});

test('primaryPosition: a tag só serve enquanto o rastreador não tem posição válida', () => {
  const good = at(60, { id: 'tag' });
  assert.equal(primaryPosition(good, null, now)?.id, 'tag');
  assert.equal(primaryPosition(good, { ...at(1, { id: 'bad' }), lat: 999 }, now)?.id, 'tag');
  assert.equal(primaryPosition(good, { ...at(1, { id: 'zero' }), timestamp: 0 }, now)?.id, 'tag');
  assert.equal(primaryPosition({ ...good, timestamp: 0 }, null, now), null);
  assert.equal(primaryPosition(null, undefined), null);
});

test('contingência: rastreador mudo há mais de 15 min e tag mais nova → a tag assume; quando o rastreador volta, ele retoma', () => {
  const silentTracker = at(20 * 60, { id: 'tracker' });
  assert.equal(primaryPosition(at(30, { id: 'tag' }), silentTracker, now)?.id, 'tag');
  assert.equal(primarySource(at(30), silentTracker, now), 'tag');
  assert.equal(isTagFailover(at(30), silentTracker, now), true);
  assert.equal(primaryPosition(at(30, { id: 'tag' }), at(5, { id: 'tracker' }), now)?.id, 'tracker', 'rastreador voltou');
  assert.equal(isTagFailover(at(30), at(5), now), false);
});

test('contingência: não troca se a tag não é mais nova que o rastreador, nem no limite exato, e pode ser desligada', () => {
  const silent = at(20 * 60, { id: 'tracker' });
  assert.equal(primaryPosition(at(25 * 60, { id: 'tag' }), silent, now)?.id, 'tracker', 'tag ainda mais velha');
  assert.equal(primaryPosition(at(30, { id: 'tag' }), at(15 * 60, { id: 'tracker' }), now)?.id, 'tracker', '15 min exatos ainda é ativo');
  assert.equal(primaryPosition(at(30, { id: 'tag' }), at(15 * 60 + 1, { id: 'tracker' }), now)?.id, 'tag');
  assert.equal(primaryPosition(at(30, { id: 'tag' }), silent, now, 0)?.id, 'tracker', 'failoverMs 0 desliga');
  assert.equal(primaryPosition(at(30, { id: 'tag' }), silent, now, 30 * 60_000)?.id, 'tracker', 'limite maior');
  assert.equal(primaryPosition(at(30, { id: 'tag' }), silent, now, 60_000)?.id, 'tag', 'limite menor');
  assert.equal(isTagFailover(at(30), null, now), false, 'sem rastreador não é contingência');
});

test('failoverMsFromMinutes: padrão 15 min, 0 desliga, inválido volta ao padrão', () => {
  assert.equal(failoverMsFromMinutes(undefined), PRIMARY_FAILOVER_DEFAULT_MS);
  assert.equal(failoverMsFromMinutes(''), PRIMARY_FAILOVER_DEFAULT_MS);
  assert.equal(failoverMsFromMinutes('abc'), PRIMARY_FAILOVER_DEFAULT_MS);
  assert.equal(failoverMsFromMinutes('-3'), PRIMARY_FAILOVER_DEFAULT_MS);
  assert.equal(failoverMsFromMinutes('0'), 0);
  assert.equal(failoverMsFromMinutes('5'), 300_000);
  assert.equal(failoverMsFromMinutes(30), 1_800_000);
});

test('distanceMeters e formatDistance', () => {
  assert.ok(Math.abs(distanceMeters({ lat: -8, lon: -35 }, { lat: -8.001, lon: -35 }) - 111.2) < 1);
  assert.equal(distanceMeters({ lat: -8, lon: -35 }, { lat: -8, lon: -35 }), 0);
  assert.equal(formatDistance(87.4), '87 m');
  assert.equal(formatDistance(1450), '1,5 km');
});

test('divergência: sem as duas posições é "single"', () => {
  assert.equal(positionDivergence(at(10), null, now).state, 'single');
  assert.equal(positionDivergence(null, at(10), now).state, 'single');
  assert.equal(positionDivergence(at(10), { ...at(10), lat: Number.NaN }, now).state, 'single');
});

test('divergência: fronteira de 100 m com as duas fontes ativas e no mesmo horário', () => {
  const base = at(10);
  const under = positionDivergence(base, { ...northOf(base, DIVERGENCE_DISTANCE_M - 5) }, now);
  assert.equal(under.state, 'aligned');
  const over = positionDivergence(base, { ...northOf(base, DIVERGENCE_DISTANCE_M + 5) }, now);
  assert.equal(over.state, 'diverged');
  assert.ok(over.distanceM! > DIVERGENCE_DISTANCE_M && over.distanceM! < DIVERGENCE_DISTANCE_M + 10);
  assert.equal(over.skewMs, 0);
  assert.equal(over.toleranceM, DIVERGENCE_DISTANCE_M);
});

test('divergência: fonte parada há mais de 15 min é "inactive", não divergência', () => {
  const far = (point: { lat: number; lon: number }) => northOf(point, 5000);
  const stale = at(DIVERGENCE_ACTIVE_WINDOW_MS / 1000 + 1);
  const fresh = at(5);
  assert.equal(positionDivergence(stale, far(fresh), now).state, 'inactive');
  assert.equal(positionDivergence(far(fresh), stale, now).state, 'inactive');
  assert.equal(positionDivergence(at(DIVERGENCE_ACTIVE_WINDOW_MS / 1000), far(at(DIVERGENCE_ACTIVE_WINDOW_MS / 1000)), now).state, 'diverged');
});

test('divergência: sem velocidade, horários a mais de 30 s de distância não são comparados', () => {
  const tag = at(60); const tracker = { ...northOf(at(20), 2000) };
  const result = positionDivergence(tag, tracker, now);
  assert.equal(result.state, 'skewed');
  assert.equal(result.skewMs, 40_000);
  assert.equal(positionDivergence(at(31), northOf(at(0), 2000), now).state, 'skewed');
  assert.equal(positionDivergence(at(30), northOf(at(0), 2000), now).state, 'diverged', 'exatamente 30 s ainda compara');
  assert.equal(positionDivergence(at(60), northOf(at(20), 2000), now).toleranceM, null);
});

test('divergência: com velocidade a tolerância cresce com o deslocamento possível (nós)', () => {
  // 20 nós ≈ 10,3 m/s; 60 s de diferença => 100 m + ~617 m de tolerância.
  const tag = at(90, { speed: 20 });
  const moved = (meters: number) => northOf(at(30, { speed: 20 }), meters);
  const within = positionDivergence(tag, moved(500), now);
  assert.equal(within.state, 'aligned');
  assert.ok(Math.abs(within.toleranceM! - (100 + 20 * 0.514444 * 60)) < 0.5);
  assert.equal(positionDivergence(tag, moved(900), now).state, 'diverged');
  // Mais de 3 min de diferença não compara, mesmo com velocidade.
  assert.equal(positionDivergence(at(400, { speed: 20 }), moved(900), now).state, 'skewed');
});

test('divergência: o limite é configurável', () => {
  const base = at(5);
  assert.equal(positionDivergence(base, northOf(base, 150), now, 200).state, 'aligned');
  assert.equal(positionDivergence(base, northOf(base, 150), now, 100).state, 'diverged');
});
