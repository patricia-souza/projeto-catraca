# F03 — Plano

1. Migração `0003_f03_tickets.sql` (tickets + payment_responses).
2. `src/sales/gateway.ts` — decisão e atraso por final de cartão, escala configurável.
3. `src/sales/tickets.ts` — tipos, rótulos, `getTicket`, `getSeatStats(Many)`.
4. `src/sales/purchase.ts` — `purchaseTicket` com lock do evento, códigos únicos.
5. `src/sales/worker.ts` — processamento das respostas vencidas, só em `pending`; registrar em `src/background.ts`.
6. `src/sales/hooks.ts` — guarda de lotação (R03) na F02.
7. `src/sales/routes.ts` — página pública com compra, POST de compra, "Meus ingressos"; vitrine com esgotado.
8. Testes `test/f03-sales.test.ts` (gateway, fluxo vitrine, recusa libera vaga, cartão inválido, esgotado, 30×5 concorrência, R03 lotação/preço, rascunho).
9. Gates; contrato; avaliação independente.
