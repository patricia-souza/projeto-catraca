# PRD — Catraca (MVP)

> Venda de ingressos para eventos pequenos (shows em bar, workshops, meetups).
> Fonte: brief da fundadora (regras **R01–R13**, gateway simulado e contrato fixo da API de parceiros).
> Este PRD transforma o brief em features com IDs, o que cada uma **provê** e **consome**, grafo de dependências, waves e critérios de aceite — inclusive os **cross-feature (CF)**, que provam que o que uma feature provê chega e funciona na que consome.

## 1. Problema e objetivo

A primeira tentativa teve features que funcionavam sozinhas e quebravam juntas: evento cancelado deixando gente entrar, painel somando estorno como receita, show de 100 lugares vendendo 112. O objetivo é o MVP com as regras do brief valendo **quando as features se encontram**, provado por critérios cross-feature, contratos e avaliação independente.

## 2. Atores

| Ator | Como entra | O que faz |
|---|---|---|
| Visitante | sem login | vê a vitrine |
| Participante | cria conta (nome, e-mail, senha), entra, sai | compra ingressos na vitrine e vê "Meus ingressos" |
| Organizador | conta criada pela seed (não se cadastra) | cria e opera os próprios eventos na área de organizador |
| Parceiro | sistema externo, cabeçalho `X-Api-Key` | lista eventos, compra e consulta ingressos pela API |

## 3. Glossário de status do ingresso

| Rótulo (UI) | Valor (API) | Quando |
|---|---|---|
| pendente | `pending` | compra criada, aguardando o gateway |
| confirmado | `confirmed` | gateway aprovou |
| recusado | `declined` | gateway recusou |
| cancelado | `cancelled` | estava pendente quando o evento foi cancelado |
| estornado | `refunded` | estava confirmado quando o evento foi cancelado |

Check-in não é status: é o campo `checkedIn` (coluna `checked_in_at`).

## 4. Regras do brief (referência rápida)

| ID | Resumo |
|---|---|
| R01 | Evento: nome, início (data/hora), local, lotação (inteiro ≥ 1), preço (reais > 0). Início no futuro ao criar e ao editar. |
| R02 | Evento nasce rascunho. Só publicado e não cancelado aparece na vitrine e na API e aceita compras. |
| R03 | Lotação nunca menor que vagas ocupadas. Mudança de preço vale só para compras posteriores. |
| R04 | Cada evento tem página de gestão com URL própria (editar, publicar, cancelar, check-in, painel). |
| R05 | Ocupadas = pendentes + confirmados. Disponíveis = lotação − ocupadas; em cancelado, 0. |
| R06 | Compra = 1 ingresso, pela vitrine (participante) ou API (parceiro). Nasce pendente, já ocupa vaga, responde sem esperar o gateway. |
| R07 | Sem vaga: vitrine mostra "Ingressos esgotados", API responde `sold_out`. Ocupadas nunca passam da lotação, nem com compras simultâneas. |
| R08 | Gateway aprova → confirmado. Recusa → recusado e libera a vaga. |
| R09 | Código único por ingresso (usado no check-in). "Meus ingressos" mostra evento, status e código. |
| R10 | Check-in pelo código, primeira condição verdadeira: inválido/outro evento → "Ingresso inválido para este evento"; evento cancelado → "Evento cancelado"; não confirmado → "Ingresso não confirmado"; já usado → "Ingresso já utilizado"; senão → "Entrada liberada". |
| R11 | Cancelar evento publicado é irreversível: sai da vitrine e da API, não vende, não edita, não republica. Em ≤ 10 s confirmados → estornados, pendentes → cancelados. Resposta tardia do gateway não muda nada. |
| R12 | Painel: Confirmados (inclui check-in), Pendentes, Check-ins (confirmados com check-in), Vagas disponíveis (R05), Receita (soma do preço vigente na compra dos confirmados), Estornados. Conta vitrine + API. |
| R13 | Organizador só vê/opera os próprios eventos, inclusive por URL direta. Participante e visitante não acessam a área de organizador. |

## 5. Features

| ID | Nome | Wave |
|---|---|---|
| F01 | Fundação, harness e contas | W1 |
| F02 | Gestão de eventos | W2 |
| F03 | Vendas, vagas e pagamento | W3 |
| F04 | API de parceiros | W4 (paralela) |
| F05 | Check-in e painel | W4 (paralela) |
| F06 | Cancelamento de evento | W4 (paralela) |

