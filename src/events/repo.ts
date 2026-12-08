import type pg from 'pg';
import { pool, withTx, type Db } from '../db/pool.js';
import { newId } from '../ids.js';
import { parseDatetimeLocal, parseReaisToCents } from '../web/format.js';

export type EventStatus = 'draft' | 'published' | 'cancelled';

export interface EventRecord {
  id: string;
  organizerId: string;
  name: string;
  venue: string;
  startsAt: Date;
  capacity: number;
  priceCents: number;
  status: EventStatus;
  createdAt: Date;
  publishedAt: Date | null;
  cancelledAt: Date | null;
}

export interface EventInput {
  name: string;
  venue: string;
  startsAt: Date;
  capacity: number;
  priceCents: number;
}

export const STATUS_LABEL: Record<EventStatus, string> = {
  draft: 'Rascunho',
  published: 'Publicado',
  cancelled: 'Cancelado',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapEvent(r: any): EventRecord {
  return {
    id: r.id,
    organizerId: r.organizer_id,
    name: r.name,
    venue: r.venue,
    startsAt: r.starts_at,
    capacity: r.capacity,
    priceCents: r.price_cents,
    status: r.status,
    createdAt: r.created_at,
    publishedAt: r.published_at,
    cancelledAt: r.cancelled_at,
  };
}

/** Erro de regra de negócio com mensagem pronta para o usuário. */
export class EventRuleError extends Error {
  constructor(readonly messages: string[]) {
    super(messages.join(' '));
  }
}

/** Limites operacionais (cabem em integer do Postgres). */
export const MAX_CAPACITY = 100_000;
export const MAX_PRICE_CENTS = 100_000_000;

/** R01: valida o formulário de evento. Datas no horário de Brasília. */
export function validateEventForm(
  form: Record<string, unknown>,
  now: Date = new Date(),
): { value: EventInput; errors: [] } | { value: null; errors: string[] } {
  const errors: string[] = [];
  const name = String(form.name ?? '').trim();
  const venue = String(form.venue ?? '').trim();
  const startsRaw = String(form.startsAt ?? '').trim();
  const capacityRaw = String(form.capacity ?? '').trim();
  const priceRaw = String(form.price ?? '').trim();

  if (!name) errors.push('Informe o nome do evento.');
  if (!venue) errors.push('Informe o local.');
  const startsAt = parseDatetimeLocal(startsRaw);
  if (!startsAt) errors.push('Informe data e hora de início válidas.');
  else if (startsAt.getTime() <= now.getTime()) errors.push('A data de início precisa estar no futuro.');
  const capacity = /^\d+$/.test(capacityRaw) ? Number(capacityRaw) : NaN;
  if (!Number.isSafeInteger(capacity) || capacity < 1) errors.push('A lotação precisa ser um número inteiro maior ou igual a 1.');
  else if (capacity > MAX_CAPACITY) errors.push(`A lotação máxima é ${MAX_CAPACITY}.`);
  const priceCents = parseReaisToCents(priceRaw);
  if (priceCents === null || priceCents <= 0) errors.push('O preço precisa ser um valor em reais maior que zero.');
  else if (priceCents > MAX_PRICE_CENTS) errors.push('O preço máximo é R$ 1.000.000,00.');

  if (errors.length) return { value: null, errors };
  return { value: { name, venue, startsAt: startsAt!, capacity, priceCents: priceCents! }, errors: [] };
}

// ---- Ponto de extensão: guardas de lotação (R03, implementada pela F03) ----
export type CapacityGuard = (client: pg.PoolClient, event: EventRecord, newCapacity: number) => Promise<string | null>;
const capacityGuards: CapacityGuard[] = [];
export function registerCapacityGuard(guard: CapacityGuard): void {
  capacityGuards.push(guard);
}

export async function createEvent(organizerId: string, input: EventInput): Promise<EventRecord> {
  const { rows } = await pool.query(
    `INSERT INTO events(id, organizer_id, name, venue, starts_at, capacity, price_cents)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [newId('evt'), organizerId, input.name, input.venue, input.startsAt, input.capacity, input.priceCents],
  );
  return mapEvent(rows[0]);
}

/** Lê o evento do organizador, travando a linha (FOR UPDATE) dentro de uma transação. */
export async function lockOwnedEvent(client: pg.PoolClient, organizerId: string, id: string): Promise<EventRecord | null> {
  const { rows } = await client.query('SELECT * FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE', [id, organizerId]);
  return rows[0] ? mapEvent(rows[0]) : null;
}

export async function updateEvent(organizerId: string, id: string, input: EventInput): Promise<EventRecord | null> {
  return withTx(async (c) => {
    const ev = await lockOwnedEvent(c, organizerId, id);
    if (!ev) return null;
    if (ev.status === 'cancelled') throw new EventRuleError(['Evento cancelado não pode ser editado.']);
    const errors: string[] = [];
    for (const guard of capacityGuards) {
      const msg = await guard(c, ev, input.capacity);
      if (msg) errors.push(msg);
    }
    if (errors.length) throw new EventRuleError(errors);
    const { rows } = await c.query(
      `UPDATE events SET name = $3, venue = $4, starts_at = $5, capacity = $6, price_cents = $7, updated_at = now()
        WHERE id = $1 AND organizer_id = $2 RETURNING *`,
      [id, organizerId, input.name, input.venue, input.startsAt, input.capacity, input.priceCents],
    );
    return mapEvent(rows[0]);
  });
}

export async function publishEvent(organizerId: string, id: string): Promise<EventRecord | null> {
  return withTx(async (c) => {
    const ev = await lockOwnedEvent(c, organizerId, id);
    if (!ev) return null;
    if (ev.status === 'cancelled') throw new EventRuleError(['Evento cancelado não pode ser republicado.']);
    if (ev.status === 'published') return ev;
    const { rows } = await c.query(
      `UPDATE events SET status = 'published', published_at = now(), updated_at = now() WHERE id = $1 RETURNING *`,
      [id],
    );
    return mapEvent(rows[0]);
  });
}

export async function getOwnedEvent(organizerId: string, id: string, db: Db = pool): Promise<EventRecord | null> {
  const { rows } = await db.query('SELECT * FROM events WHERE id = $1 AND organizer_id = $2', [id, organizerId]);
  return rows[0] ? mapEvent(rows[0]) : null;
}

export async function listOwnedEvents(organizerId: string): Promise<EventRecord[]> {
  const { rows } = await pool.query('SELECT * FROM events WHERE organizer_id = $1 ORDER BY starts_at, created_at', [organizerId]);
  return rows.map(mapEvent);
}

/** R02: só publicados e não cancelados. */
export async function listPublicEvents(db: Db = pool): Promise<EventRecord[]> {
  const { rows } = await db.query(`SELECT * FROM events WHERE status = 'published' ORDER BY starts_at, created_at`);
  return rows.map(mapEvent);
}

export async function getPublicEvent(id: string, db: Db = pool): Promise<EventRecord | null> {
  const { rows } = await db.query(`SELECT * FROM events WHERE id = $1 AND status = 'published'`, [id]);
  return rows[0] ? mapEvent(rows[0]) : null;
}
