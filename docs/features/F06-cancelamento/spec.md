# F06 — Spec: Cancelamento de evento

PRD: `docs/prd.md` §F06. Critérios: F06-AC1, F06-AC2, CF-11, CF-12, CF-14. Regras: R02, R05, R08, R11, R13.

## Onde fica
`src/cancel/` — `service.ts` (`cancelEvent`), `routes.ts` (`POST /org/events/:id/cancel`), `sections.ts` (seção `cancel`, ordem 30, via `registerManageSection`). Registro em `src/features.ts` (fase `'web'`). Sem migração: usa `events.status = 'cancelled'` / `cancelled_at` (F02) e `tickets.status` (F03).

## Regras
- Seção da página de gestão: se `published`, formulário com botão **"Cancelar evento"** e aviso de que é irreversível; se `cancelled`, texto "Evento cancelado em <data>"; se `draft`, nada.
- `POST /org/events/:id/cancel` (prefixo `/org` → organizador; `lockOwnedEvent` → evento alheio = 404):
  - Uma transação: `SELECT … FOR UPDATE` no evento (mesmo lock das compras e da edição) → status deve ser `published` (rascunho → 409 "Só evento publicado pode ser cancelado."; já cancelado → idempotente).
  - `UPDATE events SET status='cancelled', cancelled_at=now()`;
  - `UPDATE tickets SET status='refunded' WHERE event_id=$1 AND status='confirmed'`;
  - `UPDATE tickets SET status='cancelled' WHERE event_id=$1 AND status='pending'`.
  - Tudo síncrono: transições acontecem na hora (bem dentro dos 10 s de R11).
- Resposta: 200 com a página de gestão e aviso "Evento cancelado.".
- Consequências providas por outras features e verificadas aqui: vitrine/`getPublicEvent`/listagem só mostram `published` (F02) ⇒ sai da vitrine e da API; `purchaseTicket` exige `published` ⇒ compra → `event_not_available` (404 na API); F02 já bloqueia edição/publicação de cancelado; worker da F03 só altera `pending` ⇒ resposta tardia do gateway não muda `cancelled`; `getSeatStats` dá 0 vagas para cancelado.

## Concorrência
Compra × cancelamento: ambos travam o evento; uma compra que chega depois do cancelamento vê `cancelled` → `event_not_available`. Worker × cancelamento: o `UPDATE … WHERE status='pending'` do worker é reavaliado após o lock da linha; se o cancelamento ganhou, nada muda; se o worker ganhou, o confirmado vira estornado.

## Testes (`test/f06-cancel.test.ts`)
Cancelar publicado (confirmado → refunded, pendente lento → cancelled e continua cancelled depois da resposta do gateway), rascunho não cancela, cancelado sai da vitrine/`listPublicEvents`, `purchaseTicket` → `event_not_available`, edição/publicação bloqueadas, B/participante/visitante barrados.

## Notas de implementação
- **Um único UPDATE de ingressos** (`CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END … WHERE status IN ('pending','confirmed')`) em vez dos dois UPDATEs da seção Regras. Motivo: com dois comandos, o worker do gateway podia confirmar um pendente entre o estorno e o cancelamento; o `WHERE status='pending'` reavaliado pulava a linha e o ingresso ficava `confirmed` num evento cancelado (pego pelo teste de corrida). Num só comando o Postgres reavalia a linha na versão nova e a estorna. Resultado observável igual ao da spec.
- **Já cancelado**: `POST /org/events/:id/cancel` responde 200 com a página de gestão e o aviso "Evento já estava cancelado."; nada é alterado (nem `cancelled_at`).
- **Rascunho**: 409 com a página de gestão e o erro "Só evento publicado pode ser cancelado.".
- Evento alheio/inexistente → `eventNotFound` (404, sem dados). O `cancelRouter` aplica `requireRole('organizer')` em `/org` também (redundante com o da F02, mas não depende da ordem de montagem).
- Botão sem confirmação em JavaScript (páginas sem JS); o aviso de irreversível fica no texto da seção.
- `cancelEvent` devolve `{ event, changed, refunded, cancelled }` ou `null` (não encontrado); erro de regra é `CancelRuleError`.
