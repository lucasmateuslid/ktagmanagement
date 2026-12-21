'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { maskEmail, isPayableStatus, takeCooldown } = require('./billingHelpers');

test('maskEmail esconde o miolo e preserva o domínio', () => {
  assert.equal(maskEmail('joao.silva@empresa.com.br'), 'jo********@empresa.com.br');
  assert.equal(maskEmail('ab@x.com'), 'a***@x.com');
  assert.equal(maskEmail('a@x.com'), 'a***@x.com');
  assert.equal(maskEmail('sem-arroba'), '');
  assert.equal(maskEmail(''), '');
  assert.equal(maskEmail(undefined), '');
});

test('só pendente e vencida são pagáveis', () => {
  assert.equal(isPayableStatus('PENDING'), true);
  assert.equal(isPayableStatus('OVERDUE'), true);
  for (const status of ['RECEIVED', 'CONFIRMED', 'CANCELED', 'REFUNDED', undefined]) assert.equal(isPayableStatus(status), false);
});

test('cooldown libera na primeira vez, bloqueia dentro da janela e libera depois', () => {
  const store = new Map();
  assert.equal(takeCooldown(store, 'pay_1', 60_000, 1_000), 0);
  assert.equal(takeCooldown(store, 'pay_1', 60_000, 31_000), 30);
  assert.equal(takeCooldown(store, 'pay_2', 60_000, 31_000), 0, 'outra fatura não é afetada');
  assert.equal(takeCooldown(store, 'pay_1', 60_000, 61_001), 0);
});
