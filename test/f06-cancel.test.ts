import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, ORG_A, ORG_B, PARTICIPANT, startTestServer, uniqueEmail, type TestServer } from './helpers/server.js';
import { createEvent, createPublishedEvent, eventForm } from './helpers/events.js';
import { waitFor } from './helpers/wait.js';
import { purchaseTicket, type PurchaseError } from '../src/sales/purchase.js';
import { getSeatStats, getTicket } from '../src/sales/tickets.js';
import { processDueGatewayResponses } from '../src/sales/worker.js';
import { getPublicEvent, listPublicEvents } from '../src/events/repo.js';
import { cancelEvent, CancelRuleError } from '../src/cancel/service.js';
import { pool } from '../src/db/pool.js';

let srv: TestServer;
let orgA: Client;
beforeAll(async () => {
  srv = await startTestServer();
  orgA = new Client(srv.url);
  await orgA.login(ORG_A);
});
afterAll(async () => {
  await srv.close();
});

const CARD_OK = '4000000000000001';
const CARD_SLOW_OK = '4000000000000003';

const ticketStatus = async (id: string) => (await getTicket(id))!.status;
const eventStatus = async (id: string) =>
  (await pool.query<{ status: string }>('SELECT status FROM events WHERE id = $1', [id])).rows[0].status;
const orgAId = async () => (await pool.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [ORG_A])).rows[0].id;
const buy = (eventId: string, cardNumber: string, i = 0) =>
  purchaseTicket({ eventId, buyerEmail: `f06.${i}@example.com`, cardNumber, channel: 'partner' });