### F01 — Fundação, harness e contas
Infra que todas as outras usam: Docker Compose (Postgres + app), migrações, seed idempotente, comandos `up`/`down`/`gates`, layout HTML, cadastro/login/logout de participante, sessão e guarda por papel.

- **Provê**
  - `P01.1` Banco migrado (runner de migrações em `migrations/`, aplicado na subida) e `withTx`/`pool`.
  - `P01.2` Usuários com papel (`organizer`/`participant`), sessão por cookie, `req.user`, middlewares `requireRole('organizer'|'participant')`.
  - `P01.3` Seed: organizador A, organizador B, participante; chave de parceiro em config (`PARTNER_API_KEY`, padrão documentado).
  - `P01.4` Harness: `npm run up`, `npm run down`, `npm run gates`; helpers de teste (servidor efêmero, cliente com cookies).
  - `P01.5` Layout/HTML com escape (`html`, `layout`).
- **Consome**: —
- **Critérios**
  - `F01-AC1` Em clone limpo, `npm run up` sobe produto acessível com a seed carregada, sem outro passo.
  - `F01-AC2` `npm run down` encerra tudo que a subida iniciou (nenhuma porta do produto responde, nenhum container do projeto rodando); subir de novo funciona, seed incluída (roda de novo sem erro).
  - `F01-AC3` `npm run gates` roda typecheck e testes automatizados e passa.
  - `F01-AC4` Participante cria conta (nome, e-mail, senha), entra e sai; e-mail duplicado é rejeitado.
  - `F01-AC5` Credenciais da seed (organizador A, B e participante) entram; organizador não tem cadastro pelo produto.
  - `F01-AC6` Visitante e participante são barrados na área de organizador (`/org…`) (R13).
  - `F01-AC7` AGENTS.md com comandos, regras e mapa dos artefatos; CLAUDE.md aponta para ele.

### F02 — Gestão de eventos
Área do organizador: lista dos próprios eventos, criação, edição, publicação e página de gestão com URL própria. Vitrine pública lista eventos publicados.

- **Provê**
  - `P02.1` Tabela `events` (status `draft`/`published`/`cancelled`, `organizer_id`, `price_cents`, `capacity`, `starts_at`, `venue`).
  - `P02.2` Repositório: `getOwnedEvent(organizerId, id)`, `listOwnedEvents`, `listPublicEvents`, `getPublicEvent` (só publicados e não cancelados).
  - `P02.3` Página de gestão `/org/events/:id` (R04) com **seções extensíveis** (`registerManageSection`) para check-in, painel e cancelamento.
  - `P02.4` Vitrine `/` e página pública `/events/:id`.
  - `P02.5` Validação R01 (inclusive data futura na edição) e ponto de extensão de validação de lotação (`registerCapacityGuard`).
- **Consome**: F01 (`P01.1`, `P01.2`, `P01.5`).
- **Critérios**
  - `F02-AC1` Evento criado nasce rascunho; com nome, início, local, lotação inteira ≥ 1 e preço > 0; inválidos rejeitados (R01, R02).
  - `F02-AC2` Data de início no passado é rejeitada ao criar e ao editar (R01).
  - `F02-AC3` Rascunho fica fora da vitrine; publicado aparece (R02).
  - `F02-AC4` Cada evento tem página de gestão com URL própria, onde o organizador edita e publica (R04).
  - `F02-AC5` Organizador só vê os próprios eventos na lista; URL de gestão de evento alheio não mostra dados (404) (R13).
  - `CF-01` (F01→F02) Organizador da seed entra e acessa a área de organizador; participante da seed recebe acesso negado e visitante é mandado ao login, inclusive na URL direta da página de gestão (R13).

### F03 — Vendas, vagas e pagamento
Serviço único de compra (usado pela vitrine e pela API), cálculo de vagas, gateway simulado com resposta assíncrona, "Meus ingressos" e regra de lotação mínima na edição.

- **Provê**
  - `P03.1` Tabela `tickets` (status, `code` único, `price_cents` pago, canal, `buyer_email`, `user_id?`, `checked_in_at`) e `payment_responses`.
  - `P03.2` `purchaseTicket({eventId, buyerEmail, userId?, cardNumber, channel})` → `{ticket}` ou erro `invalid_request` / `event_not_available` / `sold_out`, com trava por evento (R07).
  - `P03.3` `getSeatStats(eventId)` → ocupadas e disponíveis (R05).
  - `P03.4` Gateway simulado (cartões 0001–0004) + worker que aplica a resposta só a ingressos ainda `pending` (R08, base para R11).
  - `P03.5` Guarda de lotação registrada na F02 (R03).
