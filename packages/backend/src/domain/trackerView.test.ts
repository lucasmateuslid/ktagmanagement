import assert from 'node:assert/strict';
import test from 'node:test';
import { hasLegacyPassword, presentTracker } from './trackerView.js';

test('presentTracker nunca devolve a senha e informa hasPassword', () => {
  const view = presentTracker({ id: '1', imei: '490154203237518', password: 'segredo' } as any);
  assert.equal('password' in view, false);
  assert.equal(JSON.stringify(view).includes('segredo'), false);
  assert.equal(view.hasPassword, true);
});

test('presentTracker respeita hasPassword gravado e o falso quando não há senha', () => {
  assert.equal(presentTracker({ id: '1', hasPassword: true } as any).hasPassword, true);
  assert.equal(presentTracker({ id: '2' } as any).hasPassword, false);
  assert.equal(presentTracker({ id: '3', password: '' } as any).hasPassword, false);
});

test('hasLegacyPassword detecta o campo antigo para migração', () => {
  assert.equal(hasLegacyPassword({ password: 'x' } as any), true);
  assert.equal(hasLegacyPassword({ hasPassword: true } as any), false);
});
