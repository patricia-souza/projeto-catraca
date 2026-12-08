# F04 — Relatório de avaliação 001
- Data: 2026-12-08T16:37:48-03:00
- Commit avaliado: 8492b9200e42903f6a8e60f7c755156ec79e73bb
- Ferramenta: Claude Code (subagente avaliador, contexto separado do implementador)
- Modelo: Claude Opus 5.5 (claude-opus-5-5)
- Veredito geral: APROVADO (13 de 13 itens)

Ambiente: clone limpo em scratchpad, `git checkout 8492b92`, `CATRACA_PROJECT=catraca-eval-f04 CATRACA_PORT=3104 CATRACA_TEST_DB_PORT=55524`, portas 3104/55524 livres antes da subida; `npm run up` (GATEWAY_DELAY_SCALE padrão = 1, tempos reais). `API=WEB=http://localhost:3104`, `KEY=pk_test_catraca_2026`. Organizador A logado por `POST /login` (303 → /org); eventos criados por `POST /org/events` (campos name, venue, startsAt=`2027-01-08T20:00` (FUT), capacity, price) e publicados por `POST /org/events/<id>/publish` (303).

## Itens
### C01 — Rascunho fora da listagem — APROVADO
Comando: criar E1 (lotação 2, `100,00`) sem publicar → `evt_nwp4cdzde3`; `curl -s -w ' %{http_code}' -H "X-Api-Key: $KEY" $API/api/partner/events`
Saída: `[] 200`. psql confirma E1 `status=draft, capacity=2, price_cents=10000`.
Observação: array JSON sem E1.

### C02 — Publicado na listagem com campos exatos — APROVADO
Comando: publicar E1 (303); repetir listagem com `-i`.
Saída: `HTTP/1.1 200 OK`, `Content-Type: application/json; charset=utf-8`,
`[{"id":"evt_nwp4cdzde3","name":"E1 F04 eval","startsAt":"2027-01-08T20:00:00-03:00","priceCents":10000,"availableSeats":2}]`
Observação: exatamente 5 campos; `startsAt` ISO com `-03:00`, igual à data informada.

### C03 — Compra 202 pending, vaga ocupada — APROVADO
Comando: `POST $API/api/partner/events/$E1/purchases` `{"buyerEmail":"t2@example.com","cardNumber":"4000000000000004"}` (T0 = `date +%s`)
Saída: `HTTP/1.1 202 Accepted` `{"ticketId":"tkt_5mb29zsa2z","code":"A4ZVFVMZ","status":"pending"}` (resposta em 0 s, sem esperar o gateway); listagem seguinte: `"availableSeats":1`.
Observação: exatamente 3 campos. psql: `channel=partner, user_id=NULL, buyer_email=t2@example.com`.

### C04 — Consulta do ingresso — APROVADO
Comando: `GET /api/partner/tickets/tkt_5mb29zsa2z`
Saída: `{"ticketId":"tkt_5mb29zsa2z","code":"A4ZVFVMZ","eventId":"evt_nwp4cdzde3","status":"pending","checkedIn":false} 200`

### C05 — Esgotado 409 — APROVADO
Comando: duas compras em E1 com `4000000000000001` (c5a/c5b@example.com).
Saída: `{"ticketId":"tkt_k9smuhlk12","code":"4DWWC696","status":"pending"} 202` e `{"error":"sold_out"} 409`; listagem: `"availableSeats":0`.

### C06 — Recusa libera vaga (45 s após C03) — APROVADO
Comando: laço até `$(date +%s)-T0 >= 45`; GET ticket e listagem.
Saída: `--- C06 at t=45s`
`{"ticketId":"tkt_5mb29zsa2z","code":"A4ZVFVMZ","eventId":"evt_nwp4cdzde3","status":"declined","checkedIn":false} 200`
`[{"id":"evt_nwp4cdzde3",...,"priceCents":10000,"availableSeats":1}] 200`

### C07 — Ordem dos erros de compra — APROVADO
Comandos (E1 publicado; rascunho E2 `evt_d99hs13o4n` criado para (h)):
- (a) sem chave, corpo `{` → `{"error":"unauthorized"} 401`
- (b) `{"buyerEmail":"x@example.com","cardNumber":"123"}` → `{"error":"invalid_request"} 422`
- (c) buyerEmail `nao-e-email` (cartão válido) → `{"error":"invalid_request"} 422`
- (d) só `buyerEmail` → `{"error":"invalid_request"} 422`
- (e) corpo `{` → `{"error":"invalid_request"} 422`
- (f) corpo válido em `evt_inexistente` → `{"error":"event_not_available"} 404`
- (g) cartão `123` em `evt_inexistente` → `{"error":"invalid_request"} 422`
- (h) corpo válido no rascunho → `{"error":"event_not_available"} 404`

