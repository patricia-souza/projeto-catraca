# F02 — Relatório de avaliação 002
- Data: 2026-12-08T16:23:43-03:00
- Commit avaliado: d6eb4916fb187e6b84878b08ff1473803d56e695
- Ferramenta: Claude Code (subagente avaliador, contexto separado do implementador)
- Modelo: Claude Opus 5.5 (claude-opus-5-5)
- Veredito geral: APROVADO (15 de 15 itens)

Ambiente: clone limpo em scratchpad, `export CATRACA_PROJECT=catraca-f02 CATRACA_PORT=3102 CATRACA_TEST_DB_PORT=55502`, `WEB=http://localhost:3102`. Portas 3102/55502 livres antes da subida (`ss -ltn`). `npm run up` → containers `catraca-f02-db-1`/`catraca-f02-app-1` Healthy, "Catraca no ar: WEB=http://localhost:3102".
`FUT=2027-01-08T20:00`, `ONTEM=2026-12-07T20:00`. Cookie jars A.txt, B.txt, P.txt (login de cada conta da seed).
E1 criado: `evt_l62y8b7be5`.

## Itens

### C01 — Criar E1 em rascunho — APROVADO
Comando: `curl -s -b A.txt -o /dev/null -D h1 -w '%{http_code} %{redirect_url}' -X POST --data-urlencode 'name=E1' --data-urlencode 'venue=Bar' -d "startsAt=$FUT&capacity=2&price=100,00" $WEB/org/events`; depois `curl -b A.txt $WEB/org/events/$ID`
Saída: `303 .../org/events/evt_l62y8b7be5?created=1`, `Location: /org/events/evt_l62y8b7be5?created=1`; GET → `200`, contém "Rascunho" e "E1".

### C02 — Rascunho fora da vitrine — APROVADO
Comando: `curl -s $WEB/ | grep -c E1`; `curl -s -w '%{http_code}' $WEB/events/$ID`
Saída: `/` 200 com 0 ocorrências de "E1"; `/events/evt_l62y8b7be5` → `404` (0 ocorrências de "E1").

### C03 — Criar com data passada — APROVADO
Comando: POST /org/events com `name=E3past`, `startsAt=$ONTEM`, demais válidos.
Saída: `422`; corpo: "A data de início precisa estar no futuro."; `GET /org` (A) não contém "E3past" e lista só `evt_l62y8b7be5`.

### C04 — Campos inválidos — APROVADO
Saída (status | mensagem):
- lotação 0: 422 | "A lotação precisa ser um número inteiro maior ou igual a 1."
- lotação 2.5: 422 | idem
- preço 0: 422 | "O preço precisa ser um valor em reais maior que zero."
- preço -10: 422 | idem
- nome vazio: 422 | "Informe o nome do evento."
- local vazio: 422 | "Informe o local."
Extras: nome só com espaços 422; lotação -1 422; preço `abc` 422. Nenhum evento criado (lista de A só com E1).

### C05 — Publicar — APROVADO
Comando: `curl -s -b A.txt -w '%{http_code} %{redirect_url}' -X POST $WEB/org/events/$ID/publish`
Saída: `303 .../org/events/evt_l62y8b7be5?published=1`; gestão mostra "Publicado" (sem "Rascunho"); sem cookie `GET /` 200 contém "E1"; `GET /events/evt_l62y8b7be5` → 200 com `<h1>E1`.
Obs.: republicar → 303 (idempotente, conforme spec).

### C06 — Editar com data passada — APROVADO
Comando: POST /org/events/$ID com `name=E1 mudado`, `venue=Bar`, `startsAt=$ONTEM`, `capacity=2`, `price=100,00`.
Saída: `422`, "A data de início precisa estar no futuro."; `diff` da página de gestão antes/depois: idêntica; "E1 mudado" ausente.

### C07 — Editar nome/preço — APROVADO
Comando: POST /org/events/$ID com `name=E1 Renomeado`, `price=150,00`, `startsAt=2027-01-11T21:30` (FUT), `capacity=2`, `venue=Bar`.
Saída: `303 .../org/events/evt_l62y8b7be5?saved=1`; gestão contém "E1 Renomeado", "R$ 150,00", "Publicado"; formulário com `value="2027-01-11T21:30"` (horário preservado no round-trip).

### C08 — B não vê E1 na lista — APROVADO
Comando: `curl -s -b B.txt $WEB/org`
Saída: `200`; 0 ocorrências de "E1" e do id `evt_l62y8b7be5`.

