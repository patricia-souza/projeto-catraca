import { Router, type Request, type Response } from 'express';
import { requireRole } from '../auth/guard.js';
import { formatBRL, formatDateTime } from '../web/format.js';
import { html } from '../web/html.js';
import { layout } from '../web/layout.js';
import { eventFormFields, managePath, renderManagePage } from './manage.js';
import {
  createEvent,
  EventRuleError,
  getOwnedEvent,
  listOwnedEvents,
  publishEvent,
  STATUS_LABEL,
  updateEvent,
  validateEventForm,
} from './repo.js';

export const organizerRouter = Router();
organizerRouter.use('/org', requireRole('organizer'));

/** R13: evento de outro organizador (ou inexistente) → 404 sem nenhum dado. */
export function eventNotFound(req: Request, res: Response): void {
  res
    .status(404)
    .type('html')
    .send(layout({ title: 'Evento não encontrado', user: req.user }, html`<p><a href="/org">Voltar aos meus eventos</a></p>`));
}

function formValues(body: Record<string, unknown>) {
  const pick = (k: string) => String(body?.[k] ?? '');
  return { name: pick('name'), venue: pick('venue'), startsAt: pick('startsAt'), capacity: pick('capacity'), price: pick('price') };
}

organizerRouter.get('/org', async (req, res) => {
  const events = await listOwnedEvents(req.user!.id);
  res.type('html').send(
    layout(
      { title: 'Meus eventos', user: req.user },
      html`
        <p><a href="/org/events/new">+ Novo evento</a></p>
        ${events.length === 0
          ? html`<p>Você ainda não tem eventos.</p>`
          : html`<table>
              <thead><tr><th>Evento</th><th>Início</th><th>Status</th><th>Lotação</th><th>Preço</th></tr></thead>
              <tbody>
                ${events.map(
                  (e) => html`<tr>
                    <td><a href="${managePath(e.id)}">${e.name}</a></td>
                    <td>${formatDateTime(e.startsAt)}</td>
                    <td>${STATUS_LABEL[e.status]}</td>
                    <td>${e.capacity}</td>
                    <td>${formatBRL(e.priceCents)}</td>
                  </tr>`,
                )}
              </tbody>
            </table>`}`,
    ),
  );
});

function newEventPage(req: Request, res: Response, status = 200, error: string | null = null, values = {}) {
  res.status(status).type('html').send(
    layout(
      { title: 'Novo evento', user: req.user, error },
      html`<p>O evento nasce como rascunho; publique na página de gestão.</p>
        <form method="post" action="/org/events">${eventFormFields(values)}<button type="submit">Criar evento</button></form>`,
    ),
  );
}

organizerRouter.get('/org/events/new', (req, res) => newEventPage(req, res));

organizerRouter.post('/org/events', async (req, res) => {
  const v = validateEventForm(req.body ?? {});
  if (!v.value) return newEventPage(req, res, 422, v.errors.join(' '), formValues(req.body));
  const ev = await createEvent(req.user!.id, v.value);
  res.redirect(303, `${managePath(ev.id)}?created=1`);
});

organizerRouter.get('/org/events/:id', async (req, res) => {
  const ev = await getOwnedEvent(req.user!.id, req.params.id);
  if (!ev) return eventNotFound(req, res);
  const notice = req.query.created ? 'Evento criado como rascunho.' : req.query.saved ? 'Alterações salvas.' : req.query.published ? 'Evento publicado.' : null;
  await renderManagePage(req, res, ev, { notice });
});

organizerRouter.post('/org/events/:id', async (req, res) => {
  const ev = await getOwnedEvent(req.user!.id, req.params.id);
  if (!ev) return eventNotFound(req, res);
  if (ev.status === 'cancelled') {
    return renderManagePage(req, res, ev, { status: 409, error: 'Evento cancelado não pode ser editado.' });
  }
  const v = validateEventForm(req.body ?? {});
  if (!v.value) return renderManagePage(req, res, ev, { status: 422, error: v.errors.join(' '), formValues: formValues(req.body) });
  try {
    const updated = await updateEvent(req.user!.id, ev.id, v.value);
    if (!updated) return eventNotFound(req, res);
    res.redirect(303, `${managePath(ev.id)}?saved=1`);
  } catch (err) {
    if (!(err instanceof EventRuleError)) throw err;
    const fresh = (await getOwnedEvent(req.user!.id, ev.id))!;
    await renderManagePage(req, res, fresh, { status: 422, error: err.message, formValues: formValues(req.body) });
  }
});

organizerRouter.post('/org/events/:id/publish', async (req, res) => {
  try {
    const ev = await publishEvent(req.user!.id, req.params.id);
    if (!ev) return eventNotFound(req, res);
    res.redirect(303, `${managePath(ev.id)}?published=1`);
  } catch (err) {
    if (!(err instanceof EventRuleError)) throw err;
    const ev = (await getOwnedEvent(req.user!.id, req.params.id))!;
    await renderManagePage(req, res, ev, { status: 409, error: err.message });
  }
});
