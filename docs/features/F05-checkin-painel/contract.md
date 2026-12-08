# F05 — Contrato de avaliação

## Pré-requisitos de ambiente
- Produto no ar no commit avaliado (`npm run up`), modo padrão. `WEB=API=http://localhost:3000`, `KEY=pk_test_catraca_2026`.
- Cookie jars: A (`org.a@catraca.dev`), B (`org.b@catraca.dev`), participante da seed (`participante@catraca.dev`), senha `catraca123`.
- Check-in: `curl -s -b A.txt -X POST -d "code=<CÓDIGO>" $WEB/org/events/<id>/checkin` e procurar o texto de `data-checkin-result`.
- Painel: `curl -s -b A.txt $WEB/org/events/<id>` e ler os seis números da seção "Painel".

## Itens verificáveis

| ID | Verificação | Resultado esperado |
|---|---|---|
| C01 | Como A, criar e publicar E1 (lotação 3, `100,00`); participante compra na vitrine com `…0001` (C1); pela API compra com `…0004` (C2, pendente); `GET` da página de gestão | página tem a seção de check-in (campo `code`) e "Painel" com Confirmados 1 (após ≤ 5 s), Pendentes 1, Check-ins 0, Vagas disponíveis 1, Receita R$ 100,00, Estornados 0 |
| C02 | Check-in C1 | **Entrada liberada** |
| C03 | Check-in C1 de novo | **Ingresso já utilizado** |
| C04 | Check-in C2 (pendente) | **Ingresso não confirmado** |
| C05 | Check-in `ZZZZZZZZ` | **Ingresso inválido para este evento** |
| C06 | Como B, criar e publicar E2 e comprar pela API (C3); como A, check-in C3 no E1 | **Ingresso inválido para este evento** |
| C07 | Painel de E1 após C02 | Check-ins 1; Confirmados 1 |
| C08 | Como A, mudar preço de E1 para `150,00`; comprar pela API com `…0001` e esperar confirmar | Painel: Confirmados 2, Receita R$ 250,00 (100 + 150) |
| C09 | Após o recusado (C2, ~40 s) | Painel: Pendentes 0, Vagas disponíveis 1; check-in C2 → **Ingresso não confirmado** |
| C10 | Evento cancelado: `docker compose exec -T db psql -U catraca -d catraca -c "UPDATE events SET status='cancelled' WHERE id='<E1>'"` (ou pela ação da F06 se presente) e check-in de um confirmado sem check-in | **Evento cancelado**; Vagas disponíveis 0 |
| C11 | Como B: `GET /org/events/<E1>` e `POST /org/events/<E1>/checkin` com C1 | 404 em ambos, sem nome/números de E1; `checked_in_at` de C1 não muda |
| C12 | Participante da seed e visitante: `POST /org/events/<E1>/checkin` | participante 403; visitante 401 |
| C13 | `npm run gates` | passa, listando `test/f05-checkin-panel.test.ts` |

## Mapeamento critério → itens

| Critério (PRD) | Itens |
|---|---|
| F05-AC1 | C02, C03, C04, C05, C10 |
| F05-AC2 | C01, C07, C08, C09 |
| CF-09 (F02→F05) | C01, C06, C11 |
| CF-10 (F03→F05) | C01, C04, C08, C09 |
| CF-13 (F01→F05) | C11, C12 |
| (regressão) | C13 |
