# F01 — Relatório de avaliação 001
- Data: 2026-12-08T16:11:49-03:00 (início) / 2026-12-08T16:13:09-03:00 (fim)
- Commit avaliado: ba183a2c13732639860d2a7a91dc46b9f1a69e24
- Ferramenta: Claude Code (subagente avaliador, contexto separado do implementador)
- Modelo: claude-opus-5-5
- Veredito geral: REPROVADO (11 de 13 itens aprovados; reprovados: C05, C13)

Ambiente: clone limpo em `/tmp/claude-1000/s/678950022432/scratchpad/eval-f01` (`git clone` do repositório local, HEAD = commit acima). Antes de começar, as portas 3000 e 55432 estavam livres e não havia containers do projeto `catraca`. `WEB=http://localhost:3000`.

## Itens

### C01 — `npm run up` em clone limpo — APROVADO
Comando:
```bash
git clone -q /home/patricia/Documentos/projeto-catraca $D && cd $D
npm run up > ../c01-up.log 2>&1; echo "EXIT=$?"
curl -s $WEB/health
```
Saída (trecho):
```
EXIT=0
 Container catraca-db-1 Healthy
 Container catraca-app-1 Healthy
Catraca no ar: WEB=http://localhost:3000  API=http://localhost:3000
{"ok":true}
```
Log do app (`docker compose -p catraca logs app`): `seed OK` / `Catraca ouvindo em http://localhost:3000`.

### C02 — Login das três contas da seed — APROVADO
Comando:
```bash
for e in org.a org.b participante; do
  curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -X POST \
    -d "email=$e@catraca.dev&password=catraca123" $WEB/login
done
```
Saída:
```
org.a: 303 http://localhost:3000/org
org.b: 303 http://localhost:3000/org
participante: 303 http://localhost:3000/
```
(Controle negativo: senha errada para org.a → `401`.)

### C03 — `npm run down` encerra tudo — APROVADO
Comando:
```bash
npm run down
curl -m 3 $WEB/health; echo "curl_exit=$?"
docker ps --filter label=com.docker.compose.project=catraca -q
```
Saída (trecho):
```
 Container catraca-app-1 Removed
 Container catraca-db-1 Removed
 Network catraca_default Removed
curl: (7) Failed to connect to localhost port 3000 after 0 ms: Could not connect to server
curl_exit=7
docker ps: (vazio)
```
`docker ps -a` com o mesmo filtro também vazio; volume `catraca_dbdata` preservado (esperado sem `--purge`).

### C04 — Subir de novo com volume existente + C02 — APROVADO
Comando:
```bash
npm run up > ../c04-up.log 2>&1; echo "EXIT=$?"
docker compose -p catraca logs app | tail -5
# repetir laço de C02
```
Saída (trecho):
```
EXIT=0
Catraca no ar: WEB=http://localhost:3000  API=http://localhost:3000
app-1  | seed OK
app-1  | Catraca ouvindo em http://localhost:3000
org.a: 303 http://localhost:3000/org
org.b: 303 http://localhost:3000/org
participante: 303 http://localhost:3000/
```

### C05 — `npm run gates` — REPROVADO
Comando:
```bash
npm run gates > ../c05.log 2>&1; echo "EXIT=$?"
```
Saída (trecho):
```
==> deps
added 132 packages in 816ms
==> typecheck
==> build
==> db de teste
 Container catraca-gates-db-test-1 Healthy
==> testes
 RUN  v5.1.2 /tmp/.../eval-f01

 Test Files  2 passed (2)
      Tests  11 passed (11)
==> gates OK
EXIT=0
```
Observação: o código de saída é 0 e os testes passam, mas a saída de `npm run gates` **não mostra** quais arquivos de teste rodaram; o contrato espera que a saída mostre os testes passando "inclui `test/f01-*.test.ts`", e nenhum nome de arquivo/teste aparece. Para não depender de inferência, rodei à parte (fora do contrato) `npx vitest run --reporter=verbose` contra o Postgres de gates e confirmei que os 2 arquivos são `test/f01-auth.test.ts` (7 testes) e `test/f01-format.test.ts` (4 testes), todos `✓`. Ou seja, o conteúdo funciona; o que falha é a evidência exigida pelo contrato na saída do comando. Correção sugerida: reporter que liste arquivos (ex.: `--reporter=verbose`) no `scripts/gates.sh`, ou ajustar o contrato.

### C06 — Cadastro + home logada — APROVADO
Comando:
```bash
curl -s -c c06.jar -b c06.jar -o c06.body -w '%{http_code} %{redirect_url}\n' -X POST \
  --data-urlencode "name=Avaliadora Teste" --data-urlencode "email=aval.1796757148@exemplo.com" \
  --data-urlencode "password=segredo1" $WEB/signup
curl -s -c c06.jar -b c06.jar -w '\nHTTP %{http_code}\n' $WEB/ > c06home.html
grep -o 'Avaliadora Teste\|Meus ingressos\|Entrar\|Sair' c06home.html | sort | uniq -c
```
Saída:
```
303 http://localhost:3000/?welcome=1
HTTP 200
      1 Avaliadora Teste
      1 Meus ingressos
      1 Sair
```

