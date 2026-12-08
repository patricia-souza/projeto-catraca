# F03 — Contrato de avaliação

## Pré-requisitos de ambiente
- Produto no ar no commit avaliado: `npm run up` (WEB=`http://localhost:3000`), modo padrão (gateway com tempos reais).
- Cookie jars por `curl` (login: `POST /login` com `email`/`password`; cadastro: `POST /signup` com `name`/`email`/`password`).
- Organizador A: `org.a@catraca.dev` / `catraca123`. Criar e publicar eventos como no contrato da F02 (`POST /org/events`, `POST /org/events/<id>/publish`); `FUT` = data do mês seguinte (`AAAA-MM-DDTHH:MM`).
- Para inspecionar estado sem a API de parceiros (F04): `docker compose exec -T db psql -U catraca -d catraca -c "<sql>"`.
- Cartões: `4000000000000001` (aprova 2–5 s), `…0002` (recusa 2–5 s), `…0003` (aprova 30–40 s), `…0004` (recusa 30–40 s).

## Itens verificáveis

| ID | Verificação | Resultado esperado |
|---|---|---|
| C01 | Como A, criar e publicar E1 (lotação 2, `100,00`). Criar participante novo P via `/signup`; `GET /events/<E1>` como P | 200 com "Vagas disponíveis" 2 e formulário "Comprar 1 ingresso" |
| C02 | Como P, `POST /events/<E1>/purchase` com `cardNumber=4000000000000001`; logo em seguida `GET /my-tickets` | 303 para `/my-tickets?purchased=…`; a tabela mostra o nome de E1, status **pendente** e um código de 8 caracteres |
| C03 | Recarregar `/my-tickets` até 5 s depois da compra de C02 | status **confirmado**, mesmo código |
| C04 | Sem cookie, `POST /events/<E1>/purchase` | 303 para `/login?next=…`; nada criado (`SELECT count(*) FROM tickets WHERE event_id='<E1>'` continua 1) |
| C05 | Como P, comprar E1 com `4000000000000004`; `GET /events/<E1>` (P) e `GET /` (sem cookie) | página do evento e card da vitrine mostram **"Ingressos esgotados"** (2 ocupadas: 1 confirmada + 1 pendente) |
| C06 | Como outro participante P2, `POST /events/<E1>/purchase` com `…0001` antes de 30 s de C05 | 409 com "Ingressos esgotados"; `count(*)` de tickets de E1 continua 2 |
| C07 | 45 s após C05, consultar o ingresso `…0004` (`SELECT status FROM tickets WHERE event_id='<E1>' AND card_last4='0004'`) e `GET /events/<E1>` | `declined`; página mostra "Vagas disponíveis" 1 (vaga liberada) |
| C08 | Como P, comprar E1 com `cardNumber=123` | 422; nenhum ingresso novo |
| C09 | Como A, criar e publicar E2 (lotação 2, `100,00`); como P, comprar E2 duas vezes com `…0003` (2 pendentes); como A, editar E2 para lotação `1` | 422 com "não pode ficar menor que as vagas ocupadas"; lotação de E2 continua 2. Editar para `3` → 303 aceito |
| C10 | Como A, mudar preço de E2 para `150,00` (lotação 3) e comprar E2 de novo com `…0001`; `SELECT price_cents FROM tickets WHERE event_id='<E2>' ORDER BY created_at` | duas primeiras `10000`, a última `15000` |
| C11 | Criar E3 em rascunho (sem publicar); como P, `POST /events/<E3>/purchase` com `…0001` | 404; nenhum ingresso em E3 |
| C12 | Códigos: `SELECT count(*), count(DISTINCT code) FROM tickets` | valores iguais |
| C13 | `npm run gates` | passa; a saída lista `test/f03-sales.test.ts` com o teste "30 compras simultâneas em lotação 5 → exatamente 5, em 5 rodadas" passando |

## Mapeamento critério → itens

| Critério (PRD) | Itens |
|---|---|
| F03-AC1 | C01, C02, C03 |
| F03-AC2 | C07, C08 |
| F03-AC3 | C05, C06 |
| F03-AC4 | C13 |
| F03-AC5 | C12 |
| CF-02 (F01→F03) | C01, C02, C04 |
| CF-03 (F02→F03) | C11 |
| CF-04 (F02→F03) | C09 |
| CF-05 (F02→F03) | C10 |
