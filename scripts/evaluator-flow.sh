#!/usr/bin/env bash
# Fluxo do avaliador (passos 2–16 do brief) automatizado contra o produto no ar.
# Uso: npm run up && bash scripts/evaluator-flow.sh
# Variáveis: WEB, API (padrão http://localhost:3000), KEY (padrão pk_test_catraca_2026).
# Usa tempos REAIS do gateway: leva ~2–3 minutos.
set -uo pipefail

WEB="${WEB:-http://localhost:3000}"
API="${API:-$WEB}"
KEY="${KEY:-pk_test_catraca_2026}"
PASS_SEED="catraca123"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
FAILS=0
STEP=""

step() { STEP="$1"; echo; echo "== $1"; }
ok() { echo "  ok   $*"; }
fail() { echo "  FALHA [$STEP] $*"; FAILS=$((FAILS + 1)); }
check() { # check <descrição> <esperado> <obtido>
  if [[ "$2" == "$3" ]]; then ok "$1 ($3)"; else fail "$1: esperado '$2', obtido '$3'"; fi
}
contains() { # contains <descrição> <arquivo> <texto>
  if grep -qF -- "$3" "$2"; then ok "$1"; else fail "$1: não contém '$3'"; fi
}
not_contains() {
  if grep -qF -- "$3" "$2"; then fail "$1: contém '$3'"; else ok "$1"; fi
}
json() { # json <arquivo> <expr JS sobre d>
  node -e "const d=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));const v=($2);console.log(typeof v==='object'?JSON.stringify(v):v)" "$1"
}
date_offset() { # date_offset <dias> → AAAA-MM-DDTHH:MM em −03:00
  node -e "const d=new Date(Date.now()+Number(process.argv[1])*864e5-3*36e5);console.log(d.toISOString().slice(0,16))" "$1"
}
login() { # login <jar> <email> [senha]
  curl -s -c "$TMP/$1" -b "$TMP/$1" -o /dev/null -w '%{http_code}' -X POST \
    --data-urlencode "email=$2" --data-urlencode "password=${3:-$PASS_SEED}" "$WEB/login"
}
get() { # get <jar|-> <path> <saida> → status
  local jar=(); [[ "$1" != "-" ]] && jar=(-b "$TMP/$1" -c "$TMP/$1")
  curl -s "${jar[@]}" -o "$3" -w '%{http_code}' "$WEB$2"
}
post() { # post <jar|-> <path> <saida> [campos curl...] → status
  local jar=(); [[ "$1" != "-" ]] && jar=(-b "$TMP/$1" -c "$TMP/$1")
  local path="$2" out="$3"; shift 3
  curl -s "${jar[@]}" -o "$out" -w '%{http_code}' -X POST "$@" "$WEB$path"
}
create_event() { # create_event <jar> <nome> <lotação> <preço> [dias] → id
  local loc
  loc=$(curl -s -b "$TMP/$1" -o /dev/null -w '%{redirect_url}' -X POST \
    --data-urlencode "name=$2" --data-urlencode "venue=Porão" \
    --data-urlencode "startsAt=$(date_offset "${5:-30}")" \
    --data-urlencode "capacity=$3" --data-urlencode "price=$4" "$WEB/org/events")
  echo "$loc" | sed -E 's#.*/org/events/([^?]+).*#\1#'
}
publish() { post "$1" "/org/events/$2/publish" /dev/null; }
api() { # api <método> <path> <saida> [corpo] → status
  if [[ -n "${4:-}" ]]; then
    curl -s -o "$3" -w '%{http_code}' -X "$1" -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d "$4" "$API$2"
  else
    curl -s -o "$3" -w '%{http_code}' -X "$1" -H "X-Api-Key: $KEY" "$API$2"
  fi
}
buy_api() { # buy_api <evento> <cartão> <email> <saida> → status
  api POST "/api/partner/events/$1/purchases" "$4" "{\"buyerEmail\":\"$3\",\"cardNumber\":\"$2\"}"
}
ticket_status() { api GET "/api/partner/tickets/$1" "$TMP/t.json" >/dev/null; json "$TMP/t.json" 'd.status'; }
wait_ticket() { # wait_ticket <id> <status> <segundos>
  local end=$((SECONDS + $3)) s
  while (( SECONDS <= end )); do s=$(ticket_status "$1"); [[ "$s" == "$2" ]] && { echo "$s"; return; }; sleep 0.5; done
  ticket_status "$1"
}
metric() { # metric <arquivo html> <data-metric>
  grep -oE "data-metric=\"$2\"[^>]*>[^<]*" "$1" | head -1 | sed -E 's/.*>//' | sed -E 's/^[[:space:]]+|[[:space:]]+$//g'
}
panel() { # panel <jar> <evento> → "confirmed pending checkins available revenue refunded"
  get "$1" "/org/events/$2" "$TMP/panel.html" >/dev/null
  echo "$(metric "$TMP/panel.html" confirmed)|$(metric "$TMP/panel.html" pending)|$(metric "$TMP/panel.html" checkins)|$(metric "$TMP/panel.html" available)|$(metric "$TMP/panel.html" revenue)|$(metric "$TMP/panel.html" refunded)"
}
checkin() { # checkin <jar> <evento> <código> → mensagem
  post "$1" "/org/events/$2/checkin" "$TMP/ci.html" --data-urlencode "code=$3" >/dev/null
  grep -oE 'data-checkin-result[^>]*>[^<]*' "$TMP/ci.html" | head -1 | sed -E 's/.*>//'
}
in_api_list() { api GET /api/partner/events "$TMP/list.json" >/dev/null; json "$TMP/list.json" "d.some(e=>e.id==='$1')"; }

