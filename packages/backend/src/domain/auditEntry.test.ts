import assert from 'node:assert/strict';
import test from 'node:test';
import { auditActor, buildAuditEntry } from './auditEntry.js';

const ana = auditActor('uid-ana', false, { name: 'Ana Souza', email: 'ana@empresa.test' });

test('auditoria ignora nome, e-mail e id forjados no corpo', () => {
  const entry = buildAuditEntry({
    action: 'DELETE', entity: 'User', entityId: 'u1', details: 'x', userId: 'outro', userName: 'Diretor', userEmail: 'diretor@empresa.test',
  }, ana);
  assert.deepEqual(entry, {
    userId: 'uid-ana', userName: 'Ana Souza', userEmail: 'ana@empresa.test', action: 'DELETE', entity: 'User', entityId: 'u1', details: 'x',
  });
});

test('auditoria recusa ação desconhecida e entidade vazia', () => {
  assert.equal(buildAuditEntry({ action: 'HACK', entity: 'User' }, ana), null);
  assert.equal(buildAuditEntry({ action: 'UPDATE' }, ana), null);
  assert.equal(buildAuditEntry(undefined, ana), null);
});

test('auditoria mantém os limites de tamanho', () => {
  const entry = buildAuditEntry({ action: 'UPDATE', entity: 'e'.repeat(99), entityId: 'i'.repeat(999), details: 'd'.repeat(9999) }, ana);
  assert.deepEqual([entry?.entity.length, entry?.entityId?.length, entry?.details.length], [80, 160, 4000]);
});

test('autor sem nome, sem cadastro ou com leitura falha não herda nada do corpo', () => {
  assert.equal(auditActor('u', false, { email: 'so@email.test' }).name, 'so@email.test');
  assert.equal(auditActor('u', true, null).name, 'Administrador da plataforma');
  assert.equal(auditActor('u', false, null).name, 'Nome não disponível');
  assert.equal(auditActor('u', true, undefined).name, 'Nome não disponível');
});
