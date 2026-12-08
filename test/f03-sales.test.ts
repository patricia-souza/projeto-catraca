import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, ORG_A, startTestServer, uniqueEmail, type TestServer } from './helpers/server.js';
import { createEvent, createPublishedEvent, eventForm } from './helpers/events.js';
import { waitFor } from './helpers/wait.js';
import { PurchaseError, purchaseTicket } from '../src/sales/purchase.js';
import { getSeatStats, getTicket } from '../src/sales/tickets.js';
import { decide } from '../src/sales/gateway.js';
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

async function newParticipant(): Promise<Client> {
  const c = new Client(srv.url);
  const r = await c.post('/signup', { name: 'Comprador', email: uniqueEmail('buyer'), password: 'segredo1' });
  expect(r.status).toBe(303);
  return c;
}

const CARD_OK = '4000000000000001';
const CARD_DECLINE = '4000000000000002';
const CARD_SLOW_OK = '4000000000000003';
const CARD_SLOW_DECLINE = '4000000000000004';

const ticketStatus = async (id: string) => (await getTicket(id))!.status;

describe('F03 — gateway simulado (tempos reais, escala 1)', () => {
  it('decide pelo final do cartão com as faixas do brief', () => {
    for (let i = 0; i < 200; i++) {
      const a = decide(CARD_OK, 1);
      expect(a.approved).toBe(true);
      expect(a.delayMs).toBeGreaterThanOrEqual(2000);
      expect(a.delayMs).toBeLessThanOrEqual(5000);
      const b = decide(CARD_DECLINE, 1);
      expect(b.approved).toBe(false);
      expect(b.delayMs).toBeLessThanOrEqual(5000);
      const c = decide(CARD_SLOW_OK, 1);
      expect(c.approved).toBe(true);
      expect(c.delayMs).toBeGreaterThanOrEqual(30000);
      expect(c.delayMs).toBeLessThanOrEqual(40000);
      const d = decide(CARD_SLOW_DECLINE, 1);
      expect(d.approved).toBe(false);
      expect(d.delayMs).toBeGreaterThanOrEqual(30000);
      const e = decide('4000000000009999', 1);
      expect(e.approved).toBe(false);
      expect(e.delayMs).toBeLessThanOrEqual(5000);
    }
  });
});

