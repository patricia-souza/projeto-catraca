import { config } from '../config.js';
import { pool, withTx } from '../db/pool.js';

/**
 * Entrega as respostas do gateway que já venceram. Cada resposta é aplicada numa transação
 * curta e SÓ a ingresso ainda `pending` (R08): se o evento foi cancelado antes (ingresso
 * `cancelled`) a resposta tardia não muda nada (R11).
 */
export async function processDueGatewayResponses(limit = 100): Promise<number> {
  const { rows } = await pool.query<{ ticket_id: string }>(
    `SELECT ticket_id FROM payment_responses
      WHERE processed_at IS NULL AND respond_at <= now()
      ORDER BY respond_at LIMIT $1`,
    [limit],
  );
  let processed = 0;
  for (const { ticket_id } of rows) {
    const done = await withTx(async (c) => {
      const due = await c.query<{ approved: boolean }>(
        `SELECT approved FROM payment_responses
          WHERE ticket_id = $1 AND processed_at IS NULL FOR UPDATE SKIP LOCKED`,
        [ticket_id],
      );
      if (!due.rows[0]) return false;
      await c.query(
        `UPDATE tickets SET status = $2, updated_at = now() WHERE id = $1 AND status = 'pending'`,
        [ticket_id, due.rows[0].approved ? 'confirmed' : 'declined'],
      );
      await c.query('UPDATE payment_responses SET processed_at = now() WHERE ticket_id = $1', [ticket_id]);
      return true;
    });
    if (done) processed++;
  }
  return processed;
}

/** Laço do worker do gateway; devolve a função de parada. */
export function startGatewayWorker(intervalMs = config.gatewayWorkerIntervalMs): () => Promise<void> {
  let running = true;
  const loop = (async () => {
    while (running) {
      try {
        await processDueGatewayResponses();
      } catch (err) {
        if (running) console.error('worker do gateway:', err);
      }
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  })();
  return async () => {
    running = false;
    await loop;
  };
}
