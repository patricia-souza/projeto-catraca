# F04 — Plano

1. `src/partner/routes.ts`: middleware de chave (401), `express.json()` com tratador de erro → 422, três rotas, 404 JSON para o resto.
2. Registrar `app.use('/api/partner', partnerRouter)` na fase `'early'` de `src/features.ts`.
3. `test/f04-partner.test.ts` cobrindo o contrato e a rajada concorrente via HTTP.
4. Gates verdes; PR para `main`.
