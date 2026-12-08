import { Router } from 'express';
import { requireRole } from '../auth/guard.js';
import { renderManagePage } from '../events/manage.js';
import { getOwnedEvent } from '../events/repo.js';
import { eventNotFound } from '../events/routes.js';
import { checkIn } from './service.js';

export const checkinRouter = Router();
checkinRouter.use('/org', requireRole('organizer'));

/** R10/R13: check-in pelo código, só no evento do próprio organizador (alheio/inexistente → 404). */
checkinRouter.post('/org/events/:id/checkin', async (req, res) => {
  const ev = await getOwnedEvent(req.user!.id, req.params.id);
  if (!ev) return eventNotFound(req, res);
  const message = await checkIn(ev.id, req.body?.code);
  const fresh = (await getOwnedEvent(req.user!.id, ev.id)) ?? ev;
  await renderManagePage(req, res, fresh, { messages: { checkin: message } });
});