### C09 — B na URL de E1 — APROVADO
Saída: `GET /org/events/$ID` → 404; `POST /org/events/$ID` (name=HACK) → 404; `POST /org/events/$ID/publish` → 404; os três corpos com 0 ocorrências de "E1". Página de A antes/depois idêntica (`diff` vazio), sem "HACK".
Obs.: id inexistente para B → 404 (indistinguível).

### C10 — Participante na área de organizador — APROVADO
Saída: `GET /org` → 403 "Acesso negado", 0× "E1"; `GET /org/events/$ID` → 403 "Acesso negado", 0× "E1".
Extra: POST edição e publicação como participante → 403/403.

### C11 — Visitante — APROVADO
Saída: `GET /org/events/$ID` sem cookie → `303 http://localhost:3102/login?next=%2Forg%2Fevents%2Fevt_l62y8b7be5` (corpo sem "E1"); `POST /org/events/$ID/publish` → `401` (página "Entre para continuar").
Extra: POST edição sem cookie → 401.

### C12 — Login do organizador A — APROVADO
Comando: `curl -s -c A2.txt -b A2.txt -w '%{http_code} %{redirect_url}' -X POST -d 'email=org.a@catraca.dev&password=catraca123' $WEB/login`
Saída: `303 http://localhost:3102/org`; `GET /org` → 200 contendo "Meus eventos". (B também 303 → /org; participante 303 → /.)

### C13 — Gates — APROVADO
Comando: `npm run gates` (com as variáveis de isolamento; projeto `catraca-f02-gates`, porta 55502)
Saída: exit 0; etapas deps/typecheck/build/db de teste/testes; 6 testes de `test/f02-events.test.ts` ✓; "Test Files 3 passed (3)", "Tests 17 passed (17)", "==> gates OK". O teste de F02 cobre também `2027-02-30T20:00`, lotação/preço `99999999999` e preço `1000000,01`. Nenhum container `*-gates` restou.

### C14 — Data inexistente — APROVADO
Comando: POST /org/events com `name=E14`, `startsAt=2027-02-30T20:00`.
Saída: `422`, "Informe data e hora de início válidas."; "E14" ausente em /org.
Extras: 2027-02-29, 2027-04-31, mês 13, hora 25, minuto 61 → 422; 2028-02-29 (bissexto, válido) → 303.

### C15 — Valores fora de faixa — APROVADO
Saída: lotação `99999999999` → 422 "A lotação máxima é 100000."; preço `99999999999` → 422 "O preço máximo é R$ 1.000.000,00."; nenhum "E15a"/"E15b" em /org. Nenhum 500; `docker logs` do app sem erros.
Extras (limites): preço `1000000,00` e `1.000.000,00` → 303; `1000000,01`, `21474836,48`, `9999999999999999999999` → 422; lotação 100000 → 303, 100001 e 2147483648 → 422; edição de E1 com lotação `99999999999` → 422.

## Mapeamento critério → veredito
| Critério | Itens | Veredito |
|---|---|---|
| F02-AC1 | C01, C04, C14, C15 | APROVADO |
| F02-AC2 | C03, C06 | APROVADO |
| F02-AC3 | C02, C05 | APROVADO |
| F02-AC4 | C01, C05, C07 | APROVADO |
| F02-AC5 | C08, C09 | APROVADO |
| CF-01 (F01→F02) | C09, C10, C11, C12 | APROVADO |
| (regressão) | C13 | APROVADO |

## Observações
- Encerramento: `npm run down` → app não responde em 3102 (curl 000); `bash scripts/down.sh --purge` removeu volume `catraca-f02_dbdata` e rede. Nenhum container, volume ou rede `catraca-f02`/`catraca-f02-gates` restante; portas 3102/55502 livres. Clone apagado.
- A imagem construída `catraca-f02-app:latest` **não** é removida por `down`/`down --purge` (não há `--rmi`). Não é exigência do contrato F02 (nem de F01-AC2, que fala em portas e containers), mas fica um resto; o avaliador a removeu manualmente (`docker rmi catraca-f02-app:latest`). A imagem `catraca-app:latest` (de outro projeto) não foi tocada.
- O contrato usa o nome genérico "E1"; as verificações por `grep E1` não tiveram falsos positivos (a seed não tem eventos com esse nome).
