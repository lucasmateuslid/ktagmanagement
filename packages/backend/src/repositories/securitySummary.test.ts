import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { closePostgres, postgres } from '../services/postgres.js';
import { runMigrations } from '../cli/migrate.js';
import { securityRepository } from './securityRepository.js';

// Teste de integração: precisa de um Postgres descartável (DATABASE_URL). Sem ele, é ignorado.
const enabled = Boolean(process.env.DATABASE_URL);
const skip = !enabled && 'sem DATABASE_URL';
const A = `summary-a-${Date.now()}`;
const B = `summary-b-${Date.now()}`;
const DAY = 86_400_000;

const insert = (tenant: string, id: string, plate: string, type: string, status: string, ageDays: number) =>
  postgres().query(
    `INSERT INTO security_incidents (tenant_id, id, vehicle_plate, type, status, occurred_at, source) VALUES ($1,$2,$3,$4,$5,$6,'manual')`,
    [tenant, id, plate, type, status, new Date(Date.now() - ageDays * DAY)],
  );

before(async () => { if (enabled) await runMigrations(); });
after(async () => {
  if (enabled) await postgres().query('DELETE FROM security_incidents WHERE tenant_id = ANY($1)', [[A, B]]);
  await closePostgres();
});

test('resumo de roubos e furtos: seis meses, zerados, sem cancelados e isolado por tenant', { skip }, async () => {
  await insert(A, 'a1', 'AAA0001', 'robbery', 'open', 1);
  await insert(A, 'a2', 'AAA0002', 'theft', 'recovered', 2);
  await insert(A, 'a3', 'AAA0003', 'theft', 'lost', 100);
  await insert(A, 'a4', 'AAA0004', 'theft', 'cancelled', 1);
  await insert(A, 'a5', 'AAA0005', 'robbery', 'recovered', 400);
  await insert(B, 'b1', 'BBB0001', 'robbery', 'open', 1);
  await insert(B, 'b2', 'BBB0002', 'robbery', 'recovered', 3);

  const summary = await securityRepository.theftSummary(A, 6);
  assert.equal(summary.months.length, 6);
  assert.deepEqual(summary.months.map(item => item.month), [...summary.months.map(item => item.month)].sort());
  const sum = (key: 'theft' | 'robbery') => summary.months.reduce((total, item) => total + item[key], 0);
  assert.equal(sum('robbery'), 1, 'só o roubo recente entra; o de 400 dias fica fora da janela');
  assert.ok(sum('theft') >= 1 && sum('theft') <= 2, 'o furto cancelado não conta; o de 100 dias pode cair dentro ou fora dependendo do dia do mês');
  assert.equal(summary.total, sum('theft') + sum('robbery'));
  assert.equal(summary.open, 1);

  const other = await securityRepository.theftSummary(B, 6);
  assert.equal(other.total, 2);
  assert.equal(other.open, 1);
  assert.equal((await securityRepository.theftSummary(`vazio-${A}`, 6)).total, 0);
  assert.equal((await securityRepository.theftSummary(A, 99)).months.length, 24, 'o limite é de 24 meses');
});