describe('F06 — cancelamento de evento', () => {
  it('F06-AC1: rascunho não mostra botão e não pode ser cancelado (409)', async () => {
    const id = await createEvent(orgA, { capacity: '5', price: '50,00' });
    const page = await orgA.get(`/org/events/${id}`);
    expect(page.status).toBe(200);
    expect(page.text).not.toContain('Cancelar evento');
    const r = await orgA.post(`/org/events/${id}/cancel`);
    expect(r.status).toBe(409);
    expect(r.text).toContain('Só evento publicado pode ser cancelado.');
    expect(await eventStatus(id)).toBe('draft');
    await expect(cancelEvent(await orgAId(), id)).rejects.toBeInstanceOf(CancelRuleError);
  });

  it('F06-AC1/AC2, CF-12: cancelar publicado estorna confirmados, cancela pendentes; resposta tardia não muda nada', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '5', price: '50,00' });
    const page = await orgA.get(`/org/events/${id}`);
    expect(page.text).toContain('Cancelar evento');
    expect(page.text).toContain('irreversível');

    const slow = await buy(id, CARD_SLOW_OK, 1); // 31–39 s × 0,01
    const fast = await buy(id, CARD_OK, 2);
    await waitFor(() => ticketStatus(fast.id), (s) => s === 'confirmed');
    expect(await ticketStatus(slow.id)).toBe('pending');

    const r = await orgA.post(`/org/events/${id}/cancel`);
    expect(r.status).toBe(200);
    expect(r.text).toContain('Evento cancelado.');
    expect(r.text).toMatch(/Evento cancelado em \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/);
    expect(r.text).not.toContain('Salvar alterações');
    expect(r.text).not.toContain('Publicar evento');
    expect(r.text).not.toContain('<button type="submit">Cancelar evento</button>');

    // transições síncronas (R11: ≤ 10 s)
    expect(await ticketStatus(fast.id)).toBe('refunded');
    expect(await ticketStatus(slow.id)).toBe('cancelled');
    const { rows } = await pool.query('SELECT status, cancelled_at FROM events WHERE id = $1', [id]);
    expect(rows[0].status).toBe('cancelled');
    expect(rows[0].cancelled_at).toBeInstanceOf(Date);

    // a resposta do gateway do pendente vence e é processada: continua cancelled
    await waitFor(
      async () => (await pool.query('SELECT processed_at FROM payment_responses WHERE ticket_id = $1', [slow.id])).rows[0].processed_at,
      (v) => v !== null,
      5000,
    );
    await processDueGatewayResponses();
    expect(await ticketStatus(slow.id)).toBe('cancelled');
    expect(await ticketStatus(fast.id)).toBe('refunded');

    // R05: vagas disponíveis 0, nenhuma ocupada
    const stats = (await getSeatStats(id))!;
    expect(stats.available).toBe(0);
    expect(stats.occupied).toBe(0);

    // C09: cancelar de novo é idempotente e não reverte nada
    const again = await orgA.post(`/org/events/${id}/cancel`);
    expect(again.status).toBe(200);
    expect(await eventStatus(id)).toBe('cancelled');
    expect(await ticketStatus(fast.id)).toBe('refunded');
    expect(await ticketStatus(slow.id)).toBe('cancelled');
  });

  it('CF-11: cancelado sai da vitrine/listagem, não vende, não edita nem republica', async () => {
    const name = `Cancelado ${Date.now()}`;
    const id = await createPublishedEvent(orgA, { name, capacity: '5' });
    expect((await new Client(srv.url).get('/')).text).toContain(name);
    expect((await orgA.post(`/org/events/${id}/cancel`)).status).toBe(200);

    const visitor = new Client(srv.url);
    expect((await visitor.get('/')).text).not.toContain(name);
    expect((await visitor.get(`/events/${id}`)).status).toBe(404);
    expect((await listPublicEvents()).some((e) => e.id === id)).toBe(false);
    expect(await getPublicEvent(id)).toBeNull();

    await expect(buy(id, CARD_OK, 3)).rejects.toMatchObject({ code: 'event_not_available' });
    const p = new Client(srv.url);
    await p.login(PARTICIPANT);
    expect((await p.post(`/events/${id}/purchase`, { cardNumber: CARD_OK })).status).toBe(404);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [id]);
    expect(rows[0].n).toBe(0);

    const before = (await pool.query('SELECT name, capacity, price_cents FROM events WHERE id = $1', [id])).rows[0];
    const edit = await orgA.post(`/org/events/${id}`, eventForm({ name: 'Outro nome', capacity: '9' }));
    expect(edit.status).toBe(409);
    const pub = await orgA.post(`/org/events/${id}/publish`);
    expect(pub.status).toBe(409);
    const after = (await pool.query('SELECT status, name, capacity, price_cents FROM events WHERE id = $1', [id])).rows[0];
    expect(after.status).toBe('cancelled');
    expect({ name: after.name, capacity: after.capacity, price_cents: after.price_cents }).toEqual(before);
  });

  it('CF-14: B → 404, participante → 403, visitante → 401; evento de A continua publicado', async () => {
    const id = await createPublishedEvent(orgA);
    const b = new Client(srv.url);
    await b.login(ORG_B);
    const rb = await b.post(`/org/events/${id}/cancel`);
    expect(rb.status).toBe(404);
    expect(rb.text).not.toContain(id);
    const p = new Client(srv.url);
    await p.login(PARTICIPANT);
    expect((await p.post(`/org/events/${id}/cancel`)).status).toBe(403);
    const v = new Client(srv.url);
    expect((await v.post(`/org/events/${id}/cancel`)).status).toBe(401);
    expect(await eventStatus(id)).toBe('published');
    expect((await orgA.post(`/org/events/missing-${Date.now()}/cancel`)).status).toBe(404);
  });

  it('concorrência: compras × cancelamento → nenhum ingresso pending/confirmed no fim', async () => {
    for (let round = 0; round < 3; round++) {
      const id = await createPublishedEvent(orgA, { capacity: '10' });
      const purchases = Array.from({ length: 20 }, (_, i) => buy(id, i % 2 ? CARD_OK : CARD_SLOW_OK, i));
      const cancel = orgA.post(`/org/events/${id}/cancel`);
      const more = Array.from({ length: 10 }, (_, i) => buy(id, CARD_OK, 100 + i));
      const results = await Promise.allSettled([...purchases, ...more]);
      expect((await cancel).status).toBe(200);
      for (const r of results) {
        if (r.status === 'rejected') expect(['event_not_available', 'sold_out']).toContain((r.reason as PurchaseError).code);
      }
      const count = async () =>
        (await pool.query(`SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending','confirmed')`, [id])).rows[0].n;
      expect(await count()).toBe(0);
      // depois que todas as respostas do gateway vencem, continua 0
      await new Promise((r) => setTimeout(r, 500));
      await processDueGatewayResponses();
      expect(await count()).toBe(0);
      expect((await getSeatStats(id))!.available).toBe(0);
    }
  });

  it('participante comum: compra pela vitrine e cancelamento aparecem em Meus ingressos', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '3' });
    const p = new Client(srv.url);
    expect((await p.post('/signup', { name: 'Comprador', email: uniqueEmail('f06'), password: 'segredo1' })).status).toBe(303);
    expect((await p.post(`/events/${id}/purchase`, { cardNumber: CARD_SLOW_OK })).status).toBe(303);
    await orgA.post(`/org/events/${id}/cancel`);
    expect((await p.get('/my-tickets')).text).toContain('cancelado');
  });
});
