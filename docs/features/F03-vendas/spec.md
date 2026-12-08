# F03 — Spec: Vendas, vagas e pagamento

PRD: `docs/prd.md` §F03. Critérios: F03-AC1..AC5, CF-02..CF-05. Regras: R03, R05–R09 (e base de R11).

## Modelo (`migrations/0003_f03_tickets.sql`)
- `tickets`: `id` (`tkt_…`), `event_id`, `user_id` (nulo em compras de parceiro), `buyer_email`, `code` (8 caracteres, `UNIQUE`), `status` ∈ `pending|confirmed|declined|cancelled|refunded`, `price_cents` (**preço vigente na compra**, R03/R12), `channel` ∈ `web|partner`, `card_last4`, `checked_in_at`.
- `payment_responses`: `ticket_id`, `approved`, `respond_at`, `processed_at` — a resposta do gateway simulado, decidida na compra e entregue quando `respond_at` chega.

## Serviço de compra — `purchaseTicket` (`src/sales/purchase.ts`)
Único caminho de venda (vitrine e API). Ordem:
1. Valida `buyerEmail` e `cardNumber` (`^\d{16}$`) → `invalid_request` (antes de criar qualquer coisa).
2. `BEGIN; SELECT … FROM events WHERE id = $1 FOR UPDATE` — **trava a linha do evento**.
3. Inexistente ou status ≠ `published` → `event_not_available`.
4. Conta ocupadas (`pending + confirmed`); `ocupadas ≥ lotação` → `sold_out`.
5. Insere ingresso `pending` com `price_cents` atual e código aleatório (alfabeto sem ambíguos, `ON CONFLICT (code) DO NOTHING` + nova tentativa).
6. Agenda a resposta do gateway (`payment_responses`) e faz `COMMIT`. Retorna sem esperar o gateway (R06).

### R07 sob concorrência
O lock de linha do evento serializa todas as transações que mudam vagas do mesmo evento (compras, edição de lotação na F02, cancelamento na F06). Dentro do lock, "contar → comparar → inserir" é atômico, então `ocupadas ≤ lotação` sempre. Recusas do gateway liberam vaga fora do lock — no pior caso uma compra concorrente vê a vaga ainda ocupada e recebe `sold_out` (seguro, nunca vende a mais). Prova: teste com 30 compras simultâneas × 5 rodadas (`test/f03-sales.test.ts`) e, na F04, a rajada HTTP do avaliador.

## Gateway simulado (`src/sales/gateway.ts`) e worker (`src/sales/worker.ts`)
- Final 0001 aprova, 0002 recusa (2–5 s); 0003 aprova, 0004 recusa (30–40 s); outro final recusa (2–5 s). Sorteio em 2,0–4,5 s e 31–39 s para margem; `GATEWAY_DELAY_SCALE` (padrão 1) só encurta em testes.
- Worker (laço a cada 250 ms) pega respostas vencidas e, uma por transação, faz `UPDATE tickets SET status = confirmed|declined WHERE id = … AND status = 'pending'`. Ingresso que já não está pendente (ex.: cancelado pela F06) não muda (R08, R11). As respostas persistem no banco, então sobrevivem a reinício.

## Vagas — `getSeatStats` / `getSeatStatsMany` (`src/sales/tickets.ts`)
`ocupadas = pending + confirmed`; `disponíveis = max(lotação − ocupadas, 0)`; evento `cancelled` → 0 (R05).

## Telas
- `GET /events/:id` (substitui a da F02): dados, "Vagas disponíveis", formulário de cartão (participante), link de login (visitante) ou **"Ingressos esgotados"** quando disponíveis = 0.
- `POST /events/:id/purchase`: visitante → 303 login; organizador → 403; sucesso → 303 `/my-tickets?purchased=<código>`; `sold_out` → 409 com "Ingressos esgotados"; cartão inválido → 422; evento indisponível → 404.
- Vitrine (`/`): cada card mostra vagas disponíveis ou "Ingressos esgotados".
- `GET /my-tickets` (participante): evento, início, status (rótulo pt-BR), código, valor pago.

## R03 na edição
`registerSalesHooks()` registra na F02 uma guarda de lotação: dentro da transação de edição (evento travado), nova lotação < ocupadas → erro "A lotação não pode ficar menor que as vagas ocupadas (N)." (422).
