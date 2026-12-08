# F05 — Relatório de avaliação 001
- Data: 2026-12-08T19:45:00Z
- Commit avaliado: 8492b9200e42903f6a8e60f7c755156ec79e73bb
- Ferramenta: Claude Code (subagente avaliador, contexto separado do implementador)
- Modelo: Opus 5.5 (claude-opus-5-5)
- Veredito geral: APROVADO (13 de 13 itens)

Ambiente: clone limpo em scratchpad/eval-f05, `export CATRACA_PROJECT=catraca-eval-f05 CATRACA_PORT=3105 CATRACA_TEST_DB_PORT=55525`; portas 3105/55525 confirmadas livres (`ss -ltn`) antes; `npm run up` → app e db `healthy`, `GET /health` → `{"ok":true} 200`. `WEB=API=http://localhost:3105`, `KEY=pk_test_catraca_2026`, gateway em modo padrão (tempos reais, `GATEWAY_DELAY_SCALE=1`). Logins A, B e participante da seed → 303.
Helpers: check-in = `curl -s -b A -X POST -d "code=<C>" $WEB/org/events/<id>/checkin` + extração de `data-checkin-result`; painel = `curl -s -b A $WEB/org/events/<id>` + leitura de `<dd data-metric=...>`.
IDs: E1=`evt_05yf6uovxg`, E2 (de B)=`evt_ih0d9mr8iu`; C1=`7YVULN3V` (vitrine, 0001), C2=`ESX62LK9` (API, 0004), C3=`RHD2F9TL` (API em E2), C4=`D9KN48WM` (API, 0001, após mudança de preço).

## Itens

### C01 — Seção de check-in e painel inicial — APROVADO
Comando: A cria E1 (lotação 3, `100,00`) e publica (303); participante da seed `POST /events/E1/purchase cardNumber=4000000000000001` (303); `POST /api/partner/events/E1/purchases` com `…0004` (202 `{"code":"ESX62LK9","status":"pending"}`); `GET /org/events/E1` em loop até confirmar.
Saída:
```
after 4s: Confirmados=1 Pendentes=1 Check-ins=0 Vagas=1 Receita=R$ 100,00 Estornados=0
<section class="card" id="checkin"><h2>Check-in</h2> ... <input name="code" required ...>
<section class="card" id="painel"><h2>Painel</h2><dl class="panel">
<dt>Confirmados</dt><dd data-metric="confirmed">1</dd><dt>Pendentes</dt><dd data-metric="pending">1</dd><dt>Check-ins</dt><dd data-metric="checkins">0</dd><dt>Vagas disponíveis</dt><dd data-metric="available">1</dd><dt>Receita</dt><dd data-metric="revenue">R$ 100,00</dd><dt>Estornados</dt><dd data-metric="refunded">0</dd>
```
Observação: confirmado em 4 s (≤ 5 s). Rótulos exatos; receita com espaço ASCII comum (`od -c`). GET sem `data-checkin-result` (conforme notas).

### C02 — Check-in C1 — APROVADO
Saída: `HTTP 200` / `<p class="checkin-result" data-checkin-result>Entrada liberada</p>`

### C03 — Check-in C1 de novo — APROVADO
Saída: `HTTP 200` / `<p class="checkin-result" data-checkin-result>Ingresso já utilizado</p>` (UTF‑8 `á` confirmado com `cat -A`)

### C04 — Check-in C2 (pendente) — APROVADO
Estado no banco antes: `ESX62LK9|pending|partner`. Saída: `HTTP 200` / `…>Ingresso não confirmado</p>`

### C05 — Check-in `ZZZZZZZZ` — APROVADO
Saída: `HTTP 200` / `…>Ingresso inválido para este evento</p>`

### C06 — Ingresso de outro evento (C3 de E2 de B) — APROVADO
B cria/publica E2 (303); compra API 202 `{"code":"RHD2F9TL","status":"pending"}`; A faz check-in de C3 em E1.
Saída: `HTTP 200` / `…>Ingresso inválido para este evento</p>`; C3 no banco segue `pending`, `checked_in_at` nulo.

### C07 — Painel após C02 — APROVADO
Saída: `Confirmados=1 Pendentes=1 Check-ins=1 Vagas=1 Receita=R$ 100,00 Estornados=0`

