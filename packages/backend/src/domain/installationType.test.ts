import test from 'node:test';
import assert from 'node:assert/strict';
import { installationTypeAfterTagRemoval } from './installationType.js';

test('veículo com rastreador vinculado fica tracker_only ao perder a tag', () => {
  assert.equal(installationTypeAfterTagRemoval('trk_123'), 'tracker_only');
});
test('veículo sem rastreador fica tag_only', () => {
  assert.equal(installationTypeAfterTagRemoval(undefined), 'tag_only');
  assert.equal(installationTypeAfterTagRemoval(null), 'tag_only');
  assert.equal(installationTypeAfterTagRemoval(''), 'tag_only');
});
