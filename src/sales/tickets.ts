import { pool, type Db } from '../db/pool.js';

export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

export interface TicketRecord {
  id: string;
  eventId: string;
  userId: string | null;
  buyerEmail: string;
  code: string;
  status: TicketStatus;
  priceCents: number;
  channel: 'web' | 'partner';
  checkedInAt: Date | null;
  createdAt: Date;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapTicket(r: any): TicketRecord {
  return {
    id: r.id,
    eventId: r.event_id,
    userId: r.user_id,
    buyerEmail: r.buyer_email,
    code: r.code,
    status: r.status,
    priceCents: r.price_cents,
    channel: r.channel,
    checkedInAt: r.checked_in_at,
    createdAt: r.created_at,
  };
}

export async function getTicket(id: string, db: Db = pool): Promise<TicketRecord | null> {
  const { rows } = await db.query('SELECT * FROM tickets WHERE id = $1', [id]);
  return rows[0] ? mapTicket(rows[0]) : null;
}

export interface SeatStats {
  capacity: number;
  occupied: number;
  available: number;
}

/** R05: ocupadas = pendentes + confirmados; disponíveis = lotação − ocupadas (0 se cancelado). */
export async function getSeatStats(eventId: string, db: Db = pool): Promise<SeatStats | null> {
  const map = await getSeatStatsMany([eventId], db);
  return map.get(eventId) ?? null;
}

export async function getSeatStatsMany(eventIds: string[], db: Db = pool): Promise<Map<string, SeatStats>> {
  const out = new Map<string, SeatStats>();
  if (eventIds.length === 0) return out;
  const { rows } = await db.query(
    `SELECT e.id, e.capacity, e.status,
            (SELECT count(*) FROM tickets t WHERE t.event_id = e.id AND t.status IN ('pending', 'confirmed'))::int AS occupied
       FROM events e WHERE e.id = ANY($1)`,
    [eventIds],
  );
  for (const r of rows) {
    const available = r.status === 'cancelled' ? 0 : Math.max(r.capacity - r.occupied, 0);
    out.set(r.id, { capacity: r.capacity, occupied: r.occupied, available });
  }
  return out;
}
