# Catraca

Venda de ingressos para eventos pequenos (shows em bar, workshops, meetups), construída **em modo agente** a partir do brief da fundadora: PRD com features conectadas, spec/plano/contrato por feature, implementação por agentes (uma wave em paralelo, integrada por PRs) e avaliação de cada feature por um agente separado do implementador.

## Como rodar

**Pré-requisitos:** Linux ou macOS com Docker (Compose v2), Git e Node.js LTS. Nada mais: Postgres e app rodam em containers.

| O quê | Comando |
|---|---|
| Subir tudo a partir de um clone limpo (Postgres + app, migrações e seed automáticas) | `npm run up` |
| Derrubar tudo que a subida iniciou | `npm run down` (`bash scripts/down.sh --purge` apaga também o volume do banco) |
| Gates: `npm ci`, typecheck, build e testes automatizados (vitest, Postgres efêmero na porta 55432) | `npm run gates` |
| Fluxo do avaliador automatizado (passos 2–16 do brief, tempos reais do gateway, ~3 min) | `npm run up && bash scripts/evaluator-flow.sh` |

O modo padrão usa o **gateway de pagamento simulado** com os tempos do brief, sem nenhuma chave real. Para rodar mais de uma instância ao mesmo tempo: `CATRACA_PROJECT=outro CATRACA_PORT=3101 CATRACA_TEST_DB_PORT=55501 npm run up` (idem `down`/`gates`).

## Endereços

| | Endereço |
|---|---|
| Produto (`$WEB`) | http://localhost:3000 |
| API de parceiros (`$API`) | http://localhost:3000 (rotas em `/api/partner/...`) |

## Credenciais

Criadas pela seed (idempotente, roda em toda subida):

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `org.a@catraca.dev` | `catraca123` |
| Organizador B | `org.b@catraca.dev` | `catraca123` |
| Participante (seed) | `participante@catraca.dev` | `catraca123` |
| Chave de parceiro (`X-Api-Key`) | `pk_test_catraca_2026` | — |

## Mapa dos artefatos

| Artefato | Onde |
|---|---|
| PRD (features, provê/consome, grafo, waves, critérios por feature e cross-feature, rastreio R01–R13, fora de escopo) | [`docs/prd.md`](docs/prd.md) |
| F01 — Fundação, harness e contas | [`docs/features/F01-fundacao/`](docs/features/F01-fundacao/) |
| F02 — Gestão de eventos | [`docs/features/F02-eventos/`](docs/features/F02-eventos/) |
| F03 — Vendas, vagas e pagamento | [`docs/features/F03-vendas/`](docs/features/F03-vendas/) |
| F04 — API de parceiros | [`docs/features/F04-api-parceiros/`](docs/features/F04-api-parceiros/) |
| F05 — Check-in e painel | [`docs/features/F05-checkin-painel/`](docs/features/F05-checkin-painel/) |
| F06 — Cancelamento de evento | [`docs/features/F06-cancelamento/`](docs/features/F06-cancelamento/) |
| Arquivo de estado (status e relatório mais recente por feature) | [`docs/state.json`](docs/state.json) |
| Porta de entrada dos agentes (comandos, regras, mapa) | [`AGENTS.md`](AGENTS.md) (o [`CLAUDE.md`](CLAUDE.md) aponta para ele) |

Cada pasta de feature tem `spec.md`, `plan.md`, `contract.md` e `reports/eval-NNN.md` (relatórios de avaliação, nunca editados depois do commit; reprovação gera correção e relatório novo).

**Waves:** W1 = F01 · W2 = F02 · W3 = F03 · **W4 = F04, F05, F06 em paralelo**.

**PRs da wave paralela (W4)** — implementadas ao mesmo tempo por três agentes, cada uma na sua worktree/branch, e integradas à `main` por PR (com resolução de conflito em `src/features.ts`):

