# AGENTS.md — porta de entrada dos agentes

Catraca: venda de ingressos para eventos pequenos. Node.js 24 + TypeScript + Express 5 (HTML renderizado no servidor) + PostgreSQL 16, tudo em Docker Compose.

## Comandos (harness)

| O quê | Comando | Observação |
|---|---|---|
| Subir tudo (migra + seed) | `npm run up` | `docker compose up -d --build --wait`; WEB e API em http://localhost:3000 (`CATRACA_PORT` muda a porta) |
| Derrubar tudo | `npm run down` | `--purge` (`bash scripts/down.sh --purge`) apaga também o volume do banco |
| Gates | `npm run gates` | `npm ci` + typecheck + build + testes (vitest) contra Postgres efêmero na porta 55432 |
| Instâncias paralelas | `CATRACA_PROJECT=x CATRACA_PORT=3101 CATRACA_TEST_DB_PORT=55501 npm run up` (idem down/gates) | isola projeto compose e portas (útil para avaliar branches ao mesmo tempo) |
| Seed manual | `npm run seed` | idempotente; já roda em toda subida |
| Dev local | `npm run dev` | precisa de `DATABASE_URL` apontando para um Postgres |

Credenciais da seed e chave de parceiro: ver README.

## Regras do projeto

1. **Spec antes de código.** Toda feature tem `docs/features/<ID>/spec.md`, `plan.md` e `contract.md` antes da implementação. O PRD (`docs/prd.md`) é a fonte dos critérios (R01–R13, ACs, CFs).
2. **Quem implementa não avalia.** A avaliação é feita por um agente com contexto vazio, contra o `contract.md`, e gera um relatório **novo** em `docs/features/<ID>/reports/eval-NNN.md`. Relatório commitado nunca é editado: correção gera nova avaliação com novo número.
3. **Estado do projeto** em `docs/state.json`: status de cada feature e caminho do relatório mais recente. Atualize ao fim de cada ciclo.
4. **Gates verdes antes de commit na main** (`npm run gates`).
5. **Regras de negócio que atravessam features moram no banco/serviço, não na tela**: compra só via `purchaseTicket` (trava por evento), status do ingresso só muda de `pending` para o resultado do gateway (`WHERE status = 'pending'`).
6. **Migrações** em `migrations/NNNN_<feature>_<desc>.sql`, nunca editar migração já commitada.
7. **Pontos de extensão**: rotas em `src/features.ts`; seções da página de gestão via `registerManageSection` (F02); jobs de fundo em `src/background.ts`.
8. Modo padrão = gateway simulado com tempos reais. `GATEWAY_DELAY_SCALE` só para testes.
9. Textos exibidos ao usuário estão em português e as mensagens do brief são exatas (ex.: "Ingressos esgotados", mensagens de check-in).

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| PRD (features, dependências, waves, critérios) | `docs/prd.md` |
| Feature F01..F06 (spec, plano, contrato, relatórios) | `docs/features/F0X-*/` |
| Estado do projeto | `docs/state.json` |
| Código | `src/` (por feature: `auth/`, `events/`, `sales/`, `partner/`, `checkin/`, `cancel/`) |
| Migrações | `migrations/` |
| Testes (gates) | `test/` |
| Harness | `scripts/up.sh`, `scripts/down.sh`, `scripts/gates.sh`, `docker-compose*.yml` |
| Fluxo do avaliador automatizado (contra o produto no ar, passos 2–16) | `scripts/evaluator-flow.sh` |
