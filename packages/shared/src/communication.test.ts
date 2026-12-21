import assert from 'node:assert/strict';
import test from 'node:test';
import { communicationBand } from './communication';

const now = Date.UTC(2026, 10, 24, 12, 0, 0);
const ago = (minutes: number) => now - minutes * 60_000;

test('communicationBand classifica pelas fronteiras de 5 min, 24 h e 36 h', () => {
  assert.equal(communicationBand(ago(0), now), 'online');
  assert.equal(communicationBand(ago(5), now), 'online');
  assert.equal(communicationBand(ago(5.01), now), 'up_to_24h');
  assert.equal(communicationBand(ago(24 * 60), now), 'up_to_24h');
  assert.equal(communicationBand(ago(24 * 60 + 1), now), 'up_to_36h');
  assert.equal(communicationBand(ago(36 * 60), now), 'up_to_36h');
  assert.equal(communicationBand(ago(36 * 60 + 1), now), 'over_36h');
});

test('communicationBand aceita ISO e Date, trata ausência como never e lixo como unknown', () => {
  assert.equal(communicationBand(new Date(ago(10)).toISOString(), now), 'up_to_24h');
  assert.equal(communicationBand(new Date(ago(1)), now), 'online');
  assert.equal(communicationBand(null, now), 'never');
  assert.equal(communicationBand(undefined, now), 'never');
  assert.equal(communicationBand('', now), 'never');
  assert.equal(communicationBand('lixo', now), 'unknown');
  assert.equal(communicationBand(Number.NaN, now), 'unknown');
});

test('communicationBand trata data futura como online', () => {
  assert.equal(communicationBand(now + 60_000, now), 'online');
});
