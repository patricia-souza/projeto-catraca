export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://catraca:catraca@localhost:5432/catraca',
  partnerApiKey: process.env.PARTNER_API_KEY ?? 'pk_test_catraca_2026',
  /** Multiplica os atrasos do gateway simulado. 1 = tempos do brief (modo padrão). */
  gatewayDelayScale: Number(process.env.GATEWAY_DELAY_SCALE ?? 1),
  gatewayWorkerIntervalMs: Number(process.env.GATEWAY_WORKER_INTERVAL_MS ?? 250),
  seedOnStart: process.env.SEED_ON_START !== 'false',
};
