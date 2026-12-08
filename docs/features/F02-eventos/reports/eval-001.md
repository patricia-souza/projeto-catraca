# F02 — Relatório de avaliação 001
- Data: 2026-12-08T16:20:18-03:00
- Commit avaliado: a23f06c0b2203397e33bd2fd2950c065c6a2b80b
- Ferramenta: Claude Code (subagente avaliador, contexto separado do implementador)
- Modelo: Opus 5.5 (claude-opus-5-5)
- Veredito geral: APROVADO (13 de 13 itens)

Ambiente: clone limpo em `/tmp/claude-1000/s/678950022432/scratchpad/eval-f02`, checkout do commit acima. Antes de subir: portas 3000 e 55432 livres; nenhum container do projeto compose `catraca` (só `catraca-devtest-db-test-1`, porta 55433, do implementador, ignorado). `npm run up` → `catraca-db-1` e `catraca-app-1` Healthy.
Variáveis: `WEB=http://localhost:3000`, `FUT=2027-01-08T20:00`, `ONTEM=2026-12-07T20:00` (gerados com `TZ=America/Sao_Paulo date`). E1 = `evt_3bpig1czee`.
Logins (pré-requisito): A → `303 /org`, B → `303 /org`, P → `303 /`.
Nota: para conferir o cabeçalho `Location` literal, criei um segundo rascunho `E1x` (`evt_wtxxhdxnra`) com o mesmo corpo de C01: `HTTP/1.1 303 See Other` / `Location: /org/events/evt_wtxxhdxnra?created=1`.

## Itens

### C01 — Criar E1 nasce rascunho com página de gestão — APROVADO
Comando:
```bash
curl -s -b A.txt -o /dev/null -w '%{http_code} %{redirect_url}' -X POST --data-urlencode 'name=E1' --data-urlencode 'venue=Bar' -d "startsAt=$FUT&capacity=2&price=100,00" $WEB/org/events
curl -s -b A.txt -o c01.html -w '%{http_code}\n' "$WEB/org/events/$E1"; grep -o -E 'Rascunho|Publicado' c01.html
```
Saída (trecho):
```
303 http://localhost:3000/org/events/evt_3bpig1czee?created=1
200
Rascunho   (1 ocorrência; nenhuma de "Publicado"); <h1>E1</h1>
```

### C02 — Rascunho fora da vitrine e página pública 404 — APROVADO
Comando:
```bash
curl -s -o c02a.html -w '%{http_code}\n' $WEB/; grep -c -E '\bE1\b' c02a.html
curl -s -o c02b.html -w '%{http_code}\n' $WEB/events/$E1; grep -c -E '\bE1\b' c02b.html
```
Saída (trecho):
```
200
0
404
0
```

### C03 — Criar com data no passado — APROVADO
Comando:
```bash
curl -s -b A.txt $WEB/org | grep -o 'evt_[a-z0-9]*' | sort -u > before
curl -s -b A.txt -o c03.html -w '%{http_code}\n' -X POST --data-urlencode 'name=Passado' --data-urlencode 'venue=Bar' -d "startsAt=$ONTEM&capacity=2&price=100,00" $WEB/org/events; grep -o 'precisa estar no futuro' c03.html
curl -s -b A.txt $WEB/org | grep -o 'evt_[a-z0-9]*' | sort -u > after; diff before after && echo "sem evento novo"
```
Saída (trecho):
```
422
precisa estar no futuro
sem evento novo     ("Passado" não aparece em /org: 0 ocorrências)
```

