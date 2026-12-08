import { createHash, timingSafeEqual } from 'node:crypto';
import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { config } from '../config.js';
import { listPublicEvents } from '../events/repo.js';
import { PurchaseError, purchaseTicket } from '../sales/purchase.js';
import { getSeatStatsMany, getTicket } from '../sales/tickets.js';
import { toIsoLocal } from '../web/format.js';

/**
 * F04 — API de parceiros, montada em /api/partner na fase 'early'
 * (antes do urlencoded/sessão; tem parser JSON próprio).
 *
 * Ordem de verificação da compra (contrato): chave (401) → corpo (422) → evento (404) → vaga (409).
 * A chave é verificada antes de qualquer parse de corpo.
 */
export const partnerRouter = Router();

const digest = (s: string) => createHash('sha256').update(s, 'utf8').digest();

/** Comparação em tempo constante (os digests têm sempre o mesmo tamanho). */
export function isValidPartnerKey(provided: string | undefined): boolean {
  if (typeof provided !== 'string' || provided === '') return false;
  return timingSafeEqual(digest(provided), digest(config.partnerApiKey));
}

// 1) Chave — antes de tudo, inclusive do parse do corpo.
partnerRouter.use((req: Request, res: Response, next: NextFunction) => {
  if (!isValidPartnerKey(req.get('x-api-key'))) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  next();
});

// 2) Parser JSON próprio. Aceita o corpo como JSON qualquer que seja o Content-Type:
// corpo que não é JSON válido cai no tratador de erro abaixo (422).
const jsonBody = express.json({ type: () => true, limit: '16kb' });

partnerRouter.get('/events', async (_req: Request, res: Response) => {
  const events = await listPublicEvents();
  const stats = await getSeatStatsMany(events.map((e) => e.id));
  res.status(200).json(
    events.map((e) => ({
      id: e.id,
      name: e.name,
      startsAt: toIsoLocal(e.startsAt),
      priceCents: e.priceCents,
      availableSeats: stats.get(e.id)?.available ?? 0,
    })),
  );
});

partnerRouter.post('/events/:eventId/purchases', jsonBody, async (req: Request, res: Response) => {
  const body: unknown = req.body;
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    res.status(422).json({ error: 'invalid_request' });
    return;
  }
  const { buyerEmail, cardNumber } = body as { buyerEmail?: unknown; cardNumber?: unknown };
  if (typeof buyerEmail !== 'string' || typeof cardNumber !== 'string') {
    res.status(422).json({ error: 'invalid_request' });
    return;
  }
  try {
    // Mesmo serviço da vitrine (R06/R07): valida corpo → evento → vaga, com trava por evento.
    const ticket = await purchaseTicket({
      eventId: String(req.params.eventId),
      buyerEmail,
      cardNumber,
      channel: 'partner',
      userId: null,
    });
    res.status(202).json({ ticketId: ticket.id, code: ticket.code, status: 'pending' });
  } catch (err) {
    if (err instanceof PurchaseError) {
      const status = err.code === 'invalid_request' ? 422 : err.code === 'event_not_available' ? 404 : 409;
      res.status(status).json({ error: err.code });
      return;
    }
    throw err;
  }
});

partnerRouter.get('/tickets/:ticketId', async (req: Request, res: Response) => {
  const ticket = await getTicket(String(req.params.ticketId));
  if (!ticket) {
    res.status(404).json({ error: 'ticket_not_found' });
    return;
  }
  res.status(200).json({
    ticketId: ticket.id,
    code: ticket.code,
    eventId: ticket.eventId,
    status: ticket.status,
    checkedIn: ticket.checkedInAt !== null,
  });
});

// Qualquer outra rota/método sob /api/partner (com chave válida).
partnerRouter.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'not_found' });
});

// Erros: do parser (JSON malformado, corpo grande, charset) → 422; o resto → 500 JSON.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
partnerRouter.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;
  const status = (err as { status?: unknown; type?: unknown })?.status;
  const isParserError = typeof (err as { type?: unknown })?.type === 'string' && typeof status === 'number' && status >= 400 && status < 500;
  if (isParserError) {
    res.status(422).json({ error: 'invalid_request' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'internal_error' });
});
