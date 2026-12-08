import { Router } from 'express';
import { requireRole } from '../auth/guard.js';
import { renderManagePage } from '../events/manage.js';
import { getOwnedEvent } from '../events/repo.js';
import { eventNotFound } from '../events/routes.js';
import { cancelEvent, CancelRuleError } from './service.js';

/** F06 — POST /org/events/:id/cancel (só organizador dono; alheio → 404, R13). */
export const cancelRouter = Router();
cancelRouter.use('/org', requireRole('organizer'));

cancelRouter.post('/org/events/:id/cancel', async (req, res) => {
  const organizerId = req.user!.id;
  try {
    const result = await cancelEvent(organizerId, req.params.id);
    if (!result) return eventNotFound(req, res);
    await renderManagePage(req, res, result.event, {
      notice: result.changed ? 'Evento cancelado.' : 'Evento já estava cancelado.',
    });
  } catch (err) {
    if (!(err instanceof CancelRuleError)) throw err;
    const ev = await getOwnedEvent(organizerId, req.params.id);
    if (!ev) return eventNotFound(req, res);
    await renderManagePage(req, res, ev, { status: 409, error: err.message });
  }
});