echo "Fluxo do avaliador contra WEB=$WEB API=$API"
check "produto no ar" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$WEB/health")"
check "login organizador A" 303 "$(login A org.a@catraca.dev)"
check "login organizador B" 303 "$(login B org.b@catraca.dev)"
check "login participante seed" 303 "$(login PS participante@catraca.dev)"

step "2. E1 em rascunho fora da vitrine e da API"
E1=$(create_event A "Jazz no Porão $RANDOM" 2 "100,00")
E1_NAME=$(get A "/org/events/$E1" "$TMP/e1.html" >/dev/null; grep -oE '<h1>[^<]*' "$TMP/e1.html" | sed 's/<h1>//')
echo "  E1=$E1 ($E1_NAME)"
get - / "$TMP/home.html" >/dev/null
not_contains "vitrine sem E1" "$TMP/home.html" "$E1"
check "API sem E1" false "$(in_api_list "$E1")"

step "3. Data de ontem rejeitada"
check "criação com data de ontem" 422 "$(post A /org/events /dev/null --data-urlencode name=Ontem --data-urlencode venue=X --data-urlencode "startsAt=$(date_offset -1)" -d capacity=2 -d price=10)"

step "4. Publicar E1"
check "publicar" 303 "$(publish A "$E1")"
get - / "$TMP/home.html" >/dev/null
contains "vitrine com E1" "$TMP/home.html" "$E1"
in_api_list "$E1" >/dev/null
check "API availableSeats" 2 "$(json "$TMP/list.json" "d.find(e=>e.id==='$E1').availableSeats")"
check "API priceCents" 10000 "$(json "$TMP/list.json" "d.find(e=>e.id==='$E1').priceCents")"

step "5. Participante novo compra na vitrine (0001)"
PEMAIL="flow.$(date +%s).$RANDOM@example.com"
check "cadastro" 303 "$(post P /signup /dev/null --data-urlencode "name=Pessoa Fluxo" --data-urlencode "email=$PEMAIL" -d password=segredo1)"
check "compra vitrine" 303 "$(post P "/events/$E1/purchase" /dev/null -d cardNumber=4000000000000001)"
T5S=$SECONDS
get P /my-tickets "$TMP/my.html" >/dev/null
contains "Meus ingressos: pendente" "$TMP/my.html" "pendente"
contains "Meus ingressos: evento" "$TMP/my.html" "$E1_NAME"
C1=$(grep -oE 'data-code="[A-Z0-9]+"' "$TMP/my.html" | head -1 | sed -E 's/.*"([A-Z0-9]+)"/\1/')
echo "  C1=$C1"
STATUS=""
while (( SECONDS - T5S <= 5 )); do get P /my-tickets "$TMP/my.html" >/dev/null; grep -q 'confirmado' "$TMP/my.html" && { STATUS=confirmado; break; }; sleep 0.3; done
check "confirmado em até 5 s" confirmado "$STATUS"

