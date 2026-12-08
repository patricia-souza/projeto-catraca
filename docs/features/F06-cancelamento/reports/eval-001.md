# F06 — Relatório de avaliação 001
- Data: 2026-12-08T19:40Z (execução real 19:35–19:40Z)
- Commit avaliado: 8492b9200e42903f6a8e60f7c755156ec79e73bb
- Ferramenta: Claude Code (subagente avaliador, contexto separado do implementador)
- Modelo: Claude Opus 5.5 (claude-opus-5-5)
- Veredito geral: APROVADO (12 de 12 itens)

Ambiente: clone limpo em scratchpad, `CATRACA_PROJECT=catraca-eval-f06 CATRACA_PORT=3106 CATRACA_TEST_DB_PORT=55526`; portas 3106/55526 livres antes; `npm run up` OK (modo padrão, `GATEWAY_DELAY_SCALE=1`). `WEB=API=http://localhost:3106`, `KEY=pk_test_catraca_2026`. Logins A/B/P → 303. `FUT=2027-01-08T20:00`. E1 (de A, publicado, para C10) = `evt_e7csyzu4gu`; E3 = `evt_e8lj9hg8k3`.

## Itens
### C01 — Rascunho não tem botão e não cancela — APROVADO
Comando: criar E3 (`capacity=5&price=50,00`) → `303 /org/events/evt_e8lj9hg8k3?created=1`; `GET /org/events/E3` (A); `POST /org/events/E3/cancel` (A); `SELECT id,status,cancelled_at FROM events`.
Saída: GET → HTTP 200, "Rascunho", ocorrências de "Cancelar evento" = 0. POST → HTTP 409 com "Só evento publicado pode ser cancelado.". DB: `status=draft`, `cancelled_at` vazio.

### C02 — Publicado tem botão "Cancelar evento" — APROVADO
Comando: `POST /org/events/E3/publish` → `303 ?published=1`; `GET /org/events/E3`.
Saída: HTTP 200; `<button type="submit">Cancelar evento</button>` dentro de `<form ... action="/org/events/evt_e8lj9hg8k3/cancel">`; aviso "irreversível".

### C03 — Cancelar com T5 lento pendente e T6 confirmado — APROVADO
Comando: API `POST /api/partner/events/E3/purchases` com `…0003` (T5) e logo `…0001` (T6); polling de T6; `POST /org/events/E3/cancel` (A).
Saída (tempos `date +%s`):
- t=1796758598 (19:36:38Z) T5 → 202 `{"ticketId":"tkt_ppol5pcca6","code":"QFWXERB3","status":"pending"}`
- t=1796758598 T6 → 202 `{"ticketId":"tkt_9g4d2rripo","code":"AS37DHFN","status":"pending"}`
- t=1796758601 (+3 s) T6 `confirmed`; T5 ainda `pending`
- t=1796758601 (+3 s desde T5, < 30 s) cancel → HTTP 200; corpo: "Evento cancelado.", "Evento cancelado: não pode ser editado nem republicado.", "Evento cancelado em 08/12/2026 16:36". Nenhum `<form action="/org/events/E3">` (edição), nenhum "Publicar"/publish; únicos forms: logout e check-in (F05).
Observação: o formulário de check-in da F05 continua visível no evento cancelado; não é edição nem publicação, portanto fora do critério do item (apenas registrado).

### C04 — Transições em ≤ 10 s — APROVADO
Comando: `GET /api/partner/tickets/<T6>` e `<T5>` 1 s após o cancel; `SELECT id,status,updated_at FROM tickets`.
Saída: t=1796758602 (+1 s desde cancel): T6 `"status":"refunded"`, T5 `"status":"cancelled"`. DB: ambos com `updated_at=19:36:41.281Z` (mesma transação do cancel).

### C05 — Resposta tardia do gateway não muda T5 — APROVADO
Comando: espera até 45 s após a compra de T5; `GET /api/partner/tickets/<T5>`; `SELECT * FROM payment_responses`.
Saída: t=1796758643 (+45 s desde compra de T5): `"status":"cancelled"`. `payment_responses` de T5: `approved=t`, `respond_at=19:37:15.10Z` (~37 s após a compra), `processed_at=19:37:15.28Z` — a resposta do gateway foi de fato processada depois do cancelamento e o ingresso continuou `cancelled` (`updated_at` inalterado, 19:36:41Z).

