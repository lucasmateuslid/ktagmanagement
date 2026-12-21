import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

type FieldOverride = { collectionGroup: string; fieldPath: string; indexes: Array<{ order?: string; queryScope: string }> };
const overrides: FieldOverride[] = JSON.parse(readFileSync(new URL('../../../../firestore.indexes.json', import.meta.url), 'utf8')).fieldOverrides;
const scopes = (collectionGroup: string, fieldPath: string) =>
  overrides.find(o => o.collectionGroup === collectionGroup && o.fieldPath === fieldPath)?.indexes.map(i => `${i.queryScope}:${i.order}`) ?? [];

// TraccarRealtimeService.refreshMapping() consulta collectionGroup('vehicles') com `!= null` nestes dois campos.
// Sem o índice de escopo COLLECTION_GROUP o Firestore devolve FAILED_PRECONDITION e o tempo real não inicia.
for (const field of ['tagId', 'trackerId']) {
  test(`vehicles.${field} tem índice de collection group para o mapeamento do tempo real`, () => {
    assert.ok(scopes('vehicles', field).includes('COLLECTION_GROUP:ASCENDING'), `faltando fieldOverride COLLECTION_GROUP de vehicles.${field}`);
  });
  test(`vehicles.${field} mantém o índice por tenant (consultas where('${field}', '==', …) dentro de tenants/{id}/vehicles)`, () => {
    const found = scopes('vehicles', field);
    assert.ok(found.includes('COLLECTION:ASCENDING') && found.includes('COLLECTION:DESCENDING'),
      `um fieldOverride substitui os índices automáticos do campo: mantenha COLLECTION ASC/DESC (${found.join(', ') || 'nenhum'})`);
  });
}
