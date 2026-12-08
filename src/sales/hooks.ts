import { registerCapacityGuard } from '../events/repo.js';

let registered = false;

/** R03: lotação nunca menor que as vagas ocupadas. Roda dentro da transação de edição (evento travado). */
export function registerSalesHooks(): void {
  if (registered) return;
  registered = true;
  registerCapacityGuard(async (client, event, newCapacity) => {
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
      [event.id],
    );
    const occupied: number = rows[0].n;
    return newCapacity < occupied
      ? `A lotação não pode ficar menor que as vagas ocupadas (${occupied}).`
      : null;
  });
}