### C06 — Fora da vitrine, página pública e listagem da API — APROVADO
Comando: `GET /` sem cookie; `GET /events/E3` sem cookie; `GET /api/partner/events` com chave.
Saída: `/` 200, nome "F06 E3 Eval" 0 ocorrências, id 0 (controle: E1 presente). `/events/E3` → 404, sem o nome. API 200, E3 0 ocorrências (E1 1).

### C07 — Compra de cancelado barrada — APROVADO
Comando: `SELECT count(*) FROM tickets WHERE event_id=E3` antes/depois; API `POST …/purchases` `{"buyerEmail":"c07@example.com","cardNumber":"4000000000000001"}`; vitrine como participante `POST /events/E3/purchase cardNumber=4000000000000001`.
Saída: API → 404 `{"error":"event_not_available"}`; vitrine → 404 (sem nome do evento); `GET /events/E3` como participante → 404. Ingressos de E3: 2 antes, 2 depois.

### C08 — Edição e publicação bloqueadas — APROVADO
Comando: `POST /org/events/E3` (`name=E3 Editado, venue=Outro Bar, startsAt=2027-02-08T21:00, capacity=6, price=60,00`); `POST /org/events/E3/publish`; `SELECT` completo de E3 antes/depois.
Saída: edição → 409 "Evento cancelado não pode ser editado."; publish → 409 "Evento cancelado não pode ser republicado.". `diff` antes/depois: IGUAL (nome, local, data, lotação 5, preço 5000, `status=cancelled`, `cancelled_at` e `updated_at` inalterados).

### C09 — Cancelar de novo não reverte — APROVADO
Comando: `POST /org/events/E3/cancel` (A) novamente; `SELECT` de E3 e ingressos.
Saída: 200 com "Evento já estava cancelado." e "Evento cancelado em 08/12/2026 16:36"; evento idêntico ao snapshot (inclusive `cancelled_at`); T5 `cancelled`, T6 `refunded`, `updated_at` inalterados.

### C10 — Acesso: B, participante, visitante — APROVADO
Comando: `POST /org/events/<E1 de A>/cancel` com cookie B, P e sem cookie; `SELECT` de E1; `GET /events/E1`.
Saída: B → 404 (sem nome de E1); participante → 403 "Acesso negado"; visitante → 401. E1: `status=published`, `cancelled_at` vazio; página pública de E1 → 200.

### C11 — Vagas/painel do cancelado — APROVADO
Comando: `SELECT status,count(*) … GROUP BY status`; ocupadas (`pending`+`confirmed`); `GET /org/events/E3` (painel F05).
Saída: `cancelled 1`, `refunded 1`; ocupadas = 0. Painel: `Confirmados 0`, `Pendentes 0`, `Check-ins 0`, `Vagas disponíveis 0`, `Receita R$ 0,00`, `Estornados 1`. Consistente com R05 (disponíveis = 0 em cancelado) e R11.

### C12 — Gates — APROVADO
Comando: `npm run gates` (mesmas variáveis; projeto `catraca-eval-f06-gates`, porta 55526).
Saída: exit 0, "==> gates OK"; `Test Files 7 passed (7)`, `Tests 54 passed (54)`; `test/f06-cancel.test.ts` listado com 6 testes ✓ (AC1 rascunho; AC1/AC2/CF-12; CF-11; CF-14; concorrência compras × cancelamento; Meus ingressos).

## Mapeamento critério → veredito
| Critério | Itens | Veredito |
|---|---|---|
| F06-AC1 | C01, C02, C03, C09 | APROVADO |
| F06-AC2 | C03, C04 | APROVADO |
| CF-11 (F02→F06) | C06, C07, C08 | APROVADO |
| CF-12 (F03→F06) | C04, C05, C11 | APROVADO |
| CF-14 (F01→F06) | C10 | APROVADO |
| (regressão) | C12 | APROVADO |

## Encerramento
`npm run down` e `bash scripts/down.sh --purge` no clone: containers, rede `catraca-eval-f06_default` e volume `catraca-eval-f06_dbdata` removidos; projeto `-gates` já derrubado pelo trap do script. Verificado: 0 containers/volumes/redes com `catraca-eval-f06`; portas 3106/55526 livres. A imagem `catraca-eval-f06-app:latest` (criada pelo build e não removida pelo `down`) foi apagada manualmente com `docker rmi`. Clone apagado.
