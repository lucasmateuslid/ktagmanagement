import assert from 'node:assert/strict';
import test from 'node:test';
import { sameBlockingCommands } from './blockingProfile.js';

const base = { block: { type: 'engineStop', attributes: { a: 1, b: 2 } }, unblock: { type: 'engineResume', attributes: {} } };

test('mesmos comandos, mesmo com atributos em outra ordem', () => {
  assert.equal(sameBlockingCommands(base, { block: { type: 'engineStop', attributes: { b: 2, a: 1 } }, unblock: { type: 'engineResume' } }), true);
});

test('comando ou atributo diferente não é o mesmo rascunho', () => {
  assert.equal(sameBlockingCommands(base, { ...base, block: { type: 'custom', attributes: { a: 1, b: 2 } } }), false);
  assert.equal(sameBlockingCommands(base, { ...base, unblock: { type: 'engineResume', attributes: { x: 1 } } }), false);
});

test('sem rascunho salvo não há o que homologar', () => {
  assert.equal(sameBlockingCommands(null, base), false);
  assert.equal(sameBlockingCommands(base, undefined), false);
});
