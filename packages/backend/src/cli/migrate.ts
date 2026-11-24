import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { postgres, closePostgres } from '../services/postgres.js';

/**
 * Runner de migrations versionado.
 * Aplica `NNN_nome.sql` de src/migrations em ordem e registra em schema_migrations.
 * Cada arquivo roda numa transação; arquivos já registrados são ignorados.
 * A 001 é idempotente (IF NOT EXISTS), então é segura em bancos que a aplicaram antes do runner.
 */
const MIGRATIONS_DIR = new URL('../migrations/', import.meta.url);
const FILE_PATTERN = /^(\d{3})_[a-z0-9_]+\.sql$/;

export async function runMigrations(): Promise<string[]> {
  const pool = postgres();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const files = (await readdir(fileURLToPath(MIGRATIONS_DIR)))
    .filter(name => FILE_PATTERN.test(name))
    .sort();

  const { rows } = await pool.query<{ version: string }>('SELECT version FROM schema_migrations');
  const applied = new Set(rows.map(row => row.version));
  const executed: string[] = [];

  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    if (applied.has(version)) continue;
    const sql = await readFile(new URL(file, MIGRATIONS_DIR), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
      await client.query('COMMIT');
      executed.push(version);
      console.log(`Migration ${version} aplicada.`);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw new Error(`Falha na migration ${version}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      client.release();
    }
  }

  if (!executed.length) console.log('Banco já está atualizado.');
  return executed;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    await runMigrations();
  } finally {
    await closePostgres();
  }
}
