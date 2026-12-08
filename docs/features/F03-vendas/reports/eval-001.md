# F03 — Relatório de avaliação 001
- Data: 2026-12-08T16:24:38-03:00
- Commit avaliado: 0b8683a8572371172097d3ef6409e177bc887f7b
- Ferramenta: Claude Code (subagente avaliador, contexto separado do implementador)
- Modelo: Claude Opus 5.5 (claude-opus-5-5)
- Veredito geral: APROVADO (13 de 13 itens)

Ambiente: clone limpo em `/tmp/claude-1000/s/678950022432/scratchpad/eval-f03`, `git checkout 0b8683a8572371172097d3ef6409e177bc887f7b`. Portas 3000 e 55432 livres antes da subida (`ss -ltn` vazio). `npm run up` → containers `catraca-db-1`/`catraca-app-1` Healthy, `GET /` → 200. Modo padrão (`GATEWAY_DELAY_SCALE=1`). `W=http://localhost:3000`, `FUT=2027-01-15T20:00`. `D` = `docker compose exec -T db psql -U catraca -d catraca -t -A -c`.

## Itens

### C01 — Evento publicado mostra vagas e formulário de compra ao participante novo — APROVADO
Comando:
```
curl -c A.txt -b A.txt -X POST -d 'email=org.a@catraca.dev&password=catraca123' $W/login          → 303 /org
curl -b A.txt -X POST --data-urlencode 'name=Evento F03 E1' --data-urlencode 'venue=Bar' \
     -d "startsAt=$FUT&capacity=2&price=100,00" $W/org/events                                     → 303 /org/events/evt_ojlcmx5b4q?created=1
curl -b A.txt -X POST $W/org/events/evt_ojlcmx5b4q/publish                                          → 303 ...?published=1
curl -c P.txt -b P.txt -X POST --data-urlencode 'name=Part Eval' -d 'email=p.eval.<ts>@test.dev&password=senha12345' $W/signup → 303 /?welcome=1
curl -b P.txt $W/events/evt_ojlcmx5b4q
```
Saída: `HTTP 200`; texto: `Vagas disponíveis: 2`, `Número do cartão (16 dígitos)`, `Comprar 1 ingresso`.

### C02 — Compra pela vitrine nasce pendente e aparece em Meus ingressos — APROVADO
Comando: `curl -b P.txt -X POST -d cardNumber=4000000000000001 $W/events/$E1/purchase` e, logo em seguida, `curl -b P.txt $W/my-tickets`.
Saída: `303 http://localhost:3000/my-tickets?purchased=8AFP7HAY`; `/my-tickets` lido 0,03 s após a compra:
```
<td>Evento F03 E1</td><td>15/01/2027 20:00</td><td>pendente</td><td><code>8AFP7HAY</code></td><td>R$ 100,00</td>
```
Código com 8 caracteres.

### C03 — Confirma em até 5 s com o mesmo código — APROVADO
Comando: polling de `/my-tickets` a cada 0,5 s a partir do instante da compra.
Saída: `confirmado em 4.23 s`; linha `<td>confirmado</td><td><code>8AFP7HAY</code></td>`. No banco: `payment_responses.respond_at − created_at = 3,942 s`, `processed_at − created_at = 4,13 s`.

### C04 — Visitante é mandado ao login e nada é criado — APROVADO
Comando: `curl -X POST -d cardNumber=4000000000000001 $W/events/$E1/purchase` (sem cookie); `SELECT count(*) FROM tickets WHERE event_id='evt_ojlcmx5b4q'`.
Saída: `303 http://localhost:3000/login?next=%2Fevents%2Fevt_ojlcmx5b4q`; count = `1`.

### C05 — Pendente ocupa vaga: "Ingressos esgotados" na página e na vitrine — APROVADO
Comando (T0 = `date +%s` antes da compra): `curl -b P.txt -X POST -d cardNumber=4000000000000004 $W/events/$E1/purchase`; `GET /events/$E1` (P) e `GET /` sem cookie.
Saída: compra `303 /my-tickets?purchased=UC23VAHB`. Página do evento: `Vagas disponíveis: 0`, `Ingressos esgotados` (sem formulário). Card da vitrine: `Evento F03 E1 · 15/01/2027 20:00 · Bar · R$ 100,00 · Ingressos esgotados`. Banco: `confirmed|0001`, `pending|0004`.

### C06 — Outro participante recebe 409 antes de 30 s — APROVADO
Comando: P2 criado via `/signup` (303); `curl -b P2.txt -X POST -d cardNumber=4000000000000001 $W/events/$E1/purchase` em T0+0 s.
Saída: `HTTP 409`, corpo contém `Ingressos esgotados`; `SELECT count(*) FROM tickets WHERE event_id='$E1'` → `2`.

### C07 — Recusa lenta libera a vaga (45 s após C05) — APROVADO
Comando: polling do status do ingresso 0004; aguardado até T0+45 s; `SELECT status FROM tickets WHERE event_id='$E1' AND card_last4='0004'`; `GET /events/$E1`.
Saída: status mudou `pending → declined` em T0+36 s (resposta do gateway agendada a 34,88 s, processada a 35,07 s — dentro da faixa 30–40 s). Em T0+45 s: `declined`; página: `Vagas disponíveis: 1`, `Comprar 1 ingresso`.

