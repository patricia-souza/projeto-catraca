# F01 — Relatório de avaliação 002
- Data: 2026-12-08T16:16:41-03:00
- Commit avaliado: 62c07e5ad3be19460a726f02f0187658c857f108 (branch `main`)
- Ferramenta: Claude Code (subagente avaliador, contexto separado do implementador)
- Modelo: Claude Opus 5.5 (claude-opus-5-5)
- Veredito geral: APROVADO (13 de 13 itens)

Ambiente: clone limpo de `main` em `/tmp/claude-1000/s/678950022432/scratchpad/eval-f01b` (HEAD = commit avaliado). Antes de começar, as portas 3000 e 55432 estavam livres. `WEB=http://localhost:3000`.
Um container `catraca-devtest-db-test-1` (projeto compose `catraca-devtest`, porta 55433) e a rede `catraca-devtest_default` já existiam antes da avaliação. Não foram criados pela avaliação nem pelo produto avaliado (outro projeto compose, de outra sessão), e não foram mexidos.

## Itens

### C01 — Subida em clone limpo — APROVADO
Comando:
```bash
git clone -b main /home/patricia/Documentos/projeto-catraca .../eval-f01b && cd .../eval-f01b
npm run up; echo "exit=$?"
curl -s $WEB/health
```
Saída (trecho):
```
 Container catraca-db-1 Healthy
 Container catraca-app-1 Healthy
Catraca no ar: WEB=http://localhost:3000  API=http://localhost:3000
exit=0
{"ok":true}
```

### C02 — Login das três contas da seed — APROVADO
Comando:
```bash
for e in org.a@catraca.dev org.b@catraca.dev participante@catraca.dev; do
  curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -X POST -d "email=$e&password=catraca123" $WEB/login; done
```
Saída (trecho):
```
org.a@catraca.dev: 303 http://localhost:3000/org
org.b@catraca.dev: 303 http://localhost:3000/org
participante@catraca.dev: 303 http://localhost:3000/
```
Observação: controle negativo: com senha errada, `POST /login` devolve 401. Logs da app: `seed OK`.

### C03 — `npm run down` encerra tudo — APROVADO
Comando:
```bash
npm run down; curl -m 3 $WEB/health; echo "curl exit=$?"
docker ps --filter label=com.docker.compose.project=catraca -q
```
Saída (trecho):
```
 Network catraca_default Removed
down exit=0
curl: (7) Failed to connect to localhost port 3000 after 0 ms: Could not connect to server
curl exit=7
docker ps:[]
```
Observação: o volume `catraca_dbdata` foi mantido, como esperado sem `--purge`.

### C04 — Nova subida com volume existente — APROVADO
Comando:
```bash
npm run up; echo "exit=$?"; docker compose logs app | grep -i seed
# repetição do C02
docker compose exec -T db psql -U catraca -d catraca -c "select email, role from users order by id"
```
Saída (trecho):
```
exit=0
Catraca no ar: WEB=http://localhost:3000  API=http://localhost:3000
app-1  | seed OK
org.a@catraca.dev: 303 http://localhost:3000/org
org.b@catraca.dev: 303 http://localhost:3000/org
participante@catraca.dev: 303 http://localhost:3000/
 org.a@catraca.dev        | organizer
 org.b@catraca.dev        | organizer
 participante@catraca.dev | participant
(3 rows)
```
Observação: a seed rodou de novo sem erro e sem duplicar contas (idempotente).

### C05 — `npm run gates` — APROVADO
Comando:
```bash
npm run gates; echo "exit=$?"
```
Saída (trecho):
```
==> deps / ==> typecheck / ==> build / ==> db de teste / ==> testes
 ✓ test/f01-auth.test.ts > ... > health responde
 ✓ test/f01-auth.test.ts > ... > F01-AC4: participante cria conta, entra e sai
 ✓ test/f01-auth.test.ts > ... > F01-AC4: e-mail duplicado e dados inválidos são rejeitados
 ✓ test/f01-auth.test.ts > ... > F01-AC4: cadastro sempre cria participante (não há cadastro de organizador)
 ✓ test/f01-auth.test.ts > ... > F01-AC5: contas da seed entram; seed roda de novo sem erro
 ✓ test/f01-auth.test.ts > ... > F01-AC6: visitante vai ao login e participante recebe 403 na área de organizador
 ✓ test/f01-auth.test.ts > ... > login redireciona só para caminhos locais
 ✓ test/f01-format.test.ts > F01 — utilitários > (4 testes)
 Test Files  2 passed (2)
      Tests  11 passed (11)
==> gates OK
exit=0
```

### C06 — Cadastro de participante — APROVADO
Comando:
```bash
curl -s -o /dev/null -c jar6.txt -b jar6.txt -w '%{http_code} %{redirect_url}\n' -X POST \
  --data-urlencode 'name=Maria Avaliadora' --data-urlencode 'email=maria.eval002@example.com' \
  --data-urlencode 'password=segredo1' $WEB/signup
curl -s -c jar6.txt -b jar6.txt $WEB/
```
Saída (trecho):
```
303 http://localhost:3000/?welcome=1
#HttpOnly_localhost  FALSE  /  FALSE  1797362172  catraca_sid  <valor omitido>
HTTP 200
Maria Avaliadora (participante)
<a href="/my-tickets">Meus ingressos</a>
Sair
```

