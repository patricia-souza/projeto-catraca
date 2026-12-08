# F04 — Spec: API de parceiros

PRD: `docs/prd.md` §F04. Critérios: F04-AC1..AC3, CF-06, CF-07, CF-08. Regras: R02, R05–R08.

## Onde fica
- `src/partner/routes.ts` exporta `partnerRouter` montado em `/api/partner`, registrado em `src/features.ts` na fase **`'early'`** (antes do `urlencoded`/sessão), com parser JSON próprio.
- Não cria tabelas: usa `listPublicEvents` (F02), `getSeatStatsMany` / `getTicket` (F03) e `purchaseTicket` (F03, o mesmo da vitrine).

## Contrato fixo
Toda rota exige `X-Api-Key` = `config.partnerApiKey` (padrão `pk_test_catraca_2026`, README). Sem cabeçalho ou com chave errada → **401** `{"error":"unauthorized"}` (comparação em tempo constante). A verificação da chave acontece **antes** de qualquer parse de corpo.

| Rota | Sucesso | Erros |
|---|---|---|
| `GET /api/partner/events` | 200 `[{id, name, startsAt, priceCents, availableSeats}]` — só `published` (R02); `startsAt` ISO com `-03:00`; `availableSeats` = disponíveis de R05 | 401 |
| `POST /api/partner/events/{eventId}/purchases` body `{buyerEmail, cardNumber}` | 202 `{ticketId, code, status:"pending"}` | ordem: 401 → 422 `invalid_request` (JSON inválido/ausente, campo faltando ou não-string, e-mail mal formado, cartão ≠ 16 dígitos) → 404 `event_not_available` (inexistente, rascunho, cancelado) → 409 `sold_out` |
| `GET /api/partner/tickets/{ticketId}` | 200 `{ticketId, code, eventId, status, checkedIn}` (qualquer canal) | 401, 404 `ticket_not_found` |

- Corpo JSON malformado → 422 `invalid_request` (tratador de erro do parser dentro do router).
- Rota desconhecida em `/api/partner/*` (com chave válida) → 404 `{"error":"not_found"}`.
- Respostas sempre `application/json`.
- Compras pela API: `channel = 'partner'`, `user_id = null`, `buyer_email` informado. Contam na lotação, painel, check-in e cancelamento porque são as mesmas linhas de `tickets`.

## Testes (`test/f04-partner.test.ts`)
Contrato de cada rota (campos e tipos exatos), 401 nas 3 rotas (sem e com chave errada), ordem dos erros, rascunho fora da listagem, `availableSeats` caindo com pendente e voltando com recusa, rajada HTTP de 30 compras simultâneas em lotação 5 → 5×202 e 25×409 em pelo menos 3 rodadas, compra pela API aparece na contagem de vagas da vitrine.

## Notas de implementação
- **Chave**: comparação em tempo constante via `timingSafeEqual` sobre SHA-256 da chave recebida e da configurada (evita vazar o tamanho). Cabeçalho vazio conta como ausente → 401. Vale para qualquer caminho sob `/api/partner`, inclusive rotas desconhecidas (sem chave → 401; com chave → 404 `not_found`).
- **Parser**: `express.json` só na rota de compra, aplicado depois da chave, e aceitando o corpo como JSON qualquer que seja o `Content-Type` (corpo form-urlencoded ou texto não é JSON válido → 422). Qualquer erro 4xx do parser (JSON malformado, corpo > 16 kB, charset) → 422 `invalid_request`, para manter o conjunto de status do contrato.
- **Corpo**: precisa ser um objeto JSON com `buyerEmail` e `cardNumber` string; `null`, array, número/booleano no campo ou campo ausente → 422. Formato de e-mail e cartão (16 dígitos, sem espaços) são validados por `purchaseTicket`, que também garante a ordem corpo → evento → vaga.
- **Erro inesperado** dentro do router → 500 `{"error":"internal_error"}` (JSON), sem cair na página HTML de erro.
- **`availableSeats`** = `getSeatStatsMany(...).available` (R05); a listagem usa `listPublicEvents` (só `published`, ordenado por data).
- **`checkedIn`** = `checked_in_at IS NOT NULL` (coluna já existente; F05 é quem a preenche).
