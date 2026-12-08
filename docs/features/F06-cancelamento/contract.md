# F06 — Contrato de avaliação

## Pré-requisitos de ambiente
- Produto no ar no commit avaliado (`npm run up`), modo padrão. `WEB=API=http://localhost:3000`, `KEY=pk_test_catraca_2026`.
- Cookie jars: A, B, participante da seed (senha `catraca123`). Estado de ingressos: `GET /api/partner/tickets/<id>` (se a F04 estiver presente) ou `docker compose exec -T db psql -U catraca -d catraca -c "SELECT id,status FROM tickets WHERE event_id='<id>'"`.

## Itens verificáveis

| ID | Verificação | Resultado esperado |
|---|---|---|
| C01 | Como A, criar E3 (lotação 5, `50,00`) **sem publicar**; `GET /org/events/<E3>` e `POST /org/events/<E3>/cancel` | página sem botão "Cancelar evento"; POST → 409, E3 continua rascunho |
| C02 | Publicar E3; página de gestão | tem botão "Cancelar evento" |
| C03 | Comprar E3 com `…0003` (T5, lento) e logo depois `…0001` (T6, código C6); esperar T6 `confirmed`; antes de 30 s de T5, `POST /org/events/<E3>/cancel` | 200, página mostra "Evento cancelado" e não tem formulário de edição nem botão de publicar |
| C04 | Até 10 s depois de C03: status de T6 e T5 | T6 `refunded`, T5 `cancelled` |
| C05 | 45 s depois da compra de T5: status de T5 | continua `cancelled` |
| C06 | `GET /` (sem cookie), `GET /events/<E3>`, listagem `GET /api/partner/events` | E3 não aparece; página pública 404; E3 fora da listagem |
| C07 | Compra de E3: API `POST /api/partner/events/<E3>/purchases` (corpo válido) e vitrine (participante) | API 404 `{"error":"event_not_available"}`; vitrine 404; nenhum ingresso novo |
| C08 | Como A, `POST /org/events/<E3>` (edição com dados válidos) e `POST /org/events/<E3>/publish` | 409 nos dois; E3 continua `cancelled` com os mesmos dados |
| C09 | Como A, `POST /org/events/<E3>/cancel` de novo | não reverte nada (continua cancelado) |
| C10 | Como B, `POST /org/events/<E1 de A publicado>/cancel`; participante e visitante idem | B → 404; participante → 403; visitante → 401; o evento de A continua publicado |
| C11 | Vagas do cancelado: `SELECT` de status mostra pendentes/confirmados = 0; se F05 presente, painel de E3 mostra Confirmados 0, Pendentes 0, Vagas disponíveis 0, Receita R$ 0,00, Estornados 1 | consistente com R05/R11 |
| C12 | `npm run gates` | passa, listando `test/f06-cancel.test.ts` |

## Mapeamento critério → itens

| Critério (PRD) | Itens |
|---|---|
| F06-AC1 | C01, C02, C03, C09 |
| F06-AC2 | C03, C04 |
| CF-11 (F02→F06) | C06, C07, C08 |
| CF-12 (F03→F06) | C04, C05, C11 |
| CF-14 (F01→F06) | C10 |
| (regressão) | C12 |
