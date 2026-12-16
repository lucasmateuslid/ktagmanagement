import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { closePostgres, postgres } from '../services/postgres.js';
import { runMigrations } from '../cli/migrate.js';
import {
  OpenIncidentExistsError, hashToken, isValidTokenShape, normalizePlate, securityRepository, trackingLinkRepository,
} from './securityRepository.js';

// Teste de integração: precisa de um Postgres descartável (DATABASE_URL). Sem ele, é ignorado.
const enabled = Boolean(process.env.DATABASE_URL);
const A = `test-a-${Date.now()}`;
const B = `test-b-${Date.now()}`;
const actor = { id: 'uid-1', name: 'Operador' };

const base = (plate: string) => ({
  vehicleId: null, vehiclePlate: plate, vehicleModel: 'Fiat Mobi', source: 'manual' as const, type: 'robbery' as const,
  occurredAt: Date.now() - 3_600_000, occurrence: { lat: -5.79, lon: -35.2, address: 'Rua A, 10 - Potengi, Natal - RN' },
  stolenValue: 40_000, createdBy: actor.id, createdByName: actor.name,
});

before(async () => { if (enabled) await runMigrations(); });
after(async () => {
  if (enabled) {
    for (const table of ['security_incident_events', 'security_incident_locations', 'security_interest_points', 'tracking_links', 'security_incidents']) {
      await postgres().query(`DELETE FROM ${table} WHERE tenant_id = ANY($1)`, [[A, B]]);
    }
  }
  await closePostgres();
});

test('normaliza placas e formato de token', { skip: !enabled && 'sem DATABASE_URL' }, () => {
  assert.equal(normalizePlate(' rfz-4j50 '), 'RFZ4J50');
  assert.equal(isValidTokenShape('abc'), false);
  assert.equal(isValidTokenShape('A'.repeat(32)), true);
  assert.equal(isValidTokenShape("../../etc/passwd'--"), false);
});

test('cria ocorrência, mapeia o DTO e registra o evento de criação', { skip: !enabled && 'sem DATABASE_URL' }, async () => {
  const incident = await securityRepository.create(A, { ...base('RFZ4J50'), clientSnapshot: { name: 'Fulano' }, companyName: 'Filial' });
  assert.equal(incident.status, 'open');
  assert.equal(incident.vehiclePlate, 'RFZ4J50');
  assert.equal(incident.clientName, 'Fulano');
  assert.equal(incident.stolenValue, 40_000);
  assert.equal(incident.occurrenceLocation?.lat, -5.79);
  const events = await securityRepository.events(A, incident.id);
  assert.deepEqual(events.map(event => event.action), ['created']);
});

test('permite apenas uma ocorrência aberta por placa no tenant', { skip: !enabled && 'sem DATABASE_URL' }, async () => {
  await securityRepository.create(A, base('QGN0F44'));
  await assert.rejects(securityRepository.create(A, base('qgn-0f44')), (error: unknown) => error instanceof OpenIncidentExistsError && Boolean(error.existingId));
  // Outro tenant pode ter a mesma placa.
  await assert.doesNotReject(securityRepository.create(B, base('QGN0F44')));
});

test('isola tenants nas leituras e nas escritas', { skip: !enabled && 'sem DATABASE_URL' }, async () => {
  const mine = await securityRepository.create(A, base('ZER0K39'));
  assert.equal(await securityRepository.get(B, mine.id), null);
  assert.equal((await securityRepository.list(B)).some(item => item.id === mine.id), false);
  assert.equal(await securityRepository.setStatus(B, mine.id, 'recovered', { actor }), null);
  assert.equal(await securityRepository.remove(B, mine.id), false);
  assert.equal((await securityRepository.get(A, mine.id))?.status, 'open');
});

