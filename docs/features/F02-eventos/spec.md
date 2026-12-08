# F02 — Spec: Gestão de eventos

PRD: `docs/prd.md` §F02. Critérios: F02-AC1..AC5, CF-01. Regras: R01, R02, R04, R13.

## Modelo
`migrations/0002_f02_events.sql` — tabela `events`: `id` (`evt_xxxxxxxxxx`), `organizer_id`, `name`, `venue`, `starts_at timestamptz`, `capacity int ≥ 1`, `price_cents int > 0`, `status` ∈ `draft|published|cancelled` (padrão `draft`), `published_at`, `cancelled_at`. Restrições no banco reforçam R01.

O valor `cancelled` é definido aqui (status do evento), mas a **transição** para cancelado é da F06.

## Rotas (HTML)
| Método/rota | Acesso | Comportamento |
|---|---|---|
| `GET /` | todos | Vitrine: eventos `published` (R02), ordenados por início |
| `GET /events/:id` | todos | Página pública; 404 se rascunho/cancelado/inexistente |
| `GET /org` | organizador | Lista **só** os eventos do organizador logado |
| `GET /org/events/new`, `POST /org/events` | organizador | Cria evento em rascunho; 422 com mensagens se inválido |
| `GET /org/events/:id` | organizador dono | Página de gestão (R04); evento alheio/inexistente → 404 sem dados (R13) |
| `POST /org/events/:id` | organizador dono | Edita (mesmas validações de R01, inclusive data futura); cancelado → 409 |
| `POST /org/events/:id/publish` | organizador dono | `draft → published`; publicado: idempotente; cancelado → 409 |

`/org*` é protegido por `requireRole('organizer')` (F01): visitante → login (GET) / 401 (POST); participante → 403.

## Validação (R01)
Formulário: `name`, `venue`, `startsAt` (datetime-local, horário de Brasília −03:00), `capacity` (só dígitos, ≥ 1), `price` (reais: `100`, `100,00`, `150.5`, `1.234,56`; > 0). Início precisa ser > agora, ao criar e ao editar, e ser uma data existente (30/02 é rejeitado). Limites operacionais: lotação ≤ 100.000 e preço ≤ R$ 1.000.000,00 (evita estouro de `integer`, que virava 500).

## Pontos de extensão providos
- `registerManageSection({id, order, render(ctx)})` — seções extras da página de gestão (check-in, painel, cancelamento) — `src/events/manage.ts`. `renderManagePage(req, res, event, {messages, notice, error, status})` permite à seção renderizar o resultado de uma ação.
- `registerCapacityGuard(fn)` — validação extra de lotação dentro da transação de edição (a F03 registra R03). A edição trava a linha do evento (`SELECT … FOR UPDATE`), o mesmo lock usado pelas compras.
- Repositório (`src/events/repo.ts`): `getOwnedEvent`, `lockOwnedEvent`, `listOwnedEvents`, `listPublicEvents`, `getPublicEvent`, `mapEvent`.

## Decisões
- 404 (e não 403) para evento de outro organizador: não confirma existência.
- Edição de evento publicado é permitida (preço e lotação mudam com o evento à venda).
