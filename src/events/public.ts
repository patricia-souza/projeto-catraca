import { Router } from 'express';
import { formatBRL, formatDateTime } from '../web/format.js';
import { html } from '../web/html.js';
import { layout } from '../web/layout.js';
import { listPublicEvents } from './repo.js';
import { getSeatStatsMany } from '../sales/tickets.js';

export const publicEventsRouter = Router();

/** Vitrine: só eventos publicados e não cancelados (R02). */
publicEventsRouter.get('/', async (req, res) => {
  const events = await listPublicEvents();
  const seats = await getSeatStatsMany(events.map((e) => e.id));
  const notice = req.query.welcome ? 'Conta criada. Bem-vindo(a)!' : null;
  res.type('html').send(
    layout(
      { title: 'Vitrine', user: req.user, notice },
      events.length === 0
        ? html`<p>Nenhum evento à venda no momento.</p>`
        : html`${events.map(
            (e) => html`<article class="card" data-event-id="${e.id}">
              <h2><a href="/events/${e.id}">${e.name}</a></h2>
              <p>${formatDateTime(e.startsAt)} · ${e.venue}</p>
              <p>${formatBRL(e.priceCents)}</p>
              ${(seats.get(e.id)?.available ?? 0) <= 0
                ? html`<p class="soldout">Ingressos esgotados</p>`
                : html`<p>Vagas disponíveis: ${seats.get(e.id)!.available} · <a href="/events/${e.id}">Comprar</a></p>`}
            </article>`,
          )}`,
    ),
  );
});
