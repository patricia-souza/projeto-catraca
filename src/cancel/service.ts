/** F06 — serviço de cancelamento de evento (R11). */
export class CancelRuleError extends Error {}

export async function cancelEvent(_organizerId: string, _eventId: string): Promise<never> {
  throw new Error('não implementado');
}
