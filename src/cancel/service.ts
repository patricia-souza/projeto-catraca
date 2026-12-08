import { withTx } from '../db/pool.js';
import { lockOwnedEvent, mapEvent, type EventRecord } from '../events/repo.js';

/** Regra de negócio violada no cancelamento (mensagem pronta para o usuário). */
export class CancelRuleError extends Error {}

export const ONLY_PUBLISHED_MESSAGE = 'Só evento publicado pode ser cancelado.';

export interface CancelResult {
  event: EventRecord;
  /** false quando o evento já estava cancelado (chamada idempotente, nada muda). */
  changed: boolean;
  refunded: number;
  cancelled: number;
}

/**
 * Cancela um evento publicado do organizador (R11), numa única transação:
 * trava a linha do evento (FOR UPDATE — o mesmo lock das compras e da edição),
 * marca o evento `cancelled`, estorna confirmados e cancela pendentes.
 *
 * - evento inexistente ou de outro organizador → null (rota responde 404, R13);
 * - rascunho → CancelRuleError (409);
 * - já cancelado → idempotente: devolve o evento sem alterar nada.
 *
 * Concorrência: compras que esperavam o lock veem `cancelled` e falham com
 * `event_not_available`; o worker do gateway só altera ingressos `pending`, então
 * resposta tardia não muda ingresso já `cancelled`.
 */
export async function cancelEvent(organizerId: string, eventId: string): Promise<CancelResult | null> {
  return withTx(async (c) => {
    const ev = await lockOwnedEvent(c, organizerId, eventId);
    if (!ev) return null;
    if (ev.status === 'cancelled') return { event: ev, changed: false, refunded: 0, cancelled: 0 };
    if (ev.status !== 'published') throw new CancelRuleError(ONLY_PUBLISHED_MESSAGE);

    const { rows } = await c.query(
      `UPDATE events SET status = 'cancelled', cancelled_at = now(), updated_at = now() WHERE id = $1 RETURNING *`,
      [ev.id],
    );
    const refunded = await c.query(
      `UPDATE tickets SET status = 'refunded', updated_at = now() WHERE event_id = $1 AND status = 'confirmed'`,
      [ev.id],
    );
    const cancelled = await c.query(
      `UPDATE tickets SET status = 'cancelled', updated_at = now() WHERE event_id = $1 AND status = 'pending'`,
      [ev.id],
    );
    return { event: mapEvent(rows[0]), changed: true, refunded: refunded.rowCount ?? 0, cancelled: cancelled.rowCount ?? 0 };
  });
}