describe('F03 — vendas e vagas', () => {
  it('F03-AC1 / CF-02: compra na vitrine nasce pendente, confirma e aparece em Meus ingressos (R06, R08, R09)', async () => {
    const name = `Show Vitrine ${Date.now()}`;
    const id = await createPublishedEvent(orgA, { name, capacity: '2' });
    const p = await newParticipant();
    expect((await p.get(`/events/${id}`)).text).toContain('Comprar 1 ingresso');
    const r = await p.post(`/events/${id}/purchase`, { cardNumber: CARD_SLOW_OK });
    expect(r.status).toBe(303);
    let page = await p.get('/my-tickets');
    expect(page.text).toContain(name);
    expect(page.text).toContain('pendente');
    const code = /data-code="([A-Z0-9]{8})"/.exec(page.text)![1];
    expect((await getSeatStats(id))!.occupied).toBe(1);

    await p.post(`/events/${id}/purchase`, { cardNumber: CARD_OK });
    const { rows } = await pool.query(`SELECT id FROM tickets WHERE event_id = $1 AND card_last4 = '0001'`, [id]);
    await waitFor(() => ticketStatus(rows[0].id), (s) => s === 'confirmed');
    page = await p.get('/my-tickets');
    expect(page.text).toContain('confirmado');
    expect(page.text).toContain(code);
  });

  it('CF-02: visitante que tenta comprar vai ao login', async () => {
    const id = await createPublishedEvent(orgA);
    const v = new Client(srv.url);
    expect((await v.get(`/events/${id}`)).text).toContain('para comprar');
    const r = await v.post(`/events/${id}/purchase`, { cardNumber: CARD_OK });
    expect(r.status).toBe(303);
    expect(r.location).toContain('/login');
    expect((await getSeatStats(id))!.occupied).toBe(0);
  });

  it('F03-AC2: pendente ocupa vaga; recusa libera (R05, R08)', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '1' });
    const t = await purchaseTicket({ eventId: id, buyerEmail: 'x@example.com', cardNumber: CARD_SLOW_DECLINE, channel: 'partner' });
    expect(t.status).toBe('pending');
    expect((await getSeatStats(id))!.available).toBe(0);
    await expect(purchaseTicket({ eventId: id, buyerEmail: 'y@example.com', cardNumber: CARD_OK, channel: 'partner' })).rejects.toMatchObject({ code: 'sold_out' });
    await waitFor(() => ticketStatus(t.id), (s) => s === 'declined', 5000);
    expect((await getSeatStats(id))!.available).toBe(1);
    const t2 = await purchaseTicket({ eventId: id, buyerEmail: 'y@example.com', cardNumber: CARD_DECLINE, channel: 'partner' });
    await waitFor(() => ticketStatus(t2.id), (s) => s === 'declined');
    const t3 = await purchaseTicket({ eventId: id, buyerEmail: 'z@example.com', cardNumber: '4000000000001234', channel: 'partner' });
    await waitFor(() => ticketStatus(t3.id), (s) => s === 'declined');
  });

  it('F03-AC2: cartão sem 16 dígitos é rejeitado antes de criar o ingresso', async () => {
    const id = await createPublishedEvent(orgA);
    for (const card of ['123', '400000000000000', '40000000000000011', '4000-0000-0000-0001', 'abcdabcdabcdabcd', '']) {
      await expect(purchaseTicket({ eventId: id, buyerEmail: 'a@example.com', cardNumber: card, channel: 'partner' })).rejects.toMatchObject({ code: 'invalid_request' });
    }
    const p = await newParticipant();
    expect((await p.post(`/events/${id}/purchase`, { cardNumber: '123' })).status).toBe(422);
    expect((await getSeatStats(id))!.occupied).toBe(0);
  });

  it('F03-AC3: sem vaga a vitrine mostra Ingressos esgotados (R07)', async () => {
    const name = `Lotado ${Date.now()}`;
    const id = await createPublishedEvent(orgA, { name, capacity: '1' });
    const p1 = await newParticipant();
    const p2 = await newParticipant();
    // p2 abre a página antes de esgotar
    expect((await p2.get(`/events/${id}`)).text).toContain('Comprar 1 ingresso');
    expect((await p1.post(`/events/${id}/purchase`, { cardNumber: CARD_SLOW_OK })).status).toBe(303);
    const tryBuy = await p2.post(`/events/${id}/purchase`, { cardNumber: CARD_OK });
    expect(tryBuy.status).toBe(409);
    expect(tryBuy.text).toContain('Ingressos esgotados');
    const page = await p2.get(`/events/${id}`);
    expect(page.text).toContain('Ingressos esgotados');
    expect(page.text).not.toContain('Comprar 1 ingresso');
    const home = await new Client(srv.url).get('/');
    const card = home.text.split(`data-event-id="${id}"`)[1].split('</article>')[0];
    expect(card).toContain('Ingressos esgotados');
  });

  it('F03-AC4: 30 compras simultâneas em lotação 5 → exatamente 5, em 5 rodadas (R07)', async () => {
    for (let round = 0; round < 5; round++) {
      const id = await createPublishedEvent(orgA, { capacity: '5', price: '10,00' });
      const results = await Promise.allSettled(
        Array.from({ length: 30 }, (_, i) =>
          purchaseTicket({ eventId: id, buyerEmail: `carga${i}@example.com`, cardNumber: CARD_OK, channel: 'partner' }),
        ),
      );
      const ok = results.filter((r) => r.status === 'fulfilled').length;
      const soldOut = results.filter((r) => r.status === 'rejected' && (r.reason as PurchaseError).code === 'sold_out').length;
      expect([ok, soldOut]).toEqual([5, 25]);
      const { rows } = await pool.query('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [id]);
      expect(rows[0].n).toBe(5);
    }
  });

  it('F03-AC5: códigos únicos (R09)', async () => {
    const { rows } = await pool.query('SELECT count(*)::int AS total, count(DISTINCT code)::int AS distintos FROM tickets');
    expect(rows[0].total).toBe(rows[0].distintos);
    expect(rows[0].total).toBeGreaterThan(20);
  });

  it('CF-03: rascunho não aceita compra; evento inexistente também não (R02)', async () => {
    const draft = await createEvent(orgA);
    await expect(purchaseTicket({ eventId: draft, buyerEmail: 'a@example.com', cardNumber: CARD_OK, channel: 'partner' })).rejects.toMatchObject({ code: 'event_not_available' });
    await expect(purchaseTicket({ eventId: 'evt_nao_existe', buyerEmail: 'a@example.com', cardNumber: CARD_OK, channel: 'partner' })).rejects.toMatchObject({ code: 'event_not_available' });
    const p = await newParticipant();
    expect((await p.post(`/events/${draft}/purchase`, { cardNumber: CARD_OK })).status).toBe(404);
  });

  it('CF-04: reduzir lotação abaixo das ocupadas é rejeitado; aumentar é aceito (R03)', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '2' });
    await purchaseTicket({ eventId: id, buyerEmail: 'a@example.com', cardNumber: CARD_SLOW_OK, channel: 'partner' });
    await purchaseTicket({ eventId: id, buyerEmail: 'b@example.com', cardNumber: CARD_SLOW_OK, channel: 'partner' });
    const low = await orgA.post(`/org/events/${id}`, eventForm({ capacity: '1' }));
    expect(low.status).toBe(422);
    expect(low.text).toContain('vagas ocupadas');
    const { rows } = await pool.query('SELECT capacity FROM events WHERE id = $1', [id]);
    expect(rows[0].capacity).toBe(2);
    expect((await orgA.post(`/org/events/${id}`, eventForm({ capacity: '2' }))).status).toBe(303);
    expect((await orgA.post(`/org/events/${id}`, eventForm({ capacity: '3' }))).status).toBe(303);
    expect((await getSeatStats(id))!.available).toBe(1);
  });

  it('CF-05: mudança de preço vale só para compras posteriores (R03)', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '5', price: '100,00' });
    const t1 = await purchaseTicket({ eventId: id, buyerEmail: 'a@example.com', cardNumber: CARD_OK, channel: 'partner' });
    expect((await orgA.post(`/org/events/${id}`, eventForm({ capacity: '5', price: '150,00' }))).status).toBe(303);
    const t2 = await purchaseTicket({ eventId: id, buyerEmail: 'b@example.com', cardNumber: CARD_OK, channel: 'partner' });
    expect(t1.priceCents).toBe(10000);
    expect(t2.priceCents).toBe(15000);
    expect((await getTicket(t1.id))!.priceCents).toBe(10000);
  });
});
