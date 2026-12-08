import { Router } from 'express';
import { formatBRL, formatDateTime } from '../web/format.js';
import { html } from '../web/html.js';
import { layout } from '../web/layout.js';
import { getPublicEvent, listPublicEvents } from './repo.js';

export const publicEventsRouter = Router();

/** Vitrine: só eventos publicados e não cancelados (R02). */
publicEventsRouter.get('/', async (req, res) => {
  const events = await listPublicEvents();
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
            </article>`,
          )}`,
    ),
  );
});

publicEventsRouter.get('/events/:id', async (req, res) => {
  const ev = await getPublicEvent(req.params.id);
  if (!ev) {
    res.status(404).type('html').send(layout({ title: 'Evento indisponível', user: req.user }, html`<p><a href="/">Voltar à vitrine</a></p>`));
    return;
  }
  res.type('html').send(
    layout(
      { title: ev.name, user: req.user },
      html`<p>${formatDateTime(ev.startsAt)} · ${ev.venue}</p><p>Preço: ${formatBRL(ev.priceCents)}</p>`,
    ),
  );
});
