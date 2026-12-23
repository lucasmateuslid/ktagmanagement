import assert from 'node:assert/strict';
import test from 'node:test';
import { canPromotePosition, canPromoteVehiclePosition, distanceBetweenPositionsMeters, positionAgeMinutes, shouldPersistPosition, normalizeStoredPosition, positionFailoverMs, storedSourcePosition, summarizeVehiclePositions, validPosition } from './currentPosition.js';

const now = 1_800_000_000_000;
const current = { id: 'p1', tagId: 'tag-a', timestamp: now - 60_000, lat: -8.05, lon: -34.9 };

test('rejects positions from another tag, an old assignment, invalid coordinates and future timestamps', () => {
  assert.equal(canPromotePosition('tag-b', current, null, now), false);
  assert.equal(canPromotePosition('tag-a', { ...current, timestamp: now - 120_000 }, current, now), false);
  assert.equal(validPosition({ ...current, lat: 0, lon: 0 }, now), false);
  assert.equal(validPosition({ ...current, timestamp: now + 10 * 60_000 }, now), false);
});

test('accepts a newer point after a tag change and reports real age', () => {
  assert.equal(canPromotePosition('tag-a', current, { ...current, tagId: 'tag-b', timestamp: now }, now), true);
  assert.equal(positionAgeMinutes(current.timestamp, now), 1);
  assert.equal(canPromotePosition('tag-a', { ...current, lon: -35 }, current, now), false);
});

test('with both equipment, the tracker is the primary: a tag point never replaces a tracker point, whatever its age', () => {
  const trackerPoint = { ...current, id: 'tracker-point', tagId: 'tracker:tracker-a', timestamp: now - 600_000 };
  const newerTag = { ...current, timestamp: now - 10_000 };
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', newerTag, trackerPoint, now), false);
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', { ...newerTag, timestamp: now }, trackerPoint, now), false);
});

test('a tracker point replaces a tag point even if older (while the tracker is active); a tag feeds lastPosition while the tracker has not reported', () => {
  const trackerPoint = { ...current, id: 'tracker-point', tagId: 'tracker:tracker-a', timestamp: now - 600_000 };
  const freshTag = { ...current, timestamp: now - 10_000 };
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', trackerPoint, freshTag, now), true);
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', freshTag, null, now), true);
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', current, { ...current, tagId: 'old-tag', timestamp: now }, now), true);
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', { ...current, tagId: 'tag-b' }, current, now), false);
});

test('a stored tracker point of an unlinked tracker does not freeze the vehicle: the tag takes over again', () => {
  const oldTracker = { ...current, id: 'old', tagId: 'tracker:tracker-a', timestamp: now - 600_000 };
  const tagPoint = { ...current, timestamp: now - 10_000 };
  assert.equal(canPromoteVehiclePosition('tag-a', null, tagPoint, oldTracker, now), true);
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-b', tagPoint, oldTracker, now), true);
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', tagPoint, oldTracker, now), false);
});

test('contingência: com o rastreador mudo há mais de 15 min a tag promove; quando o rastreador volta ele retoma', () => {
  const failoverMs = 15 * 60_000;
  const silentTracker = { ...current, id: 'old', tagId: 'tracker:tracker-a', timestamp: now - 20 * 60_000 };
  const tagPoint = { ...current, timestamp: now - 10_000 };
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', tagPoint, silentTracker, now, failoverMs), true);
  const recentTracker = { ...silentTracker, timestamp: now - 5 * 60_000 };
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', tagPoint, recentTracker, now, failoverMs), false, 'rastreador ainda ativo');
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', tagPoint, silentTracker, now, 0), false, '0 desliga a contingência');
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', tagPoint, silentTracker, now, 30 * 60_000), false, 'limite maior');
  const newTracker = { ...silentTracker, id: 'back', timestamp: now - 2_000 };
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', newTracker, tagPoint, now, failoverMs), true, 'rastreador voltou');
  const lateTracker = { ...silentTracker, id: 'late', timestamp: now - 19 * 60_000 };
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', lateTracker, tagPoint, now, failoverMs), false, 'ponto atrasado do rastreador não derruba a tag');
  const tagOlderThanTracker = { ...tagPoint, timestamp: now - 25 * 60_000 };
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', tagOlderThanTracker, silentTracker, now, failoverMs), false, 'tag mais velha que o rastreador');
});

test('summarizeVehiclePositions: contingência faz a tag ser a atual; PRIMARY_FAILOVER via POSITION_FAILOVER_MINUTES', () => {
  const tag = { ...current, timestamp: now - 10_000 };
  const tracker = { ...current, id: 'tr', tagId: 'tracker:tracker-a', timestamp: now - 20 * 60_000 };
  assert.equal(summarizeVehiclePositions(tag, tracker, now, 15 * 60_000).current, 'tag');
  assert.equal(summarizeVehiclePositions(tag, tracker, now, 0).current, 'tracker');
  const previous = process.env.POSITION_FAILOVER_MINUTES;
  try {
    process.env.POSITION_FAILOVER_MINUTES = '30';
    assert.equal(positionFailoverMs(), 30 * 60_000);
    process.env.POSITION_FAILOVER_MINUTES = '0';
    assert.equal(positionFailoverMs(), 0);
    delete process.env.POSITION_FAILOVER_MINUTES;
    assert.equal(positionFailoverMs(), 15 * 60_000);
  } finally { if (previous === undefined) delete process.env.POSITION_FAILOVER_MINUTES; else process.env.POSITION_FAILOVER_MINUTES = previous; }
});

