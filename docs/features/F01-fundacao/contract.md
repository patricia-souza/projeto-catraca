# F01 — Contrato de avaliação

## Pré-requisitos de ambiente
- Linux/macOS com Docker (Compose v2), Git, Node.js LTS, `curl`.
- Porta 3000 (produto) e 55432 (banco dos gates) livres.
- Partir de um clone limpo (`git clone <repo> /tmp/x && cd /tmp/x`) para C01.

Variáveis usadas abaixo: `WEB=http://localhost:3000`.

## Itens verificáveis

| ID | Verificação | Resultado esperado |
|---|---|---|
| C01 | Em clone limpo: `npm run up` | termina com código 0; `curl -s $WEB/health` → `{"ok":true}` |
| C02 | `curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -X POST -d 'email=org.a@catraca.dev&password=catraca123' $WEB/login` (idem org.b e participante) | `303` para as três contas da seed |
| C03 | `npm run down`; depois `curl -m 3 $WEB/health`; `docker ps --filter label=com.docker.compose.project=catraca -q` | curl falha (conexão recusada); `docker ps` vazio |
| C04 | `npm run up` de novo (com volume existente) e repetir C02 | sobe sem erro; seed roda de novo (log `seed OK`); logins 303 |
| C05 | `npm run gates` | termina com código 0, mostra testes vitest passando (inclui `test/f01-*.test.ts`) |
| C06 | Cadastro: `POST /signup` com `name`, `email` novo, `password` ≥ 6 (cookie jar) e depois `GET /` | 303; a home mostra o nome e o link "Meus ingressos" |
| C07 | `POST /signup` com e-mail já existente / e-mail inválido / senha curta | 422 com mensagem de erro, nenhuma conta criada |
| C08 | `POST /logout` com a sessão de C06, depois `GET /` | 303; home mostra "Entrar" (sessão encerrada) |
| C09 | `POST /signup` com `role=organizer` e depois `GET /org` com essa sessão | 403 "Acesso negado" (não existe cadastro de organizador) |
| C10 | `GET /org` sem cookie | 303 para `/login?next=%2Forg` |
| C11 | `GET /org` com sessão do participante da seed | 403 "Acesso negado" |
| C12 | `GET /org` com sessão do organizador A | 200 |
| C13 | Ler `AGENTS.md` e `CLAUDE.md` | AGENTS.md tem comandos up/down/gates, regras e mapa de artefatos; CLAUDE.md aponta para AGENTS.md |

## Mapeamento critério → itens

| Critério (PRD) | Itens |
|---|---|
| F01-AC1 | C01, C02 |
| F01-AC2 | C03, C04 |
| F01-AC3 | C05 |
| F01-AC4 | C06, C07, C08 |
| F01-AC5 | C02, C04, C09 |
| F01-AC6 | C10, C11, C12 |
| F01-AC7 | C13 |