step "6. Compra pela API (0004)"
check "202" 202 "$(buy_api "$E1" 4000000000000004 t2@example.com "$TMP/b.json")"
T6S=$SECONDS
check "status pending" pending "$(json "$TMP/b.json" d.status)"
T2=$(json "$TMP/b.json" d.ticketId); C2=$(json "$TMP/b.json" d.code)
in_api_list "$E1" >/dev/null
check "availableSeats 0" 0 "$(json "$TMP/list.json" "d.find(e=>e.id==='$E1').availableSeats")"

step "7. Esgotado"
check "API 409" 409 "$(buy_api "$E1" 4000000000000001 x@example.com "$TMP/b.json")"
check "sold_out" sold_out "$(json "$TMP/b.json" d.error)"
get P "/events/$E1" "$TMP/ev.html" >/dev/null
contains "vitrine: Ingressos esgotados" "$TMP/ev.html" "Ingressos esgotados"
(( SECONDS - T6S < 30 )) && ok "dentro de 30 s do passo 6" || fail "passo 7 passou de 30 s"

step "8. Recusa lenta libera vaga"
while (( SECONDS - T6S < 45 )); do sleep 1; done
check "T2 declined" declined "$(ticket_status "$T2")"
in_api_list "$E1" >/dev/null
check "availableSeats 1" 1 "$(json "$TMP/list.json" "d.find(e=>e.id==='$E1').availableSeats")"
check "T3 202" 202 "$(buy_api "$E1" 4000000000000001 t3@example.com "$TMP/b.json")"
T3=$(json "$TMP/b.json" d.ticketId)
check "T3 confirmed em 5 s" confirmed "$(wait_ticket "$T3" confirmed 5)"

step "9. Lotação e preço"
FORM=(--data-urlencode "name=$E1_NAME" --data-urlencode "venue=Porão" --data-urlencode "startsAt=$(date_offset 30)")
check "reduzir para 1 rejeitado" 422 "$(post A "/org/events/$E1" /dev/null "${FORM[@]}" -d capacity=1 -d price=100,00)"
check "preço 150 e lotação 3 aceitos" 303 "$(post A "/org/events/$E1" /dev/null "${FORM[@]}" -d capacity=3 -d price=150,00)"
check "T4 202" 202 "$(buy_api "$E1" 4000000000000001 t4@example.com "$TMP/b.json")"
T4=$(json "$TMP/b.json" d.ticketId)
check "T4 confirmed" confirmed "$(wait_ticket "$T4" confirmed 6)"
check "painel E1" "3|0|0|0|R\$ 350,00|0" "$(panel A "$E1")"

step "10. Check-in"
check "C1" "Entrada liberada" "$(checkin A "$E1" "$C1")"
check "C1 de novo" "Ingresso já utilizado" "$(checkin A "$E1" "$C1")"
check "C2" "Ingresso não confirmado" "$(checkin A "$E1" "$C2")"
check "ZZZZZZZZ" "Ingresso inválido para este evento" "$(checkin A "$E1" ZZZZZZZZ)"
check "painel check-ins" "3|0|1|0|R\$ 350,00|0" "$(panel A "$E1")"

step "11. Isolamento entre organizadores"
get B /org "$TMP/b-org.html" >/dev/null
not_contains "lista de B sem E1" "$TMP/b-org.html" "$E1_NAME"
get B "/org/events/$E1" "$TMP/b-e1.html" >/dev/null
not_contains "URL direta (B) sem nome" "$TMP/b-e1.html" "$E1_NAME"
not_contains "URL direta (B) sem receita" "$TMP/b-e1.html" "350,00"
E2=$(create_event B "Show do B $RANDOM" 1 "20,00"); publish B "$E2" >/dev/null
check "B compra E2 pela API" 202 "$(buy_api "$E2" 4000000000000001 c3@example.com "$TMP/b.json")"
C3=$(json "$TMP/b.json" d.code)
get PS "/org/events/$E1" "$TMP/ps.html" >/dev/null
not_contains "participante seed sem dados de E1" "$TMP/ps.html" "$E1_NAME"
get - "/org/events/$E1" "$TMP/v.html" >/dev/null
not_contains "visitante sem dados de E1" "$TMP/v.html" "$E1_NAME"
check "C3 no E1" "Ingresso inválido para este evento" "$(checkin A "$E1" "$C3")"