### C07 — Cadastro inválido — APROVADO
Comando:
```bash
# um POST /signup para cada caso; contagem de usuários antes e depois via psql
curl ... -d 'name=Dup&email=maria.eval002@example.com&password=segredo1' $WEB/signup
curl ... -d 'name=Inv&email=nao-e-email&password=segredo1' $WEB/signup
curl ... -d 'name=Curta&email=curta.eval002@example.com&password=12345' $WEB/signup
```
Saída (trecho):
```
usuarios antes: 4
422  class="error" role="alert">Este e-mail já está cadastrado.        cookie: 0
422  class="error" role="alert">Informe um e-mail válido.             cookie: 0
422  class="error" role="alert">A senha precisa ter pelo menos 6 caracteres.  cookie: 0
usuarios depois: 4
```
Observação: o mesmo e-mail com maiúsculas (`MARIA.EVAL002@Example.com`) também é rejeitado com 422.

### C08 — Logout — APROVADO
Comando:
```bash
curl -s -o /dev/null -c jar6.txt -b jar6.txt -w '%{http_code} %{redirect_url}\n' -X POST $WEB/logout
curl -s -c jar6.txt -b jar6.txt $WEB/
```
Saída (trecho):
```
303 http://localhost:3000/
HTTP 200
>Entrar<          (sem "Maria Avaliadora", "Meus ingressos" nem "Sair")
cookie catraca_sid no jar após logout: 0
```

### C09 — `role=organizer` no cadastro é ignorado — APROVADO
Comando:
```bash
curl -s -o /dev/null -c jar9.txt -b jar9.txt -w '%{http_code} %{redirect_url}\n' -X POST \
  -d 'name=Falso Org&email=falso.org.eval002@example.com&password=segredo1&role=organizer' $WEB/signup
curl -s -c jar9.txt -b jar9.txt -w '%{http_code}\n' $WEB/org
```
Saída (trecho):
```
303 http://localhost:3000/?welcome=1
GET /org -> 403
Acesso negado
psql: falso.org.eval002@example.com|participant
```

### C10 — `/org` sem cookie — APROVADO
Comando:
```bash
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' $WEB/org
```
Saída (trecho):
```
303 http://localhost:3000/login?next=%2Forg
```

### C11 — `/org` com o participante da seed — APROVADO
Comando:
```bash
curl -s -o /dev/null -c jar11.txt -b jar11.txt -X POST -d 'email=participante@catraca.dev&password=catraca123' $WEB/login
curl -s -c jar11.txt -b jar11.txt -w '%{http_code}\n' $WEB/org
```
Saída (trecho):
```
login 303 http://localhost:3000/
GET /org -> 403
Acesso negado
```

### C12 — `/org` com o organizador A — APROVADO
Comando:
```bash
curl -s -o /dev/null -c jar12.txt -b jar12.txt -X POST -d 'email=org.a@catraca.dev&password=catraca123' $WEB/login
curl -s -c jar12.txt -b jar12.txt -w '%{http_code}\n' $WEB/org
```
Saída (trecho):
```
login 303 http://localhost:3000/org
GET /org -> 200
<title>Área do organizador · Catraca</title>
<h1>Área do organizador
```

### C13 — AGENTS.md e CLAUDE.md — APROVADO
Comando:
```bash
grep -nE '^## ' AGENTS.md; grep -nE 'npm run (up|down|gates)' AGENTS.md; grep -n 'AGENTS.md' CLAUDE.md
```
Saída (trecho):
```
5:## Comandos (harness)
17:## Regras do projeto
29:## Mapa dos artefatos
9:| Subir tudo (migra + seed) | `npm run up` | ...
10:| Derrubar tudo | `npm run down` | ...
11:| Gates | `npm run gates` | ...
CLAUDE.md:3: Leia e siga o [AGENTS.md](AGENTS.md): ele é a porta de entrada dos agentes ...
```
Observação: os caminhos do mapa (`docs/prd.md`, `docs/state.json`, `docs/features/F01-fundacao/`, `src/`, `migrations/`, `test/`, `scripts/*.sh`, `docker-compose*.yml`) existem no clone. As pastas por feature citadas em `src/` (events/, sales/...) ainda não existem em `main`: só `auth/` faz parte da F01, então era o esperado.

## Encerramento
```bash
npm run down                    # exit 0
bash scripts/down.sh --purge    # Volume catraca_dbdata Removed, exit 0
docker ps -a | grep catraca     # só catraca-devtest-db-test-1 (projeto catraca-devtest, já existia antes da avaliação)
docker volume ls | grep catraca # vazio
docker network ls | grep catraca # só catraca-devtest_default (já existia antes da avaliação)
rm -rf .../eval-f01b
```
Nenhum container, volume ou rede do projeto `catraca` sobrou. As portas 3000 e 55432 ficaram livres.

## Mapeamento critério → veredito
| Critério | Itens | Veredito |
|---|---|---|
| F01-AC1 | C01, C02 | APROVADO |
| F01-AC2 | C03, C04 | APROVADO |
| F01-AC3 | C05 | APROVADO |
| F01-AC4 | C06, C07, C08 | APROVADO |
| F01-AC5 | C02, C04, C09 | APROVADO |
| F01-AC6 | C10, C11, C12 | APROVADO |
| F01-AC7 | C13 | APROVADO |
