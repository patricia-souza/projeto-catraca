# F02 — Contrato de avaliação

## Pré-requisitos de ambiente
- Produto no ar a partir do commit avaliado: `npm run up` (WEB=`http://localhost:3000`).
- Contas da seed: `org.a@catraca.dev`, `org.b@catraca.dev`, `participante@catraca.dev`, senha `catraca123`.
- `curl` com cookie jars. Login: `curl -s -c A.txt -b A.txt -o /dev/null -w '%{http_code}' -X POST -d 'email=org.a@catraca.dev&password=catraca123' $WEB/login` (idem `B.txt`, `P.txt`).
- Datas no formato `AAAA-MM-DDTHH:MM` (horário de Brasília). `FUT` = data do mês seguinte; `ONTEM` = data de ontem.
- Criar evento: `curl -s -b A.txt -o /dev/null -w '%{http_code} %{redirect_url}' -X POST --data-urlencode 'name=E1' --data-urlencode 'venue=Bar' -d "startsAt=$FUT&capacity=2&price=100,00" $WEB/org/events` → `303` e `Location: /org/events/<id>?created=1`.

## Itens verificáveis

| ID | Verificação | Resultado esperado |
|---|---|---|
| C01 | Como A, criar E1 (lotação 2, preço `100,00`, `FUT`) | 303 para `/org/events/<id>`; `GET` dessa URL (A) → 200 com status "Rascunho" |
| C02 | Sem cookie: `GET /` e `GET /events/<E1>` | vitrine não contém o nome de E1; página pública → 404 |
| C03 | Como A, criar evento com `startsAt=ONTEM` | 422, corpo contém "precisa estar no futuro"; nenhum evento novo na lista `/org` |
| C04 | Como A, criar com lotação `0`, `2.5`; preço `0` e `-10`; nome vazio; local vazio | 422 em todos |
| C05 | Como A, `POST /org/events/<E1>/publish` | 303; página de gestão mostra "Publicado"; sem cookie, `GET /` contém o nome de E1 e `GET /events/<E1>` → 200 |
| C06 | Como A, `POST /org/events/<E1>` com os campos e `startsAt=ONTEM` | 422 com "precisa estar no futuro"; evento não muda |
| C07 | Como A, `POST /org/events/<E1>` com nome novo, preço `150,00`, `FUT` | 303; página de gestão mostra o nome novo e "R$ 150,00" |
| C08 | Como B, `GET /org` | 200 e não contém o nome de E1 |
| C09 | Como B, `GET /org/events/<E1>`, `POST /org/events/<E1>` e `POST /org/events/<E1>/publish` | 404 nos três; corpo não contém o nome de E1; E1 continua igual para A |
| C10 | Como participante da seed, `GET /org` e `GET /org/events/<E1>` | 403 "Acesso negado", sem o nome de E1 |
| C11 | Sem cookie, `GET /org/events/<E1>` | 303 para `/login?next=…`; `POST /org/events/<E1>/publish` → 401 |
| C12 | Login de A (`POST /login`) | 303 para `/org`; `GET /org` → 200 "Meus eventos" |
| C13 | `npm run gates` | passa, incluindo `test/f02-events.test.ts` |
| C14 | Como A, criar evento com `startsAt=2027-02-30T20:00` (data inexistente) | 422; nenhum evento criado |
| C15 | Como A, criar evento com lotação `99999999999` e, separadamente, preço `99999999999` | 422 com mensagem (nunca 500); nenhum evento criado |

## Mapeamento critério → itens

| Critério (PRD) | Itens |
|---|---|
| F02-AC1 | C01, C04, C14, C15 |
| F02-AC2 | C03, C06 |
| F02-AC3 | C02, C05 |
| F02-AC4 | C01, C05, C07 |
| F02-AC5 | C08, C09 |
| CF-01 (F01→F02) | C09, C10, C11, C12 |
| (regressão) | C13 |