test('recupera, usa o valor sinistrado como padrão e permite reabrir apenas sem conflito', { skip: !enabled && 'sem DATABASE_URL' }, async () => {
  const incident = await securityRepository.create(A, base('TST1C63'));
  const recovered = await securityRepository.setStatus(A, incident.id, 'recovered', { actor });
  assert.equal(recovered?.status, 'recovered');
  assert.equal(recovered?.recoveredValue, 40_000);
  assert.ok(recovered?.recoveredAt);

  // Outra ocorrência aberta na mesma placa impede a reabertura.
  await securityRepository.create(A, base('TST1C63'));
  await assert.rejects(securityRepository.setStatus(A, incident.id, 'open', { reason: 'Voltou a ser roubado', actor }), OpenIncidentExistsError);
  assert.equal((await securityRepository.get(A, incident.id))?.status, 'recovered');

  const events = await securityRepository.events(A, incident.id);
  assert.deepEqual(events.map(event => event.action).sort(), ['created', 'status_changed']);
});

test('cancelar revoga os links ativos e remove a ocorrência dos abertos', { skip: !enabled && 'sem DATABASE_URL' }, async () => {
  const incident = await securityRepository.create(A, base('NOH9E91'));
  const { link, token } = await trackingLinkRepository.create(A, {
    kind: 'incident', incidentId: incident.id, vehiclePlate: 'NOH9E91', expiresAt: Date.now() + 3_600_000, createdBy: actor.id,
  });
  assert.ok(isValidTokenShape(token));
  assert.equal(link.revokedAt, null);

  const cancelled = await securityRepository.cancel(A, incident.id, 'Registro duplicado', actor);
  assert.equal(cancelled?.status, 'cancelled');
  assert.equal((await securityRepository.findOpenByPlate(A, 'NOH9E91')), null);
  const [after] = await securityRepository.listForIncidentLinks(A, incident.id);
  assert.ok(after.revokedAt);
});

test('link guarda apenas o hash do token, resolve globalmente e conta acessos', { skip: !enabled && 'sem DATABASE_URL' }, async () => {
  const incident = await securityRepository.create(A, base('MOV7516'));
  const { token } = await trackingLinkRepository.create(A, {
    kind: 'incident', incidentId: incident.id, vehiclePlate: 'MOV7516', expiresAt: Date.now() + 3_600_000, createdBy: actor.id,
  });
  const stored = await postgres().query('SELECT token_hash FROM tracking_links WHERE tenant_id = $1 AND incident_id = $2', [A, incident.id]);
  assert.equal(stored.rows[0].token_hash, hashToken(token));
  assert.notEqual(stored.rows[0].token_hash, token);

  const first = await trackingLinkRepository.resolve(token);
  const second = await trackingLinkRepository.resolve(token);
  assert.equal(first?.tenantId, A);
  assert.equal(first?.incidentId, incident.id);
  assert.equal(second?.accessCount, 2);
  assert.equal(await trackingLinkRepository.resolve('X'.repeat(32)), null);
});

test('salva análise: rota e pontos de interesse substituem os anteriores', { skip: !enabled && 'sem DATABASE_URL' }, async () => {
  const incident = await securityRepository.create(A, base('QMW1J96'));
  const t = Date.now() - 86_400_000;
  const route = [0, 1, 2].map(i => ({ lat: -5.79 + i * 0.0001, lon: -35.2, timestamp: t + i * 60_000 }));
  const cluster = { lat: -5.79, lon: -35.2, radiusMeters: 75, pointCount: 3, visitCount: 1, totalDwellMs: 120_000, firstSeenAt: t, lastSeenAt: t + 120_000, score: 27, address: 'Rua A' };
  await securityRepository.saveAnalysis(A, incident.id, route, [cluster], actor);
  await securityRepository.saveAnalysis(A, incident.id, route, [cluster, { ...cluster, lat: -5.8, score: 10 }], actor);
  assert.equal((await securityRepository.locations(A, incident.id)).length, 3);
  const points = await securityRepository.interestPoints(A, incident.id);
  assert.equal(points.length, 2);
  assert.equal(points[0].score, 27);
  const refreshed = await securityRepository.get(A, incident.id);
  assert.equal(refreshed?.interestPointCount, 2);
  assert.ok(refreshed?.lastAnalyzedAt);
});
