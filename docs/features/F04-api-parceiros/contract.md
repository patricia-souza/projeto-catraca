# F04 — Contrato de avaliação

## Pré-requisitos de ambiente
- Produto no ar no commit avaliado (`npm run up`), modo padrão. `API=http://localhost:3000`, `WEB=$API`, `KEY=pk_test_catraca_2026`.
- Organizador A (`org.a@catraca.dev` / `catraca123`) cria/publica eventos pelas rotas HTML (`POST /org/events`, `POST /org/events/<id>/publish`, cookie jar); `FUT` = data do mês seguinte.

## Itens verificáveis

| ID | Verificação | Resultado esperado |
|---|---|---|
| C01 | Como A, criar E1 (lotação 2, `100,00`) sem publicar; `curl -s -H "X-Api-Key: $KEY" $API/api/partner/events` | 200, array JSON **sem** E1 |
| C02 | Publicar E1; repetir a listagem | E1 presente com exatamente `id`, `name`, `startsAt` (ISO com `-03:00`), `priceCents: 10000`, `availableSeats: 2` |
| C03 | `POST $API/api/partner/events/$E1/purchases` com `{"buyerEmail":"t2@example.com","cardNumber":"4000000000000004"}` | 202 `{"ticketId":…, "code":…, "status":"pending"}` (exatamente esses campos); listagem mostra `availableSeats: 1` |
| C04 | `GET /api/partner/tickets/$T` (ticket de C03) | 200 `{"ticketId","code","eventId","status":"pending","checkedIn":false}` |
| C05 | Comprar E1 com `…0001`; depois outra compra com `…0001` | primeira 202; segunda **409** `{"error":"sold_out"}` (2 ocupadas) |
| C06 | 45 s após C03, `GET /tickets/$T` e listagem | `status: "declined"`; `availableSeats: 1` |
| C07 | Erros de compra, em ordem: (a) sem chave e corpo inválido → 401; (b) com chave, `{"buyerEmail":"x@example.com","cardNumber":"123"}` → 422 `invalid_request`; (c) e-mail `nao-e-email` → 422; (d) campo faltando → 422; (e) corpo `{` (JSON quebrado) → 422; (f) corpo válido em `evt_inexistente` → 404 `event_not_available`; (g) corpo **inválido** em `evt_inexistente` → 422; (h) corpo válido em rascunho → 404 `event_not_available` | exatamente os status e `error` indicados |
| C08 | Nas 3 rotas: sem `X-Api-Key` e com `X-Api-Key: errada` | 401 `{"error":"unauthorized"}` nas 6 chamadas |
| C09 | `GET /api/partner/tickets/tkt_nao_existe` | 404 `{"error":"ticket_not_found"}` |
| C10 | Como A, criar e publicar E4 (lotação 5, `10,00`); rodar a rajada do brief: `seq 30 \| xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/partner/events/$E4/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' \| sort \| uniq -c`; repetir com E5 e E6 novos | em cada rodada exatamente `5 202` e `25 409` |
| C11 | Compra pela API conta na vitrine: após C10, `GET $WEB/events/$E4` | "Ingressos esgotados" |
| C12 | Ticket comprado pela vitrine (participante `participante@catraca.dev`, `POST /events/<id>/purchase`) consultado na API pelo id (`SELECT id FROM tickets …` via `docker compose exec -T db psql -U catraca -d catraca`) | 200 com o mesmo `code` e `status` |
| C13 | `npm run gates` | passa, listando `test/f04-partner.test.ts` |

## Mapeamento critério → itens

| Critério (PRD) | Itens |
|---|---|
| F04-AC1 | C02, C03, C04, C05, C07 |
| F04-AC2 | C08 |
| F04-AC3 | C04, C09, C12 |
| CF-06 (F01→F04) | C02, C08 |
| CF-07 (F02→F04) | C01, C02 |
| CF-08 (F03→F04) | C03, C05, C06, C10, C11 |
| (regressão) | C13 |