- **Consome**: F01 (`P01.1`, `P01.2`), F02 (`P02.2`, `P02.4`, `P02.5`).
- **Critérios**
  - `F03-AC1` Compra pela vitrine nasce pendente, ocupa vaga, fica confirmada em ≤ 5 s com cartão final 0001 e aparece em "Meus ingressos" com evento, status e código (R05, R06, R08, R09).
  - `F03-AC2` Cartão final 0002 fica recusado e libera a vaga; final 0003/0004 levam 30–40 s; outros finais recusam; cartão sem 16 dígitos é rejeitado antes de criar o ingresso (R08).
  - `F03-AC3` Sem vaga, a vitrine mostra "Ingressos esgotados" (R07).
  - `F03-AC4` 30 compras simultâneas em evento de lotação 5 geram exatamente 5 ingressos, em rodadas repetidas (R07).
  - `F03-AC5` Códigos de ingresso são únicos (R09).
  - `CF-02` (F01→F03) Participante criado pelo cadastro da F01 compra na vitrine e vê o ingresso em "Meus ingressos"; visitante é mandado ao login ao tentar comprar (R06, R09).
  - `CF-03` (F02→F03) Só evento publicado e não cancelado da F02 aceita compra; rascunho não (R02).
  - `CF-04` (F02→F03) Na edição da F02, reduzir lotação abaixo das vagas ocupadas é rejeitado e aumentar é aceito (R03, R05).
  - `CF-05` (F02→F03) Mudança de preço na F02 vale só para compras feitas depois; ingresso guarda o preço pago (R03).

### F04 — API de parceiros
Contrato fixo: `GET /api/partner/events`, `POST /api/partner/events/{id}/purchases`, `GET /api/partner/tickets/{id}`.

- **Provê**: `P04.1` Rotas da API com autenticação `X-Api-Key`.
- **Consome**: F01 (`P01.3` chave), F02 (`P02.2` listagem pública), F03 (`P03.2`, `P03.3`, `P03.1`).
- **Critérios**
  - `F04-AC1` As três rotas seguem o contrato: campos, status HTTP (200/202/401/404/409/422) e códigos de erro, na ordem chave → corpo → evento → vaga.
  - `F04-AC2` Sem chave ou com chave inválida, as três rotas respondem 401 `{"error":"unauthorized"}`.
  - `F04-AC3` `GET /tickets/{id}` consulta ingresso de qualquer canal, com `status` e `checkedIn`; inexistente → 404 `ticket_not_found`.
  - `CF-06` (F01→F04) A chave de parceiro da configuração/README autentica; outra chave não (R13 não se aplica; autenticação do parceiro).
  - `CF-07` (F02→F04) Listagem mostra só eventos publicados e não cancelados, com `priceCents` e `startsAt` da F02; rascunho não aparece (R02).
  - `CF-08` (F03→F04) Compra pela API usa o serviço da F03: nasce `pending`, conta na lotação e em `availableSeats` (R05, R06); sem vaga → 409 `sold_out`; 30 compras simultâneas em lotação 5 → exatamente 5×202 e 25×409 (R07); recusa do gateway libera a vaga (R08).

### F05 — Check-in e painel
Seções da página de gestão: campo de check-in e painel do evento.

- **Provê**: `P05.1` Check-in por código (R10). `P05.2` Painel (R12).
- **Consome**: F01 (`P01.2`), F02 (`P02.2`, `P02.3`), F03 (`P03.1`, `P03.3`).
- **Critérios**
  - `F05-AC1` Check-in exibe a mensagem exata de cada situação de R10, na ordem da lista (R10).
  - `F05-AC2` Painel mostra Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita e Estornados conforme R12 (R05, R12).
  - `CF-09` (F02→F05) Check-in e painel aparecem na página de gestão do evento (R04) e só para o organizador dono; ingresso de outro evento é "Ingresso inválido para este evento" (R10, R13).
  - `CF-10` (F03→F05) Painel conta vendas da vitrine e da API; Receita usa o preço pago em cada compra (R03, R12); ingresso pendente/recusado no check-in → "Ingresso não confirmado" (R10).

