# F02 — Plano

1. Migração `0002_f02_events.sql`.
2. `src/events/repo.ts`: modelo, validação R01, CRUD com escopo por organizador, publicação, guardas de lotação.
3. `src/events/manage.ts`: página de gestão + registro de seções.
4. `src/events/routes.ts`: área do organizador (`/org…`) protegida por `requireRole`.
5. `src/events/public.ts`: vitrine e página pública.
6. Registrar os routers em `src/features.ts` (substitui as páginas provisórias da F01).
7. Testes `test/f02-events.test.ts` + helpers `test/helpers/events.ts`.
8. Gates verdes; contrato; avaliação independente.
