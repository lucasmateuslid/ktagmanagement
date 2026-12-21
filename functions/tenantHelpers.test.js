'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { singleApprovedTenant, tenantFromOrigin } = require('./tenantHelpers');

test('um único vínculo aprovado resolve o tenant', () => {
  assert.deepEqual(singleApprovedTenant([{ id: 'Previna', status: 'approved' }]), { tenantId: 'previna', ambiguous: false });
});

test('vínculos pendentes ou bloqueados não contam', () => {
  const docs = [{ id: 'previna', status: 'approved' }, { id: 'outra', status: 'pending' }, { id: 'x', status: 'blocked' }];
  assert.equal(singleApprovedTenant(docs).tenantId, 'previna');
});

test('dois ou mais aprovados é ambíguo: exige tenantId explícito', () => {
  assert.deepEqual(singleApprovedTenant([{ id: 'a', status: 'approved' }, { id: 'b', status: 'approved' }]), { tenantId: '', ambiguous: true });
});

test('sem vínculo aprovado não resolve nada', () => {
  assert.deepEqual(singleApprovedTenant([]), { tenantId: '', ambiguous: false });
  assert.deepEqual(singleApprovedTenant(undefined), { tenantId: '', ambiguous: false });
  assert.deepEqual(singleApprovedTenant([{ id: 'a', status: 'pending' }]), { tenantId: '', ambiguous: false });
});

test('o subdomínio do site vira o tenant, nos dois domínios', () => {
  assert.equal(tenantFromOrigin('https://previna.monitora360.online'), 'previna');
  assert.equal(tenantFromOrigin('https://Previna.KtagFinder.app/#/billing'), 'previna');
  assert.equal(tenantFromOrigin('http://empresa-a.localhost:3005'), 'empresa-a');
});

test('apex, painel admin, reservados e domínios de fora não resolvem tenant', () => {
  for (const origin of ['https://monitora360.online', 'https://admin.monitora360.online', 'https://www.monitora360.online',
    'https://api.ktagfinder.app', 'https://lock.ktagfinder.app', 'https://previna.exemplo.com', 'https://monitora360.online.evil.com',
    'https://evilmonitora360.online', 'http://localhost:3000', 'https://a.b.monitora360.online', 'não é url', '', null, undefined, 42]) {
    assert.equal(tenantFromOrigin(origin), '', String(origin));
  }
});

test('slug fora do formato do site é recusado', () => {
  assert.equal(tenantFromOrigin('https://a.monitora360.online'), '');
  assert.equal(tenantFromOrigin('https://-previna.monitora360.online'), '');
});