### C04 — Campos inválidos rejeitados — APROVADO
Comando:
```bash
t(){ curl -s -b A.txt -o c04.html -w '%{http_code} ' -X POST "$@" $WEB/org/events; grep -o 'class="error"[^>]*>[^<]*' c04.html; }
t --data-urlencode name=X --data-urlencode venue=Bar -d "startsAt=$FUT&capacity=0&price=100,00"
t ... capacity=2.5 ... ; t ... price=0 ; t ... price=-10 ; t name= ... ; t venue= ...
```
Saída (trecho):
```
cap0         422 A lotação precisa ser um número inteiro maior ou igual a 1.
cap2.5       422 A lotação precisa ser um número inteiro maior ou igual a 1.
price0       422 O preço precisa ser um valor em reais maior que zero.
price-10     422 O preço precisa ser um valor em reais maior que zero.
nome-vazio   422 Informe o nome do evento.
local-vazio  422 Informe o local.
```
Observação (casos extras, fora do contrato):
- Também 422: nome só com espaços, preço `0,00`, `0,001`, `abc`, lotação `-1`, `1e3`, início vazio/`amanha`, início 1 min no passado, POST sem campos (todas as mensagens juntas).
- **500 "Erro interno"** com lotação `99999999999` e com preço `99999999999` (log: `value "99999999999" is out of range for type integer`). Nada é gravado, mas a validação deveria responder 422 com mensagem, não 500.
- `startsAt=2027-02-30T20:00` é **aceito** (303) e gravado como 02/03/2027 20:00 (data inexistente "rola" para março) — `evt_81lewrqgeg`. Deveria ser rejeitado como data inválida.

### C05 — Publicar E1 — APROVADO
Comando:
```bash
curl -s -b A.txt -o /dev/null -w '%{http_code} %{redirect_url}\n' -X POST $WEB/org/events/$E1/publish
curl -s -b A.txt $WEB/org/events/$E1 | grep -E 'Status'
curl -s -o c05a.html -w '%{http_code}\n' $WEB/; grep -oE '>E1<' c05a.html
curl -s -o c05b.html -w '%{http_code}\n' $WEB/events/$E1
```
Saída (trecho):
```
303 http://localhost:3000/org/events/evt_3bpig1czee?published=1
<p><strong>Status:</strong> <span data-status="published">Publicado</span></p>
200
>E1<        (e link /events/evt_3bpig1czee)
200
```
Observação: republicar é idempotente (303 de novo).

### C06 — Editar com data no passado — APROVADO
Comando:
```bash
curl -s -b A.txt -o c06.html -w '%{http_code}\n' -X POST --data-urlencode 'name=E1-mudado' --data-urlencode 'venue=Outro' -d "startsAt=$ONTEM&capacity=3&price=120,00" $WEB/org/events/$E1; grep -o 'precisa estar no futuro' c06.html
# antes/depois: diff das linhas Início/Local/Lotação/Preço + <h1>
```
Saída (trecho):
```
422
precisa estar no futuro
inalterado: <h1>E1 · Início: 08/01/2027 20:00 · Local: Bar · Lotação: 2 · Preço: R$ 100,00
```

### C07 — Editar nome e preço — APROVADO
Comando:
```bash
curl -s -b A.txt -o /dev/null -w '%{http_code} %{redirect_url}\n' -X POST --data-urlencode 'name=E1 Renomeado' --data-urlencode 'venue=Bar' -d "startsAt=$FUT&capacity=2&price=150,00" $WEB/org/events/$E1
curl -s -b A.txt -o c07.html -w '%{http_code}\n' $WEB/org/events/$E1; grep -oE '<h1>[^<]*|R\$ 150,00' c07.html
```
Saída (trecho):
```
303 http://localhost:3000/org/events/evt_3bpig1czee?saved=1
200
<h1>E1 Renomeado
R$ 150,00
```
Observação: vitrine pública também mostra `E1 Renomeado` e `R$ 150,00`; status segue `published`.

### C08 — B não vê E1 na lista — APROVADO
Comando:
```bash
curl -s -b B.txt -o c08.html -w '%{http_code}\n' $WEB/org; grep -cE 'E1|evt_3bpig1czee|evt_wtxxhdxnra|evt_81lewrqgeg' c08.html
```
Saída (trecho):
```
200
0        (página "Meus eventos" de B, sem nenhum evento de A)
```