### F06 — Cancelamento de evento
- **Provê**: `P06.1` Ação "Cancelar evento" na página de gestão (irreversível).
- **Consome**: F01 (`P01.2`), F02 (`P02.2`, `P02.3`), F03 (`P03.1`, `P03.4`).
- **Critérios**
  - `F06-AC1` Só evento publicado pode ser cancelado; o cancelamento é irreversível (R11).
  - `F06-AC2` Em ≤ 10 s, confirmados → estornados e pendentes → cancelados (R11).
  - `CF-11` (F02→F06) Evento cancelado sai da vitrine e da listagem da API, compra pela API responde 404 `event_not_available`, e a página de gestão não permite editar nem republicar (R02, R11).
  - `CF-12` (F03→F06) Resposta do gateway que chega depois do cancelamento não muda o status (pendente cancelado continua `cancelled`); vagas disponíveis do cancelado = 0 (R05, R08, R11).

## 6. Grafo de dependências

```mermaid
graph LR
  F01 --> F02
  F01 --> F03
  F02 --> F03
  F01 --> F04
  F02 --> F04
  F03 --> F04
  F01 --> F05
  F02 --> F05
  F03 --> F05
  F01 --> F06
  F02 --> F06
  F03 --> F06
```

| Dependência | Critério(s) cross-feature |
|---|---|
| F01 → F02 | CF-01 |
| F01 → F03 | CF-02 |
| F02 → F03 | CF-03, CF-04, CF-05 |
| F01 → F04 | CF-06 |
| F02 → F04 | CF-07 |
| F03 → F04 | CF-08 |
| F01 → F05 | CF-13 |
| F02 → F05 | CF-09 |
| F03 → F05 | CF-10 |
| F01 → F06 | CF-14 |
| F02 → F06 | CF-11 |
| F03 → F06 | CF-12 |

Critérios das arestas F01→F05 e F01→F06:
- `CF-13` (F01→F05) Check-in e painel exigem sessão de organizador da F01: participante ou visitante que faz POST de check-in recebe acesso negado/login, e organizador B recebe 404 no evento de A (R13).
- `CF-14` (F01→F06) Cancelar exige sessão de organizador dono: participante/visitante barrados e organizador B recebe 404 ao cancelar evento de A, que continua publicado (R13).

## 7. Waves

| Wave | Features | Modo |
|---|---|---|
| W1 | F01 | sequencial |
| W2 | F02 | sequencial |
| W3 | F03 | sequencial |
| W4 | F04, F05, F06 | **paralela** — cada feature na sua branch/worktree, ao mesmo tempo, integradas à `main` por PR |

W4 é paralelizável porque as três só consomem F01–F03 e se plugam por pontos de extensão (rotas próprias e `registerManageSection`), sem depender umas das outras.

## 8. Rastreabilidade das regras

| Regra | Critérios |
|---|---|
| R01 | F02-AC1, F02-AC2 |
| R02 | F02-AC1, F02-AC3, CF-03, CF-07, CF-11 |
| R03 | CF-04, CF-05, CF-10 |
| R04 | F02-AC4, CF-09 |
| R05 | F03-AC1, CF-04, CF-08, F05-AC2, CF-12 |
| R06 | F03-AC1, CF-02, CF-08 |
| R07 | F03-AC3, F03-AC4, CF-08 |
| R08 | F03-AC1, F03-AC2, CF-08, CF-12 |
| R09 | F03-AC1, F03-AC5, CF-02 |
| R10 | F05-AC1, CF-09, CF-10 |
| R11 | F06-AC1, F06-AC2, CF-11, CF-12 |
| R12 | F05-AC2, CF-10 |
| R13 | F01-AC6, F02-AC5, CF-01, CF-09, CF-13, CF-14 |

## 9. Requisitos não funcionais

- Um comando sobe tudo a partir de clone limpo (Docker Compose); outro derruba; outro roda os gates.
- Modo padrão usa o gateway simulado com os tempos do brief, sem chave real. `GATEWAY_DELAY_SCALE` permite encurtar atrasos **só** em testes.
- Linux/macOS com Docker, Git e Node.js LTS.

## 10. Fora de escopo

- Deploy e ambientes além do local.
- Gateway de pagamento real, e-mail e notificações.
- App mobile e qualidade visual.
- Cadastro de organizador pelo produto.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência pelo participante.
- Atualização em tempo real (recarregar a página basta).
- Fusos horários múltiplos: o produto usa America/Sao_Paulo (−03:00).
- Recuperação de senha, edição de perfil, paginação.