| Feature | PR | 1º commit | Último commit da feature |
|---|---|---|---|
| F04 — API de parceiros | [#2](https://github.com/patricia-souza/projeto-catraca/pull/2) | 16:26:26 | 16:28:01 |
| F05 — Check-in e painel | [#1](https://github.com/patricia-souza/projeto-catraca/pull/1) | 16:26:28 | 16:27:51 |
| F06 — Cancelamento | [#3](https://github.com/patricia-souza/projeto-catraca/pull/3) | 16:26:22 | 16:28:41 |

(horários de 08/12/2026, −03:00: o primeiro commit de cada PR é anterior ao último commit dos outros.)

## Decisões

### Stack e por quê
- **Node.js 24 + TypeScript + Express 5**, HTML renderizado no servidor com um template literal que escapa por padrão (`src/web/html.ts`). Sem build de front nem JS no cliente: o brief não avalia design, e páginas server-side são verificáveis com `curl`, o que facilita contratos e avaliadores.
- **PostgreSQL 16**: as regras que atravessam features (lotação sob concorrência, transições de status) ficam no banco, com transações e locks de linha — é onde a primeira tentativa quebrou.
- **Docker Compose** para tudo: a máquina do avaliador só tem Docker, Git e Node; `npm run up` constrói a imagem, sobe Postgres e app, aplica migrações e roda a seed.
- **Vitest** contra um Postgres real e efêmero nos gates (o comportamento concorrente só se prova num banco de verdade).

### Como R07 foi garantida sob concorrência
Toda compra (vitrine e API) passa por um único serviço, `purchaseTicket` (`src/sales/purchase.ts`), que numa transação faz `SELECT … FROM events WHERE id = $1 FOR UPDATE`. Esse lock de linha serializa tudo que muda as vagas do mesmo evento — compras, edição de lotação (R03) e cancelamento (R11). Dentro dele, "contar pendentes + confirmados → comparar com a lotação → inserir o ingresso" é atômico, então as vagas ocupadas nunca passam da lotação. Recusas do gateway liberam vaga fora do lock; no pior caso uma compra concorrente ainda vê a vaga ocupada e recebe `sold_out` — erro seguro, nunca venda a mais.
**Prova:** testes nos gates com 30 compras simultâneas em lotação 5, 5 rodadas pelo serviço (`test/f03-sales.test.ts`) e 3 rodadas por HTTP (`test/f04-partner.test.ts`); a rajada exata do brief (`xargs -P 30`) no `scripts/evaluator-flow.sh`; e os avaliadores repetiram rajadas pela vitrine e pela API em eventos novos.

### Como a resposta assíncrona do gateway foi implementada
Na compra, o gateway simulado (`src/sales/gateway.ts`) decide pelo final do cartão e sorteia o atraso dentro da faixa do brief; a resposta é **persistida** em `payment_responses` com `respond_at` e a compra responde na hora com o ingresso `pending`. Um worker no processo da app (`src/sales/worker.ts`, laço a cada 250 ms) entrega as respostas vencidas, cada uma numa transação curta: `UPDATE tickets SET status = confirmed|declined WHERE id = … AND status = 'pending'`. Como só muda ingresso **ainda pendente**, uma resposta que chega depois do cancelamento não altera nada (R11). O cancelamento troca confirmados → estornados e pendentes → cancelados num **único** `UPDATE` (o teste de corrida da F06 mostrou que dois UPDATEs deixavam o worker confirmar um pendente entre eles). As respostas sobrevivem a reinício porque estão no banco. `GATEWAY_DELAY_SCALE` encurta os atrasos **só nos testes**; o modo padrão usa escala 1.

### Como a avaliação foi isolada do implementador
- Cada feature tem um `contract.md` escrito antes da implementação, com pré-requisitos, itens verificáveis por comando e o mapeamento critério → itens.
- A avaliação é feita por um **subagente novo do Claude Code, de contexto vazio**, que não participou da implementação. Ele recebe só o commit a avaliar e o caminho do contrato, faz um **clone limpo**, sobe o produto com `npm run up` (em projeto compose e portas isoladas quando havia avaliações em paralelo), executa os itens e registra veredito e evidência (comando + saída) de cada um. Ele não altera o repositório: escreve o relatório fora dele, e o relatório é commitado sem edição.
- Reprovação → correção → **novo** relatório (ex.: F01 `eval-001` reprovado em 2 itens, `eval-002` aprovado). Defeitos que o avaliador achou fora do contrato também viraram correção e novos itens (F02 C14–C15, `eval-002`).
- As features da W4 foram avaliadas na `main` já integrada; por fim, o fluxo inteiro do avaliador roda contra a `main` a partir de um clone limpo.
