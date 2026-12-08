# F05 — Spec: Check-in e painel

PRD: `docs/prd.md` §F05. Critérios: F05-AC1, F05-AC2, CF-09, CF-10, CF-13. Regras: R04, R05, R10, R12, R13.

## Onde fica
`src/checkin/` — `service.ts` (regras), `routes.ts` (POST de check-in), `sections.ts` (seções registradas na página de gestão via `registerManageSection`, F02). Registro em `src/features.ts` (fase `'web'`). Sem migração: usa `tickets.checked_in_at` (F03).

## Check-in (R10)
- Seção `checkin` (ordem 10) na página de gestão: formulário `POST /org/events/:id/checkin` com campo `code`; o resultado aparece em `<p class="checkin-result" data-checkin-result>…</p>`.
- Rota protegida pelo prefixo `/org` (`requireRole('organizer')`, F01) e por `getOwnedEvent` (F02): evento alheio/inexistente → 404 sem dados (R13).
- `code` normalizado (`trim` + maiúsculas). Em uma transação, `SELECT … FROM tickets WHERE code = $1 AND event_id = $2 FOR UPDATE`, depois a primeira condição verdadeira:
  1. não encontrado (inexistente ou de outro evento) → **Ingresso inválido para este evento**
  2. evento `cancelled` → **Evento cancelado**
  3. status ≠ `confirmed` → **Ingresso não confirmado**
  4. `checked_in_at` preenchido → **Ingresso já utilizado**
  5. senão `UPDATE … SET checked_in_at = now()` → **Entrada liberada**
- O campo continua disponível em evento cancelado (vale a lista).
- Resposta: 200 com a página de gestão renderizada (`renderManagePage(..., {messages: {checkin}})`).

## Painel (R12)
Seção `panel` (ordem 20), título "Painel", seis números com rótulos exatos e `data-metric`:

| Rótulo | `data-metric` | Definição |
|---|---|---|
| Confirmados | `confirmed` | `status = confirmed` (inclui check-in) |
| Pendentes | `pending` | `status = pending` |
| Check-ins | `checkins` | `status = confirmed AND checked_in_at IS NOT NULL` |
| Vagas disponíveis | `available` | `getSeatStats` (R05; 0 se cancelado) |
| Receita | `revenue` | `sum(price_cents)` dos confirmados (preço pago na compra), formatado `R$ 350,00` |
| Estornados | `refunded` | `status = refunded` |

Conta vitrine e API (mesma tabela). Uma única consulta agregada por evento.

## Testes (`test/f05-checkin-panel.test.ts`)
Cada mensagem de R10 na ordem (inclui ingresso de outro evento, pendente, recusado, já usado, evento cancelado — status ajustado via SQL no teste, já que o cancelamento é da F06), painel com compras pelo serviço `purchaseTicket` (canais web e partner), receita com troca de preço, acesso de B/participante/visitante.
