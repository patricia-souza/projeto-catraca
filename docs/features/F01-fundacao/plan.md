# F01 — Plano

1. Repositório: `package.json`, `tsconfig`, `vitest.config.ts`, `.gitignore`.
2. Banco: `src/db/pool.ts` (`pool`, `withTx`), `src/db/migrate.ts`, `migrations/0001_f01_users_sessions.sql`.
3. Utilitários web: `src/web/html.ts`, `src/web/layout.ts`, `src/web/format.ts` (BRL e datas −03:00).
4. Contas: `src/auth/session.ts`, `users.ts`, `guard.ts`, `routes.ts` (signup/login/logout).
5. Seed idempotente (`src/seed.ts`, `src/seed-cli.ts`).
6. App e servidor: `src/app.ts`, `src/features.ts`, `src/background.ts`, `src/server.ts` (migra → seed → listen).
7. Docker: `Dockerfile` multi-stage, `docker-compose.yml`, `docker-compose.gates.yml`.
8. Scripts: `scripts/up.sh`, `down.sh`, `gates.sh` + atalhos npm.
9. Testes: `test/global-setup.ts`, helpers, `f01-auth.test.ts`, `f01-format.test.ts`.
10. Docs: `AGENTS.md`, `CLAUDE.md`, `docs/state.json`, README inicial.
11. Verificar: gates, ciclo up → down → up.
