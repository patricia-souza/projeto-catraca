// Prepara o banco de teste: zera o schema, aplica migrações e roda a seed.
export async function setup(): Promise<void> {
  const { pool } = await import('../src/db/pool.js');
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  const { migrate } = await import('../src/db/migrate.js');
  await migrate();
  const { seed } = await import('../src/seed.js');
  await seed();
  await pool.end();
}