### C09 — B na URL direta de E1 — APROVADO
Comando:
```bash
curl -s -b B.txt -o c09a.html -w 'GET %{http_code}\n' $WEB/org/events/$E1
curl -s -b B.txt -o c09b.html -w 'POST edit %{http_code}\n' -X POST --data-urlencode 'name=HACK B' --data-urlencode 'venue=X' -d "startsAt=$FUT&capacity=9&price=1,00" $WEB/org/events/$E1
curl -s -b B.txt -o c09c.html -w 'POST publish %{http_code}\n' -X POST $WEB/org/events/$E1/publish
grep -cE 'E1|Bar|150,00' c09{a,b,c}.html ; diff snapshot_A_antes snapshot_A_depois
```
Saída (trecho):
```
GET 404 / POST edit 404 / POST publish 404
c09a/b/c: 0 ocorrências; <h1>Evento não encontrado
E1 inalterado para A: <h1>E1 Renomeado · Publicado · 08/01/2027 20:00 · Bar · Lotação 2 · R$ 150,00
```
Observação: B publicando rascunho de A (`evt_wtxxhdxnra`) → 404 e ele continua fora da vitrine (`/events/evt_wtxxhdxnra` → 404); id inexistente → 404 (mesma resposta).

### C10 — Participante barrado — APROVADO
Comando:
```bash
curl -s -b P.txt -o c10a.html -w '%{http_code}\n' $WEB/org; grep -o 'Acesso negado' c10a.html; grep -c E1 c10a.html
curl -s -b P.txt -o c10b.html -w '%{http_code}\n' $WEB/org/events/$E1; grep -o 'Acesso negado' c10b.html; grep -c E1 c10b.html
```
Saída (trecho):
```
403 / Acesso negado / 0
403 / Acesso negado / 0
```
Observação: POST de publicar/editar como participante → 403.

### C11 — Visitante na URL direta — APROVADO
Comando:
```bash
curl -s -D - -o /dev/null $WEB/org/events/$E1 | grep -iE '^HTTP|^location'
curl -s -o c11.html -w '%{http_code}\n' -X POST $WEB/org/events/$E1/publish
```
Saída (trecho):
```
303  Location: /login?next=%2Forg%2Fevents%2Fevt_3bpig1czee
401  (corpo "Entre para continuar", sem o nome de E1)
```
Observação: visitante em POST editar e POST criar → 401.

### C12 — Login do organizador A — APROVADO
Comando:
```bash
curl -s -c A2.txt -b A2.txt -D - -o /dev/null -X POST -d 'email=org.a@catraca.dev&password=catraca123' $WEB/login | grep -iE '^HTTP|^location'
curl -s -b A2.txt -o c12.html -w '%{http_code}\n' $WEB/org; grep -o 'Meus eventos' c12.html
```
Saída (trecho):
```
HTTP/1.1 303 See Other
Location: /org
200
Meus eventos
```

### C13 — Gates — APROVADO
Comando:
```bash
npm run gates
```
Saída (trecho):
```
exit=0
 ✓ test/f02-events.test.ts > ... F02-AC1/AC3 ... ✓ F02-AC1 campos inválidos ... ✓ F02-AC2 ... ✓ F02-AC4 ... ✓ F02-AC5 / CF-01 ... ✓ CF-01 seed
 Test Files  3 passed (3)
      Tests  17 passed (17)
==> gates OK
```

## Mapeamento critério → veredito
| Critério | Itens | Veredito |
|---|---|---|
| F02-AC1 | C01, C04 | APROVADO (obs.: 500 em lotação/preço gigantes; 30/02 aceito) |
| F02-AC2 | C03, C06 | APROVADO |
| F02-AC3 | C02, C05 | APROVADO |
| F02-AC4 | C01, C05, C07 | APROVADO |
| F02-AC5 | C08, C09 | APROVADO |
| CF-01 (F01→F02) | C09, C10, C11, C12 | APROVADO |
| (regressão) | C13 | APROVADO |

## Encerramento
`npm run down` e `bash scripts/down.sh --purge` no clone: containers `catraca-*`, rede `catraca_default` e volume `catraca_dbdata` removidos; nenhum container/volume dos projetos `catraca` ou `catraca-gates` restante (só `catraca-devtest`, do implementador, intocado). Portas 3000/55432 livres. Clone apagado. A imagem Docker construída pelo `up` não foi removida.
