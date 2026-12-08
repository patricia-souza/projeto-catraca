# Catraca

Venda de ingressos para eventos pequenos (shows em bar, workshops, meetups), construída em modo agente a partir do brief da fundadora.

## Como rodar

Pré-requisitos: Linux ou macOS com Docker (Compose v2), Git e Node.js LTS.

| O quê | Comando |
|---|---|
| Subir tudo (Postgres + app, com migrações e seed) | `npm run up` |
| Derrubar tudo | `npm run down` (`bash scripts/down.sh --purge` apaga também os dados) |
| Gates (typecheck, build e testes automatizados) | `npm run gates` |

## Endereços

- Produto (`$WEB`): http://localhost:3000
- API de parceiros (`$API`): http://localhost:3000 (rotas em `/api/partner/...`)

## Credenciais

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `org.a@catraca.dev` | `catraca123` |
| Organizador B | `org.b@catraca.dev` | `catraca123` |
| Participante (seed) | `participante@catraca.dev` | `catraca123` |
| Chave de parceiro (`X-Api-Key`) | `pk_test_catraca_2026` | — |

## Mapa dos artefatos

Ver [AGENTS.md](AGENTS.md#mapa-dos-artefatos).