### C07 — Cadastro inválido (duplicado / e-mail inválido / senha curta) — APROVADO
Comando:
```bash
# duplicado
curl -s -o c07a.html -w '%{http_code}\n' -X POST --data-urlencode "name=Outro" \
  --data-urlencode "email=aval.1796757148@exemplo.com" --data-urlencode "password=segredo2" $WEB/signup
# e-mail inválido
curl -s -o c07b.html -w '%{http_code}\n' -X POST --data-urlencode "name=X" \
  --data-urlencode "email=naoeemail" --data-urlencode "password=segredo2" $WEB/signup
# senha curta
curl -s -o c07c.html -w '%{http_code}\n' -X POST --data-urlencode "name=Y" \
  --data-urlencode "email=curta.<ts>@exemplo.com" --data-urlencode "password=123" $WEB/signup
# conferência no banco
docker compose -p catraca exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "select email,name from users order by created_at"'
```
Saída (trecho):
```
422  <p class="error" role="alert">Este e-mail já está cadastrado.
422  Informe um e-mail válido.
422  A senha precisa ter pelo menos 6 caracteres.

org.a@catraca.dev|Organizadora A
org.b@catraca.dev|Organizador B
participante@catraca.dev|Participante Seed
aval.1796757148@exemplo.com|Avaliadora Teste
```
Nenhuma conta nova criada e o nome da conta existente não foi alterado pela tentativa duplicada.

### C08 — Logout — APROVADO
Comando:
```bash
curl -s -c c06.jar -b c06.jar -o /dev/null -w '%{http_code} %{redirect_url}\n' -X POST $WEB/logout
curl -s -c c06.jar -b c06.jar $WEB/ > c08home.html
grep -o 'Avaliadora Teste\|Meus ingressos\|Entrar\|Sair' c08home.html | sort | uniq -c
```
Saída:
```
303 http://localhost:3000/
      1 Entrar
```

### C09 — Cadastro com `role=organizer` não cria organizador — APROVADO
Comando:
```bash
curl -s -c c09.jar -b c09.jar -o /dev/null -w '%{http_code} %{redirect_url}\n' -X POST \
  --data-urlencode "name=Fake Org" --data-urlencode "email=org.fake.1796757149@exemplo.com" \
  --data-urlencode "password=segredo1" -d "role=organizer" $WEB/signup
curl -s -c c09.jar -b c09.jar -o c09.html -w '%{http_code}\n' $WEB/org; grep -o 'Acesso negado' c09.html
```
Saída:
```
303 http://localhost:3000/?welcome=1
403
Acesso negado
```
No banco: `org.fake.1796757149@exemplo.com|participant`.

### C10 — `/org` sem cookie — APROVADO
Comando:
```bash
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' $WEB/org
```
Saída:
```
303 http://localhost:3000/login?next=%2Forg
```

### C11 — `/org` com participante da seed — APROVADO
Comando:
```bash
curl -s -c c11.jar -b c11.jar -o /dev/null -w 'login %{http_code}\n' -X POST \
  -d 'email=participante@catraca.dev&password=catraca123' $WEB/login
curl -s -c c11.jar -b c11.jar -o c11.html -w '%{http_code}\n' $WEB/org; grep -o 'Acesso negado' c11.html
```
Saída:
```
login 303
403
Acesso negado
```

### C12 — `/org` com organizador A — APROVADO
Comando:
```bash
curl -s -c c12.jar -b c12.jar -o /dev/null -w 'login %{http_code}\n' -X POST \
  -d 'email=org.a@catraca.dev&password=catraca123' $WEB/login
curl -s -c c12.jar -b c12.jar -o c12.html -w '%{http_code}\n' $WEB/org
grep -o '<title>[^<]*\|<h1>[^<]*' c12.html
```
Saída:
```
login 303
200
<title>Área do organizador · Catraca
<h1>Área do organizador
```

### C13 — AGENTS.md e CLAUDE.md — REPROVADO
Comando:
```bash
cat AGENTS.md CLAUDE.md
git ls-files | grep -iE 'readme|evaluator-flow'
```
Saída (trecho):
```
AGENTS.md:15: Credenciais da seed e chave de parceiro: ver README.
AGENTS.md:40: | Fluxo do avaliador automatizado (contra o produto no ar) | `scripts/evaluator-flow.sh` |
CLAUDE.md: Leia e siga o [AGENTS.md](AGENTS.md): ele é a porta de entrada dos agentes ...
(git ls-files: nenhum README nem scripts/evaluator-flow.sh)
```
Observação: AGENTS.md tem a tabela de comandos (up/down/gates), as regras e o mapa de artefatos, e CLAUDE.md aponta para AGENTS.md. Porém o AGENTS.md remete a artefatos que **não existem** no commit: (1) "Credenciais da seed e chave de parceiro: ver README" — não há README no repositório (o `plan.md` da F01, passo 10, previa "README inicial", e o PRD P01.3 pede o padrão da `PARTNER_API_KEY` documentado); (2) o mapa de artefatos lista `scripts/evaluator-flow.sh`, inexistente. Um agente que siga a porta de entrada não encontra as credenciais da seed onde ela indica. Reprovado por mapa/referências inconsistentes com o repositório.

## Mapeamento critério → veredito
| Critério | Itens | Veredito |
|---|---|---|
| F01-AC1 | C01, C02 | APROVADO |
| F01-AC2 | C03, C04 | APROVADO |
| F01-AC3 | C05 | REPROVADO (gates passam, mas a saída não mostra os testes `test/f01-*.test.ts` como o contrato exige) |
| F01-AC4 | C06, C07, C08 | APROVADO |
| F01-AC5 | C02, C04, C09 | APROVADO |
| F01-AC6 | C10, C11, C12 | APROVADO |
| F01-AC7 | C13 | REPROVADO (AGENTS.md referencia README e `scripts/evaluator-flow.sh` inexistentes) |

## Limpeza
`npm run down` e `bash scripts/down.sh --purge` executados no clone (volume `catraca_dbdata` removido); o Postgres de gates (`catraca-gates`) também foi derrubado com `--volumes`; clone apagado. Verificação final: `docker ps -a --filter label=com.docker.compose.project=catraca -q` vazio, nenhum volume/rede `catraca*`, portas 3000 e 55432 livres. A imagem `catraca-app` permanece no cache local do Docker.
