import { Router, type Request, type Response } from 'express';
import { pool } from '../db/pool.js';
import { getPublicEvent, type EventRecord } from '../events/repo.js';
import { formatBRL, formatDateTime } from '../web/format.js';
import { html } from '../web/html.js';
import { layout } from '../web/layout.js';
import { PurchaseError, purchaseTicket } from './purchase.js';
import { getSeatStats, TICKET_STATUS_LABEL, type TicketStatus } from './tickets.js';

export const salesRouter = Router();

export const SOLD_OUT = 'Ingressos esgotados';

/** Página pública do evento com vagas e formulário de compra (ou "Ingressos esgotados"). */
export async function renderEventPage(
  req: Request,
  res: Response,
  ev: EventRecord,
  opts: { status?: number; error?: string | null } = {},
): Promise<void> {
  const seats = (await getSeatStats(ev.id))!;
  const user = req.user;
  let buy;
  if (seats.available <= 0) {
    buy = html`<p class="soldout" data-sold-out="true">${SOLD_OUT}</p>`;
  } else if (!user) {
    buy = html`<p><a href="/login?next=${encodeURIComponent(`/events/${ev.id}`)}">Entre</a> ou <a href="/signup">crie sua conta</a> para comprar.</p>`;
  } else if (user.role === 'participant') {
    buy = html`<form method="post" action="/events/${ev.id}/purchase" class="card">
        <label>Número do cartão (16 dígitos) <input name="cardNumber" inputmode="numeric" pattern="\\d{16}" maxlength="16" required></label>
        <button type="submit">Comprar 1 ingresso</button>
      </form>`;
  } else {
    buy = html`<p>Compras são feitas por participantes.</p>`;
  }
  res
    .status(opts.status ?? 200)
    .type('html')
    .send(
      layout(
        { title: ev.name, user, error: opts.error },
        html`<p>${formatDateTime(ev.startsAt)} · ${ev.venue}</p>
          <p>Preço: ${formatBRL(ev.priceCents)}</p>
          <p>Vagas disponíveis: <strong data-available="${seats.available}">${seats.available}</strong></p>
          ${buy}`,
      ),
    );
}

function unavailable(req: Request, res: Response) {
  res.status(404).type('html').send(layout({ title: 'Evento indisponível', user: req.user }, html`<p><a href="/">Voltar à vitrine</a></p>`));
}

salesRouter.get('/events/:id', async (req, res) => {
  const ev = await getPublicEvent(req.params.id);
  if (!ev) return unavailable(req, res);
  await renderEventPage(req, res, ev);
});

salesRouter.post('/events/:id/purchase', async (req, res) => {
  const user = req.user;
  if (!user) {
    res.redirect(303, `/login?next=${encodeURIComponent(`/events/${req.params.id}`)}`);
    return;
  }
  if (user.role !== 'participant') {
    res.status(403).type('html').send(layout({ title: 'Acesso negado', user }, html`<p>Compras são feitas por participantes.</p>`));
    return;
  }
  try {
    const ticket = await purchaseTicket({
      eventId: req.params.id,
      buyerEmail: user.email,
      userId: user.id,
      cardNumber: String(req.body?.cardNumber ?? '').trim(),
      channel: 'web',
    });
    res.redirect(303, `/my-tickets?purchased=${encodeURIComponent(ticket.code)}`);
  } catch (err) {
    if (!(err instanceof PurchaseError)) throw err;
    const ev = await getPublicEvent(req.params.id);
    if (!ev || err.code === 'event_not_available') return unavailable(req, res);
    if (err.code === 'sold_out') return renderEventPage(req, res, ev, { status: 409, error: SOLD_OUT });
    return renderEventPage(req, res, ev, { status: 422, error: err.message });
  }
});

salesRouter.get('/my-tickets', async (req, res) => {
  const user = req.user;
  if (!user) {
    res.redirect(303, '/login?next=%2Fmy-tickets');
    return;
  }
  if (user.role !== 'participant') {
    res.status(403).type('html').send(layout({ title: 'Acesso negado', user }, html`<p>Área de participantes.</p>`));
    return;
  }
  const { rows } = await pool.query(
    `SELECT t.code, t.status, t.price_cents, t.checked_in_at, t.created_at, e.name, e.starts_at, e.venue
       FROM tickets t JOIN events e ON e.id = t.event_id
      WHERE t.user_id = $1 ORDER BY t.created_at DESC`,
    [user.id],
  );
  const notice = req.query.purchased
    ? `Compra registrada (código ${String(req.query.purchased)}). O ingresso fica pendente até a resposta do pagamento — recarregue a página para acompanhar.`
    : null;
  res.type('html').send(
    layout(
      { title: 'Meus ingressos', user, notice },
      rows.length === 0
        ? html`<p>Você ainda não tem ingressos. <a href="/">Ver eventos</a></p>`
        : html`<table>
            <thead><tr><th>Evento</th><th>Início</th><th>Status</th><th>Código</th><th>Valor</th></tr></thead>
            <tbody>
              ${rows.map(
                (r) => html`<tr data-code="${r.code}" data-status="${r.status}">
                  <td>${r.name}</td>
                  <td>${formatDateTime(r.starts_at)}</td>
                  <td>${TICKET_STATUS_LABEL[r.status as TicketStatus]}${r.checked_in_at ? ' (check-in feito)' : ''}</td>
                  <td><code>${r.code}</code></td>
                  <td>${formatBRL(r.price_cents)}</td>
                </tr>`,
              )}
            </tbody>
          </table>`,
    ),
  );
});
