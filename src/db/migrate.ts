import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { withTx } from './pool.js';

const MIGRATIONS_DIR = fileURLToPath(new URL('../../migrations/', import.meta.url));

/** Aplica, em ordem de nome, os arquivos .sql de migrations/ ainda não aplicados. Idempotente. */
export async function migrate(): Promise<string[]> {
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
  return withTx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(424242)');
    await c.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const { rows } = await c.query<{ name: string }>('SELECT name FROM schema_migrations');
    const done = new Set(rows.map((r) => r.name));
    const applied: string[] = [];
    for (const file of files) {
      if (done.has(file)) continue;
      await c.query(await readFile(MIGRATIONS_DIR + file, 'utf8'));
      await c.query('INSERT INTO schema_migrations(name) VALUES ($1)', [file]);
      applied.push(file);
    }
    return applied;
  });
}