### C08 — Troca de preço e receita — APROVADO
`POST /org/events/E1` com `price=150,00` → 303; compra API `…0001` → 202, `confirmed` em < 6 s.
Saída: `Confirmados=2 Pendentes=1 Check-ins=1 Vagas=0 Receita=R$ 250,00 Estornados=0`
Banco: `7YVULN3V|confirmed|10000|web`, `ESX62LK9|pending|10000|partner`, `D9KN48WM|confirmed|15000|partner`.
Observação: Pendentes=1 e Vagas=0 neste instante são corretos (C2 ainda pendente; 3 ocupadas de 3).

### C09 — Após recusa de C2 — APROVADO
C2 virou `declined` 39 s após a compra (gateway real).
Saída: `Confirmados=2 Pendentes=0 Check-ins=1 Vagas=1 Receita=R$ 250,00 Estornados=0`; check-in C2 → `HTTP 200` / `…>Ingresso não confirmado</p>`

### C10 — Evento cancelado — APROVADO
(a) Ação real da F06: `POST /org/events/E1/cancel` → 200; `events.status = cancelled`; tickets: C1 `refunded` (com check-in), C2 `declined`, C4 `refunded`. Check-in de C4 (confirmado sem check-in antes do cancelamento) → `HTTP 200` / `…>Evento cancelado</p>`; painel `Confirmados=0 Pendentes=0 Check-ins=0 Vagas=0 Receita=R$ 0,00 Estornados=2`; campo `code` continua presente. Repetido 10 s depois: `Evento cancelado`.
(b) Como a F06 estorna os confirmados de imediato, também rodei o caminho literal por SQL para ter um ingresso que ainda está `confirmed`: E3 de A, compra API `…0001` (N7KW9257, `confirmed`), `UPDATE events SET status='cancelled' WHERE id='<E3>'` → `UPDATE 1`; check-in → `HTTP 200` / `<p class="checkin-result" data-checkin-result>Evento cancelado</p>`; `data-metric="available">0`; o ingresso segue `confirmed`, `checked_in_at` nulo.

### C11 — Organizador B no evento de A — APROVADO
Saída: `B GET 404`, `B POST 404` (título "Evento não encontrado · Catraca"); nas duas respostas, 0 ocorrências do nome de E1, do id de E1, de `250,00` e de `data-metric`. `checked_in_at` de C1: antes `2026-12-08 19:36:38.266242+00`, depois `2026-12-08 19:36:38.266242+00` (inalterado).

### C12 — Participante e visitante — APROVADO
Saída: participante da seed `POST /org/events/E1/checkin` → `403` ("Acesso negado · Catraca"); visitante → `401` ("Entre para continuar · Catraca"). C4 continuou com `checked_in_at` nulo.

### C13 — `npm run gates` — APROVADO
Saída: exit 0; `Test Files 7 passed (7)`, `Tests 54 passed (54)`, `==> gates OK`; listados 6 testes de `test/f05-checkin-panel.test.ts` (mensagens na ordem, check-ins simultâneos, painel vitrine+API/receita/estornados, milhar, acesso B/participante/visitante, seções na gestão).

## Mapeamento critério → veredito
| Critério | Itens | Veredito |
|---|---|---|
| F05-AC1 | C02, C03, C04, C05, C10 | APROVADO |
| F05-AC2 | C01, C07, C08, C09 | APROVADO |
| CF-09 (F02→F05) | C01, C06, C11 | APROVADO |
| CF-10 (F03→F05) | C01, C04, C08, C09 | APROVADO |
| CF-13 (F01→F05) | C11, C12 | APROVADO |
| (regressão) | C13 | APROVADO |

## Limpeza
`npm run down` e `bash scripts/down.sh --purge` (com as mesmas variáveis): containers, rede `catraca-eval-f05_default` e volume `catraca-eval-f05_dbdata` removidos; o projeto `catraca-eval-f05-gates` foi derrubado pelo trap dos gates. Nenhum container, volume ou rede `catraca-eval-f05*` restante; portas 3105/55525 livres. Observação: os scripts não removem a imagem construída (`catraca-eval-f05-app:latest`); removi com `docker rmi`. Clone apagado.