test('same source: the newer point wins and repeating the very same point is idempotent', () => {
  const tracker = { ...current, id: 't1', tagId: 'tracker:tracker-a', timestamp: now - 20_000 };
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', { ...tracker, id: 't2', timestamp: now - 10_000 }, tracker, now), true);
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', { ...tracker, id: 't0', timestamp: now - 30_000 }, tracker, now), false);
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', tracker, tracker, now), true);
  assert.equal(canPromoteVehiclePosition('tag-a', 'tracker-a', { ...tracker, lon: -35 }, tracker, now), false);
  assert.equal(canPromoteVehiclePosition('tag-a', null, { ...current, timestamp: now - 10_000 }, current, now), true, 'tag only: usual rule');
});

test('persists only after the time or distance threshold is reached', () => {
  const previous = { tagId: 'tag-1', timestamp: 1_000, lat: -8, lon: -35 };
  const nearby = { ...previous, timestamp: 2_000, lat: -8.00001, lon: -35.00001 };
  assert.equal(shouldPersistPosition(previous, nearby, 1_000, 2_000, 300_000, 30), false);
  assert.equal(shouldPersistPosition(previous, nearby, 1_000, 301_000, 300_000, 30), true);
  assert.ok(Math.abs(distanceBetweenPositionsMeters(previous, { ...previous, lat: -8.001, lon: -35 }) - 111) < 1);
  assert.equal(shouldPersistPosition(previous, { ...previous, lat: -8.001 }, 1_000, 2_000, 300_000, 30), true);
});

test('storedSourcePosition only accepts the point of that equipment, that vehicle and the current link', () => {
  const stored = { ...current, vehicleId: 'v1' };
  assert.deepEqual(storedSourcePosition(stored, { sourceId: 'tag-a', vehicleId: 'v1' }, now), stored);
  assert.equal(storedSourcePosition(stored, { sourceId: 'tag-b', vehicleId: 'v1' }, now), null, 'another equipment');
  assert.equal(storedSourcePosition(stored, { sourceId: 'tag-a', vehicleId: 'v2' }, now), null, 'another vehicle');
  assert.equal(storedSourcePosition({ ...stored, lat: 0, lon: 0 }, { sourceId: 'tag-a', vehicleId: 'v1' }, now), null, 'invalid');
  assert.equal(storedSourcePosition(stored, { sourceId: 'tag-a', vehicleId: 'v1', linkedAt: now }, now), null, 'before the current link');
  assert.deepEqual(storedSourcePosition(current, { sourceId: 'tag-a', vehicleId: 'v1' }, now), current, 'no vehicleId stored is accepted');
  assert.equal(storedSourcePosition(undefined, { sourceId: 'tag-a', vehicleId: 'v1' }, now), null);
});

test('summarizeVehiclePositions: the tracker is the primary even when the tag is newer; the tag stands in only without a tracker position', () => {
  const tag = { ...current, timestamp: now - 10_000 };
  const tracker = { ...current, id: 't', tagId: 'tracker:tracker-a', timestamp: now - 20_000, lat: current.lat + 0.002 };
  const both = summarizeVehiclePositions(tag, tracker, now);
  assert.equal(both.current, 'tracker');
  assert.equal(both.divergence.state, 'diverged');
  assert.equal(summarizeVehiclePositions(tag, null, now).current, 'tag');
  assert.equal(summarizeVehiclePositions(tag, null, now).divergence.state, 'single');
  assert.equal(summarizeVehiclePositions(null, tracker, now).current, 'tracker');
  assert.equal(summarizeVehiclePositions(null, null, now).current, null);
  assert.equal(summarizeVehiclePositions({ ...tag, timestamp: now - 10_000 }, { ...tracker, lat: tag.lat, timestamp: now - 10_000 }, now).divergence.state, 'aligned');
});

test('storedSourcePosition also reads the raw Traccar shape that persistPosition writes on the tag document', () => {
  const raw = { id: 77, latitude: -8.05, longitude: -34.9, fixTime: new Date(now - 30_000).toISOString(), speed: 4, address: 'Rua X' };
  const point = storedSourcePosition(raw, { sourceId: 'tag-a', vehicleId: 'v1' }, now);
  assert.equal(point?.tagId, 'tag-a');
  assert.equal(point?.lat, -8.05);
  assert.equal(point?.lon, -34.9);
  assert.equal(point?.timestamp, now - 30_000);
  assert.equal((point as any)?.speed, 4);
  assert.equal(storedSourcePosition(raw, { sourceId: 'tag-a', vehicleId: 'v1', linkedAt: now }, now), null, 'still guarded by the link time');
  assert.equal(storedSourcePosition({ ...raw, latitude: 0, longitude: 0 }, { sourceId: 'tag-a', vehicleId: 'v1' }, now), null);
  assert.equal(storedSourcePosition({ ...raw, fixTime: 'invalid', serverTime: undefined }, { sourceId: 'tag-a', vehicleId: 'v1' }, now), null);
  assert.equal(storedSourcePosition({ ...raw, tagId: 'tag-b' }, { sourceId: 'tag-a', vehicleId: 'v1' }, now), null, 'an explicit other tagId is still rejected');
  assert.equal(normalizeStoredPosition('x', 'tag-a'), null);
  assert.equal(normalizeStoredPosition(null, 'tag-a'), null);
});
