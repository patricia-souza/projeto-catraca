import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    globalSetup: ['test/global-setup.ts'],
    env: {
      DATABASE_URL: process.env.DATABASE_URL ?? 'postgres://catraca:catraca@localhost:55432/catraca_test',
      PARTNER_API_KEY: 'pk_test_catraca_2026',
      // Testes encurtam os atrasos do gateway; o modo padrão (avaliador) usa escala 1.
      GATEWAY_DELAY_SCALE: process.env.GATEWAY_DELAY_SCALE ?? '0.01',
      GATEWAY_WORKER_INTERVAL_MS: '20',
    },
  },
});
