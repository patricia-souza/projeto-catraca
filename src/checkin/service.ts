import { pool, withTx, type Db } from '../db/pool.js';
import { getSeatStats } from '../sales/tickets.js';

/** R10: mensagens exatas do check-in. */
export const CHECKIN_MESSAGES = {
  invalid: 'Ingresso inválido para este evento',
  eventCancelled: 'Evento cancelado',
  notConfirmed: 'Ingresso não confirmado',
  alreadyUsed: 'Ingresso já utilizado',
  ok: 'Entrada liberada',
} as const;
export type CheckinMessage = (typeof CHECKIN_MESSAGES)[keyof typeof CHECKIN_MESSAGES];

export function normalizeCode(code: unknown): string {
  return typeof code === 'string' ? code.trim().toUpperCase() : '';
}

/**
 * Check-in pelo código (R10), primeira condição verdadeira:
 * inválido/outro evento → evento cancelado → não confirmado → já utilizado → entrada liberada.
 *
 * Só deve ser chamada para evento do organizador logado (dono verificado na rota).
 * Ordem de travas (evento FOR SHARE → ingresso FOR UPDATE) igual à da compra e do
 * cancelamento (evento antes dos ingressos), evitando deadlock; o FOR UPDATE no
 * ingresso garante que dois check-ins simultâneos do mesmo código liberem só um.
 */
export async function checkIn(eventId: string, rawCode: unknown): Promise<CheckinMessage> {
  const code = normalizeCode(rawCode);
  return withTx(async (c) => {
    const ev = await c.query('SELECT status FROM events WHERE id = $1 FOR SHARE', [eventId]);
    if (!ev.rows[0] || !code) return CHECKIN_MESSAGES.invalid;
    const { rows } = await c.query(
      'SELECT id, status, checked_in_at FROM tickets WHERE code = $1 AND event_id = $2 FOR UPDATE',
      [code, eventId],
    );
    const ticket = rows[0];
    if (!ticket) return CHECKIN_MESSAGES.invalid;
    if (ev.rows[0].status === 'cancelled') return CHECKIN_MESSAGES.eventCancelled;
    if (ticket.status !== 'confirmed') return CHECKIN_MESSAGES.notConfirmed;
    if (ticket.checked_in_at) return CHECKIN_MESSAGES.alreadyUsed;
    await c.query('UPDATE tickets SET checked_in_at = now(), updated_at = now() WHERE id = $1', [ticket.id]);
    return CHECKIN_MESSAGES.ok;
  });
}

export interface Panel {
  confirmed: number;
  pending: number;
  checkins: number;
  available: number;
  revenueCents: number;
  refunded: number;
}

/** R12: painel do evento — vitrine e API contam igual (mesma tabela). */
export async function getPanel(eventId: string, db: Db = pool): Promise<Panel> {
  const { rows } = await db.query(
    `SELECT count(*) FILTER (WHERE status = 'confirmed')::int AS confirmed,
            count(*) FILTER (WHERE status = 'pending')::int AS pending,
            count(*) FILTER (WHERE status = 'confirmed' AND checked_in_at IS NOT NULL)::int AS checkins,
            coalesce(sum(price_cents) FILTER (WHERE status = 'confirmed'), 0)::bigint AS revenue_cents,
            count(*) FILTER (WHERE status = 'refunded')::int AS refunded
       FROM tickets WHERE event_id = $1`,
    [eventId],
  );
  const r = rows[0];
  const seats = await getSeatStats(eventId, db);
  return {
    confirmed: r.confirmed,
    pending: r.pending,
    checkins: r.checkins,
    available: seats?.available ?? 0,
    revenueCents: Number(r.revenue_cents),
    refunded: r.refunded,
  };
}