### C08 — 401 nas 3 rotas — APROVADO
Comando: GET events, POST purchases (corpo válido em E1), GET tickets/$T, cada um sem `X-Api-Key` e com `X-Api-Key: errada` (a segunda série foi refeita com cabeçalho literal para descartar erro de expansão).
Saída: 6× `{"error":"unauthorized"} 401`. Controle com a chave do README: `GET tickets/$T` → 200.

### C09 — Ingresso inexistente — APROVADO
Comando: `GET /api/partner/tickets/tkt_nao_existe`
Saída: `{"error":"ticket_not_found"} 404`

### C10 — Rajada de 30 compras em lotação 5 (3 rodadas) — APROVADO
Comando (para E4, E5, E6 novos, lotação 5, `10,00`, publicados):
`seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/partner/events/$E/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c`
Saída:
```
== E4=evt_6cms29smfu publish=303
      5 202
     25 409
== E5=evt_roj3p0c39u publish=303
      5 202
     25 409
== E6=evt_f01692p91u publish=303
      5 202
     25 409
```
psql: E4/E5/E6 com exatamente 5 tickets cada (ocupadas = 5 = lotação).

### C11 — Vitrine esgotada após compras pela API — APROVADO
Comando: `curl -s $WEB/events/evt_6cms29smfu`
Saída: HTTP 200; contém "Ingressos esgotados"; nenhum `<form>` de compra na página.

### C12 — Ingresso da vitrine consultado pela API — APROVADO
Comando: participante logado; E7 `evt_86hkhfz1im` (lotação 3, `20,00`, publicado); `POST /events/$E7/purchase` cardNumber `4000000000000003` → 303 `/my-tickets?purchased=R8HW3QH7`; `SELECT id, code, status, channel ... FROM tickets WHERE event_id='$E7'` → `tkt_ygm3isdhwe | R8HW3QH7 | pending | web | t`; `GET /api/partner/tickets/tkt_ygm3isdhwe`.
Saída: `{"ticketId":"tkt_ygm3isdhwe","code":"R8HW3QH7","eventId":"evt_86hkhfz1im","status":"pending","checkedIn":false} 200`; reconsulta no banco: `R8HW3QH7 | pending`.
Observação: mesmo `code` e `status`.

### C13 — Gates — APROVADO
Comando: `npm run gates` (com as variáveis de isolamento; DB de teste em 55524, projeto `catraca-eval-f04-gates`)
Saída: exit 0; etapas typecheck, build e testes; `Test Files 7 passed (7)`, `Tests 54 passed (54)`, `==> gates OK`. `test/f04-partner.test.ts` listado com 14 testes, todos ✓ (inclusive "rajada HTTP de 30 compras simultâneas em lotação 5 → exatamente 5×202 e 25×409 (3 rodadas)").

## Mapeamento critério → veredito
| Critério | Itens | Veredito |
|---|---|---|
| F04-AC1 | C02, C03, C04, C05, C07 | APROVADO |
| F04-AC2 | C08 | APROVADO |
| F04-AC3 | C04, C09, C12 | APROVADO |
| CF-06 (F01→F04) | C02, C08 | APROVADO |
| CF-07 (F02→F04) | C01, C02 | APROVADO |
| CF-08 (F03→F04) | C03, C05, C06, C10, C11 | APROVADO |
| (regressão) | C13 | APROVADO |

## Limpeza
`npm run down` e `bash scripts/down.sh --purge` (container, rede e volume `catraca-eval-f04_dbdata` removidos); o gates removeu sozinho o projeto `catraca-eval-f04-gates`. Depois: nenhum container/volume/rede `catraca-eval-f04*`, portas 3104 e 55524 livres (curl → 000). Ficou a imagem `catraca-eval-f04-app:latest` (os scripts de down não removem imagens); o avaliador a removeu com `docker rmi`. Isso não é item do contrato nem do F01-AC2, que fala de portas e containers. Clone apagado.
