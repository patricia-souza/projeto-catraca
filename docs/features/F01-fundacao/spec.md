# F01 — Spec: Fundação, harness e contas

PRD: `docs/prd.md` §F01. Critérios: F01-AC1..AC7. Provê P01.1–P01.5.

## Decisões técnicas

- **Stack**: Node 24 + TypeScript (ESM, NodeNext), Express 5, `pg`, `bcryptjs`. HTML renderizado no servidor com template literal que escapa por padrão (`src/web/html.ts`) — sem build de front, sem JS no cliente.
- **Banco**: PostgreSQL 16. Migrações SQL em `migrations/` aplicadas em ordem na subida da app por `migrate()` (tabela `schema_migrations`, `pg_advisory_xact_lock` para subidas concorrentes).
- **Seed**: `src/seed.ts`, roda em toda subida (`SEED_ON_START`, padrão true); `INSERT … ON CONFLICT (email) DO UPDATE` → idempotente. Contas: `org.a@catraca.dev`, `org.b@catraca.dev` (organizer), `participante@catraca.dev` (participant), senha `catraca123`.
- **Sessão**: cookie `catraca_sid` (HttpOnly, SameSite=Lax) com token aleatório de 256 bits; tabela `sessions` com expiração de 7 dias. `loadSession` popula `req.user`.
- **Papéis**: `requireRole(role)` — visitante em GET → 303 `/login?next=…`; outros métodos → 401; papel errado → 403 "Acesso negado" sem dados.
- **Cadastro**: só cria `participant` (ignora qualquer campo `role`). Nome obrigatório, e-mail válido (normalizado em minúsculas, único), senha ≥ 6.
- **Login**: `next` só aceita caminho local (`/…`, não `//…`).
- **Harness**:
  - `npm run up` → `scripts/up.sh` → `docker compose up -d --build --wait` (db com healthcheck; app com healthcheck em `/health`).
  - `npm run down` → `docker compose down --remove-orphans` (volume mantido; `--purge` remove).
  - `npm run gates` → `npm ci`, `tsc --noEmit`, build, Postgres efêmero (`docker-compose.gates.yml`, porta 55432, tmpfs), `vitest run`.
- **Configuração** (`src/config.ts`): `PORT`, `DATABASE_URL`, `PARTNER_API_KEY` (padrão `pk_test_catraca_2026`), `GATEWAY_DELAY_SCALE` (padrão 1), `GATEWAY_WORKER_INTERVAL_MS`.
- **Extensão**: `src/features.ts` (`registerFeatures(app, 'early'|'web')`) e `src/background.ts` (jobs de fundo).
- **Testes**: `test/helpers/server.ts` sobe a app em porta efêmera e oferece `Client` com cookie jar.

## Fora do escopo da F01
Eventos, compras, API (F02+). Recuperação de senha.