step "12–14. Cancelamento"
E3=$(create_event A "Workshop E3 $RANDOM" 5 "50,00"); publish A "$E3" >/dev/null
check "T5 202" 202 "$(buy_api "$E3" 4000000000000003 t5@example.com "$TMP/b.json")"
T5S=$SECONDS; T5=$(json "$TMP/b.json" d.ticketId)
check "T6 202" 202 "$(buy_api "$E3" 4000000000000001 t6@example.com "$TMP/b.json")"
T6=$(json "$TMP/b.json" d.ticketId); C6=$(json "$TMP/b.json" d.code)
check "T6 confirmed" confirmed "$(wait_ticket "$T6" confirmed 6)"
(( SECONDS - T5S < 30 )) || fail "cancelamento depois de 30 s de T5"
check "cancelar E3" 200 "$(post A "/org/events/$E3/cancel" "$TMP/cancel.html")"
CANCEL_AT=$SECONDS
get - / "$TMP/home.html" >/dev/null
not_contains "vitrine sem E3" "$TMP/home.html" "$E3"
check "API sem E3" false "$(in_api_list "$E3")"
check "compra E3 → 404" 404 "$(buy_api "$E3" 4000000000000001 x@example.com "$TMP/b.json")"
check "event_not_available" event_not_available "$(json "$TMP/b.json" d.error)"
check "T6 refunded em 10 s" refunded "$(wait_ticket "$T6" refunded 10)"
check "T5 cancelled em 10 s" cancelled "$(wait_ticket "$T5" cancelled 10)"
(( SECONDS - CANCEL_AT <= 10 )) || fail "transições passaram de 10 s"
check "edição de E3 bloqueada" 409 "$(post A "/org/events/$E3" /dev/null --data-urlencode name=Edit --data-urlencode venue=X --data-urlencode "startsAt=$(date_offset 30)" -d capacity=5 -d price=50)"
while (( SECONDS - T5S < 45 )); do sleep 1; done
check "T5 continua cancelled" cancelled "$(ticket_status "$T5")"
check "C6 no E3" "Evento cancelado" "$(checkin A "$E3" "$C6")"
check "painel E3" "0|0|0|0|R\$ 0,00|1" "$(panel A "$E3")"

step "15. Rajada concorrente"
for ROUND in E4 E5; do
  EV=$(create_event A "Carga $ROUND $RANDOM" 5 "10,00"); publish A "$EV" >/dev/null
  OUT=$(seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" \
    -X POST "$API/api/partner/events/$EV/purchases" \
    -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
    -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c | awk '{print $1"x"$2}' | tr '\n' ' ')
  check "$ROUND rajada" "5x202 25x409 " "$OUT"
  END=$((SECONDS + 10)); P=""
  while (( SECONDS <= END )); do P=$(panel A "$EV"); [[ "$P" == 5\|0\|0\|0\|* ]] && break; sleep 0.5; done
  check "$ROUND painel" "5|0|0|0|R\$ 50,00|0" "$P"
done

step "16. Erros da API"
for R in "GET /api/partner/events" "POST /api/partner/events/$E1/purchases" "GET /api/partner/tickets/$T3"; do
  M=${R%% *}; U=${R#* }
  check "$R sem chave" 401 "$(curl -s -o "$TMP/e.json" -w '%{http_code}' -X "$M" "$API$U")"
  check "corpo unauthorized" unauthorized "$(json "$TMP/e.json" d.error)"
  check "$R chave errada" 401 "$(curl -s -o "$TMP/e.json" -w '%{http_code}' -X "$M" -H 'X-Api-Key: errada' "$API$U")"
done
check "cartão 123 → 422" 422 "$(buy_api "$E1" 123 x@example.com "$TMP/e.json")"
check "invalid_request" invalid_request "$(json "$TMP/e.json" d.error)"
check "ticket inexistente → 404" 404 "$(api GET /api/partner/tickets/tkt_inexistente "$TMP/e.json")"
check "ticket_not_found" ticket_not_found "$(json "$TMP/e.json" d.error)"

echo
if (( FAILS == 0 )); then echo "FLUXO OK — todas as verificações passaram"; exit 0; fi
echo "FLUXO COM $FAILS FALHA(S)"; exit 1
