import { randomInt } from 'node:crypto';
import type pg from 'pg';
import { EMAIL_RE, normalizeEmail } from '../auth/users.js';
import { withTx } from '../db/pool.js';
import { newId } from '../ids.js';
import { mapEvent } from '../events/repo.js';
import { CARD_RE, decide } from './gateway.js';
import { mapTicket, type TicketRecord } from './tickets.js';

export type PurchaseErrorCode = 'invalid_request' | 'event_not_available' | 'sold_out';

export class PurchaseError extends Error {
  constructor(readonly code: PurchaseErrorCode, message?: string) {
    super(message ?? code);
  }
}

export interface PurchaseInput {
  eventId: string;
  buyerEmail: string;
  cardNumber: string;
  channel: 'web' | 'partner';
  userId?: string | null;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newTicketCode(): string {
  let s = '';
  for (let i = 0; i < 8; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

/** Valida o pedido sem tocar no banco. A ordem dos erros é a do contrato da API. */
export function validatePurchaseInput(input: { buyerEmail?: unknown; cardNumber?: unknown }): string | null {
  if (typeof input.buyerEmail !== 'string' || !EMAIL_RE.test(input.buyerEmail.trim())) return 'E-mail do comprador inválido.';
  if (typeof input.cardNumber !== 'string' || !CARD_RE.test(input.cardNumber)) return 'O número do cartão precisa ter 16 dígitos.';
  return null;
}

async function countOccupied(c: pg.PoolClient, eventId: string): Promise<number> {
  const { rows } = await c.query(
    `SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
  return rows[0].n;
}

/**
 * Compra de 1 ingresso (R06) — único caminho de venda, usado pela vitrine e pela API.
 *
 * Concorrência (R07): a transação trava a linha do evento com SELECT … FOR UPDATE.
 * Todas as compras do mesmo evento (e a edição de lotação, e o cancelamento) passam
 * por esse lock, então "contar ocupadas → comparar com a lotação → inserir" é atômico
 * por evento: as vagas ocupadas nunca passam da lotação.
 *
 * O ingresso nasce `pending` e a resposta do gateway é agendada (payment_responses);
 * a função retorna sem esperar o gateway.
 */
export async function purchaseTicket(input: PurchaseInput): Promise<TicketRecord> {
  const invalid = validatePurchaseInput(input);
  if (invalid) throw new PurchaseError('invalid_request', invalid);

  return withTx(async (c) => {
    const { rows } = await c.query('SELECT * FROM events WHERE id = $1 FOR UPDATE', [input.eventId]);
    if (!rows[0]) throw new PurchaseError('event_not_available');
    const event = mapEvent(rows[0]);
    if (event.status !== 'published') throw new PurchaseError('event_not_available');

    const occupied = await countOccupied(c, event.id);
    if (occupied >= event.capacity) throw new PurchaseError('sold_out', 'Ingressos esgotados');

    const decision = decide(input.cardNumber);
    for (let attempt = 0; ; attempt++) {
      const inserted = await c.query(
        `INSERT INTO tickets(id, event_id, user_id, buyer_email, code, status, price_cents, channel, card_last4)
         VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7, $8)
         ON CONFLICT (code) DO NOTHING
         RETURNING *`,
        [
          newId('tkt'),
          event.id,
          input.userId ?? null,
          normalizeEmail(input.buyerEmail),
          newTicketCode(),
          event.priceCents, // R03: preço vigente no momento da compra
          input.channel,
          input.cardNumber.slice(-4),
        ],
      );
      if (inserted.rows[0]) {
        const ticket = mapTicket(inserted.rows[0]);
        await c.query(
          `INSERT INTO payment_responses(ticket_id, approved, respond_at)
           VALUES ($1, $2, now() + make_interval(secs => $3))`,
          [ticket.id, decision.approved, decision.delayMs / 1000],
        );
        return ticket;
      }
      if (attempt > 5) throw new Error('não foi possível gerar código único de ingresso');
    }
  });
}
