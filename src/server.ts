import { createApp } from './app.js';
import { startBackgroundJobs } from './background.js';
import { config } from './config.js';
import { migrate } from './db/migrate.js';
import { pool } from './db/pool.js';
import { seed } from './seed.js';

const applied = await migrate();
if (applied.length) console.log('migrações aplicadas:', applied.join(', '));
if (config.seedOnStart) {
  await seed();
  console.log('seed OK');
}

const server = createApp().listen(config.port, () => {
  console.log(`Catraca ouvindo em http://localhost:${config.port}`);
});
const stops = startBackgroundJobs();

async function shutdown() {
  server.close();
  await Promise.all(stops.map((s) => s()));
  await pool.end();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