### C08 — Cartão sem 16 dígitos → 422, nenhum ingresso — APROVADO
Comando: `curl -b P.txt -X POST -d cardNumber=123 $W/events/$E1/purchase`; `SELECT count(*) FROM tickets` antes/depois.
Saída: `HTTP 422`, "O número do cartão precisa ter 16 dígitos."; total de tickets `2` antes e `2` depois (E1 também `2`).

### C09 — Lotação não pode ficar abaixo das ocupadas; aumentar é aceito — APROVADO
Comando: A cria e publica E2 (`evt_qinme6mn2i`, lotação 2, `100,00`); P compra 2× com `4000000000000003` (2× `303`, banco `pending`,`pending`); A `POST /org/events/$E2` com `capacity=1` (0 s após as compras, ainda pendentes) e depois `capacity=3`.
Saída: `capacity=1` → `HTTP 422`, "A lotação não pode ficar menor que as vagas ocupadas (2)."; `SELECT capacity` → `2`. `capacity=3` → `303 /org/events/evt_qinme6mn2i?saved=1`; `capacity` → `3` (ingressos ainda `pending` no momento, 1 s após as compras).

### C10 — Preço novo vale só para compras posteriores — APROVADO
Comando: A edita E2 para `price=150,00` (lotação 3) → `303`, `events.price_cents=15000`; P compra E2 com `4000000000000001` → `303`; `SELECT price_cents FROM tickets WHERE event_id='$E2' ORDER BY created_at`.
Saída: `10000`, `10000`, `15000`. "Meus ingressos" mostra `R$ 150,00` para o novo e `R$ 100,00` para os antigos.
Obs.: a compra foi feita como P (organizador recebe 403 ao tentar comprar — verificado como extra).

### C11 — Rascunho não aceita compra — APROVADO
Comando: A cria E3 (`evt_000mnacxw4`, status `draft`, não publicado); `curl -b P.txt -X POST -d cardNumber=4000000000000001 $W/events/$E3/purchase`.
Saída: `404`; `SELECT count(*) FROM tickets WHERE event_id='$E3'` → `0`.

### C12 — Códigos únicos — APROVADO
Comando: `SELECT count(*), count(DISTINCT code) FROM tickets`.
Saída: `5|5` após C11; `20|20` ao final (após as rajadas extras).

### C13 — Gates — APROVADO
Comando: `npm run gates` (no clone, com o produto no ar; banco de teste do projeto `catraca-gates` na 55432).
Saída: exit 0; deps → typecheck → build → db de teste → testes → `==> gates OK`; `Test Files 4 passed (4)`, `Tests 28 passed (28)`; inclui
`✓ test/f03-sales.test.ts > F03 — vendas e vagas > F03-AC4: 30 compras simultâneas em lotação 5 → exatamente 5, em 5 rodadas (R07) 277ms`
(e os demais 10 testes de `test/f03-sales.test.ts` passando). O teste dispara 30 `purchaseTicket` em `Promise.allSettled` por rodada, 5 rodadas, e verifica `[5, 25]` e `count(*) = 5`.

## Observações (extras)
- **Rajada HTTP pela vitrine (R07)**: 25 participantes novos via `/signup`; evento de lotação 3; `seq 1 25 | xargs -P 25 curl -b p{}.txt -X POST -d cardNumber=4000000000000003 $W/events/$EB/purchase` → `3× 303`, `22× 409`; banco `pending|3`. Mais 4 rodadas com 40 requisições simultâneas (`xargs -P 40`, 15 participantes repetidos) em eventos novos: lotação 1 → `1×303/39×409`, db 1; lotação 2 → `2/38`, db 2; lotação 5 → `5/35`, db 5; lotação 4 → `4/36`, db 4. Nunca passou da lotação.
- Gateway com tempos reais conferidos no banco: 0001 em 2,6–4,1 s; 0003 aprovados em 33,8 e 34,1 s; 0004 recusado em 35,1 s.
- Organizador comprando → 403; evento inexistente → 404.
- Cartões 0002 e "outro final" não foram exercitados pela vitrine (não estão no contrato); a recusa rápida está coberta pelo teste de gates "F03-AC2: pendente ocupa vaga; recusa libera".
- Limpeza: `npm run down` e `bash scripts/down.sh --purge` (volume `catraca_dbdata` e rede removidos); nenhum container, volume ou rede dos projetos `catraca`/`catraca-gates` restante; portas 3000/55432 sem listener (`curl` → 000). Clone apagado. Containers de outros projetos (ex.: `catraca-devtest-db-test-1`, `catraca-f02`) não foram tocados.

## Mapeamento critério → veredito
| Critério | Itens | Veredito |
|---|---|---|
| F03-AC1 | C01, C02, C03 | APROVADO |
| F03-AC2 | C07, C08 | APROVADO |
| F03-AC3 | C05, C06 | APROVADO |
| F03-AC4 | C13 | APROVADO |
| F03-AC5 | C12 | APROVADO |
| CF-02 (F01→F03) | C01, C02, C04 | APROVADO |
| CF-03 (F02→F03) | C11 | APROVADO |
| CF-04 (F02→F03) | C09 | APROVADO |
| CF-05 (F02→F03) | C10 | APROVADO |
