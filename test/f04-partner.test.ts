import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, ORG_A, PARTICIPANT, PARTNER_KEY, startTestServer, type TestServer } from './helpers/server.js';
import { createEvent, createPublishedEvent } from './helpers/events.js';
import { waitFor } from './helpers/wait.js';
import { getSeatStats } from '../src/sales/tickets.js';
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
const CARD_DECLINE = '4000000000000002';
const CARD_SLOW_OK = '4000000000000003';

interface ApiResponse {
  status: number;
  contentType: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json: any;
}

async function api(
  method: 'GET' | 'POST',
  path: string,
  opts: { key?: string | null; body?: unknown; rawBody?: string; contentType?: string } = {},
): Promise<ApiResponse> {
  const headers: Record<string, string> = {};
  const key = opts.key === undefined ? PARTNER_KEY : opts.key;
  if (key !== null) headers['x-api-key'] = key;
  let body: string | undefined;
  if (opts.rawBody !== undefined) body = opts.rawBody;
  else if (opts.body !== undefined) body = JSON.stringify(opts.body);
  if (body !== undefined) headers['content-type'] = opts.contentType ?? 'application/json';
  const res = await fetch(`${srv.url}/api/partner${path}`, { method, headers, body, redirect: 'manual' });
  const text = await res.text();
  let json: unknown = undefined;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, contentType: res.headers.get('content-type'), json };
}

const buyBody = (n: number | string = 1, card = CARD_OK) => ({ buyerEmail: `parceiro${n}@example.com`, cardNumber: card });

async function listed(id: string) {
  const r = await api('GET', '/events');
  expect(r.status).toBe(200);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (r.json as any[]).find((e) => e.id === id);
}

describe('F04 — autenticação (F04-AC2, CF-06)', () => {
  it('as 3 rotas respondem 401 {"error":"unauthorized"} sem chave e com chave errada', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '2' });
    const calls: Array<[method: 'GET' | 'POST', path: string]> = [
      ['GET', '/events'],
      ['POST', `/events/${id}/purchases`],
      ['GET', '/tickets/tkt_qualquer'],
    ];
    for (const [method, path] of calls) {
      for (const key of [null, 'errada', `${PARTNER_KEY}x`, PARTNER_KEY.slice(0, -1), '']) {
        const r = await api(method, path, { key, body: method === 'POST' ? buyBody() : undefined });
        expect(r.status, `${method} ${path} key=${key}`).toBe(401);
        expect(r.json).toEqual({ error: 'unauthorized' });
        expect(r.contentType).toMatch(/^application\/json/);
      }
    }
    // Nada foi vendido pelas chamadas sem autenticação.
    expect((await getSeatStats(id))!.occupied).toBe(0);
  });

  it('a chave vem antes do corpo: sem chave e JSON quebrado → 401', async () => {
    const r = await api('POST', '/events/evt_inexistente/purchases', { key: null, rawBody: '{' });
    expect(r.status).toBe(401);
    expect(r.json).toEqual({ error: 'unauthorized' });
  });

  it('rota desconhecida: 401 sem chave; 404 {"error":"not_found"} com chave', async () => {
    expect((await api('GET', '/nada', { key: null })).status).toBe(401);
    const r = await api('GET', '/nada');
    expect(r.status).toBe(404);
    expect(r.json).toEqual({ error: 'not_found' });
    expect(r.contentType).toMatch(/^application\/json/);
    const m = await api('POST', '/events');
    expect(m.status).toBe(404);
    expect(m.json).toEqual({ error: 'not_found' });
  });
});

describe('F04 — listagem (CF-07)', () => {
  it('só publicados; campos exatos; startsAt com -03:00; rascunho fora', async () => {
    const name = `Parceiro Lista ${Date.now()}`;
    const draft = await createEvent(orgA, { name, capacity: '2', price: '100,00', startsAt: '2027-03-10T21:00' });
    expect(await listed(draft)).toBeUndefined();

    const pub = await orgA.post(`/org/events/${draft}/publish`);
    expect(pub.status).toBe(303);
    const r = await api('GET', '/events');
    expect(r.status).toBe(200);
    expect(r.contentType).toMatch(/^application\/json/);
    expect(Array.isArray(r.json)).toBe(true);
    const e = await listed(draft);
    expect(e).toEqual({ id: draft, name, startsAt: '2027-03-10T21:00:00-03:00', priceCents: 10000, availableSeats: 2 });
    expect(Object.keys(e).sort()).toEqual(['availableSeats', 'id', 'name', 'priceCents', 'startsAt']);
  });

  it('availableSeats cai com compra pendente e volta com recusa do gateway (R05, R08)', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '2' });
    expect((await listed(id)).availableSeats).toBe(2);
    const r = await api('POST', `/events/${id}/purchases`, { body: buyBody('recusa', CARD_DECLINE) });
    expect(r.status).toBe(202);
    // Logo após a compra (pendente) a vaga está ocupada; após a recusa, volta.
    const after = await api('GET', `/tickets/${r.json.ticketId}`);
    if (after.json.status === 'pending') expect((await listed(id)).availableSeats).toBe(1);
    await waitFor(async () => (await api('GET', `/tickets/${r.json.ticketId}`)).json.status, (s) => s === 'declined');
    expect((await listed(id)).availableSeats).toBe(2);
  });

  it('availableSeats conta a compra pendente (cartão lento)', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '3' });
    const r = await api('POST', `/events/${id}/purchases`, { body: buyBody('lento', CARD_SLOW_OK) });
    expect(r.status).toBe(202);
    expect((await listed(id)).availableSeats).toBe(2);
  });
});

describe('F04 — compra (F04-AC1, CF-08)', () => {
  it('202 com exatamente {ticketId, code, status:"pending"}; canal partner, sem usuário', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '2', price: '100,00' });
    const r = await api('POST', `/events/${id}/purchases`, { body: { buyerEmail: 'T2@Example.com', cardNumber: CARD_SLOW_OK } });
    expect(r.status).toBe(202);
    expect(r.contentType).toMatch(/^application\/json/);
    expect(Object.keys(r.json).sort()).toEqual(['code', 'status', 'ticketId']);
    expect(r.json.status).toBe('pending');
    expect(typeof r.json.ticketId).toBe('string');
    expect(r.json.code).toMatch(/^[A-Z0-9]{8}$/);

    const { rows } = await pool.query('SELECT * FROM tickets WHERE id = $1', [r.json.ticketId]);
    expect(rows[0]).toMatchObject({ channel: 'partner', user_id: null, buyer_email: 't2@example.com', event_id: id, status: 'pending', price_cents: 10000 });
  });

  it('esgotado → 409 {"error":"sold_out"}', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '2' });
    expect((await api('POST', `/events/${id}/purchases`, { body: buyBody(1) })).status).toBe(202);
    expect((await api('POST', `/events/${id}/purchases`, { body: buyBody(2) })).status).toBe(202);
    const r = await api('POST', `/events/${id}/purchases`, { body: buyBody(3) });
    expect(r.status).toBe(409);
    expect(r.json).toEqual({ error: 'sold_out' });
    expect((await getSeatStats(id))!.occupied).toBe(2);
  });

  it('ordem dos erros: corpo (422) → evento (404) → vaga (409)', async () => {
    const draft = await createEvent(orgA, { capacity: '1' });
    const full = await createPublishedEvent(orgA, { capacity: '1' });
    expect((await api('POST', `/events/${full}/purchases`, { body: buyBody(1) })).status).toBe(202);

    const invalidBodies: Array<{ body?: unknown; rawBody?: string; contentType?: string }> = [
      { body: { buyerEmail: 'x@example.com', cardNumber: '123' } },
      { body: { buyerEmail: 'nao-e-email', cardNumber: CARD_OK } },
      { body: { buyerEmail: 'x@example.com' } },
      { body: { cardNumber: CARD_OK } },
      { body: { buyerEmail: 'x@example.com', cardNumber: 4000000000000001 } },
      { body: { buyerEmail: ['x@example.com'], cardNumber: CARD_OK } },
      { body: { buyerEmail: 'x@example.com', cardNumber: '4000 0000 0000 0001' } },
      { body: { buyerEmail: 'x@example.com', cardNumber: '40000000000000011' } },
      { body: {} },
      { body: [] },
      { body: 'texto' },
      { rawBody: '{' },
      { rawBody: '{"buyerEmail": "x@example.com", "cardNumber": ' },
      { rawBody: 'null' },
      { rawBody: 'buyerEmail=x%40example.com&cardNumber=4000000000000001', contentType: 'application/x-www-form-urlencoded' },
      {},
    ];
    // Corpo inválido dá 422 mesmo em evento inexistente, rascunho ou esgotado.
    for (const target of ['evt_inexistente', draft, full]) {
      for (const b of invalidBodies) {
        const r = await api('POST', `/events/${target}/purchases`, b);
        expect(r.status, `${target} ${JSON.stringify(b)}`).toBe(422);
        expect(r.json).toEqual({ error: 'invalid_request' });
        expect(r.contentType).toMatch(/^application\/json/);
      }
    }
    // Corpo válido: evento inexistente / rascunho → 404, mesmo que haja (ou não) vaga.
    for (const target of ['evt_inexistente', draft]) {
      const r = await api('POST', `/events/${target}/purchases`, { body: buyBody(9) });
      expect(r.status).toBe(404);
      expect(r.json).toEqual({ error: 'event_not_available' });
    }
    const soldOut = await api('POST', `/events/${full}/purchases`, { body: buyBody(9) });
    expect(soldOut.status).toBe(409);
    expect(soldOut.json).toEqual({ error: 'sold_out' });
  });

  it('evento cancelado → 404 event_not_available', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '5' });
    await pool.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [id]);
    const r = await api('POST', `/events/${id}/purchases`, { body: buyBody() });
    expect(r.status).toBe(404);
    expect(r.json).toEqual({ error: 'event_not_available' });
    expect(await listed(id)).toBeUndefined();
  });

  it('R07: rajada HTTP de 30 compras simultâneas em lotação 5 → exatamente 5×202 e 25×409 (3 rodadas)', async () => {
    for (let round = 1; round <= 3; round++) {
      const id = await createPublishedEvent(orgA, { capacity: '5', price: '10,00' });
      const statuses = await Promise.all(
        Array.from({ length: 30 }, (_, i) =>
          api('POST', `/events/${id}/purchases`, { body: buyBody(`carga${round}.${i}`) }).then((r) => {
            if (r.status === 409) expect(r.json).toEqual({ error: 'sold_out' });
            return r.status;
          }),
        ),
      );
      const count = (s: number) => statuses.filter((x) => x === s).length;
      expect({ round, c202: count(202), c409: count(409) }).toEqual({ round, c202: 5, c409: 25 });
      expect((await getSeatStats(id))!.occupied).toBe(5);
      expect((await listed(id)).availableSeats).toBe(0);

      // CF-08: as compras da API contam na vitrine.
      const page = await new Client(srv.url).get(`/events/${id}`);
      expect(page.status).toBe(200);
      expect(page.text).toContain('Ingressos esgotados');
    }
  });
});

describe('F04 — consulta de ingresso (F04-AC3)', () => {
  it('ingresso da API: campos exatos, pending → confirmed, checkedIn false', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '2' });
    const buy = await api('POST', `/events/${id}/purchases`, { body: buyBody('consulta', CARD_OK) });
    expect(buy.status).toBe(202);
    const r = await api('GET', `/tickets/${buy.json.ticketId}`);
    expect(r.status).toBe(200);
    expect(r.contentType).toMatch(/^application\/json/);
    expect(Object.keys(r.json).sort()).toEqual(['checkedIn', 'code', 'eventId', 'status', 'ticketId']);
    expect(r.json).toMatchObject({ ticketId: buy.json.ticketId, code: buy.json.code, eventId: id, checkedIn: false });
    expect(['pending', 'confirmed']).toContain(r.json.status);
    const done = await waitFor(async () => (await api('GET', `/tickets/${buy.json.ticketId}`)).json, (j) => j.status === 'confirmed');
    expect(done.checkedIn).toBe(false);

    // checkedIn reflete checked_in_at (marcado pela F05).
    await pool.query('UPDATE tickets SET checked_in_at = now() WHERE id = $1', [buy.json.ticketId]);
    expect((await api('GET', `/tickets/${buy.json.ticketId}`)).json.checkedIn).toBe(true);
  });

  it('ingresso comprado pela vitrine é consultável pela API com o mesmo code e status', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '2' });
    const p = new Client(srv.url);
    await p.login(PARTICIPANT);
    expect((await p.post(`/events/${id}/purchase`, { cardNumber: CARD_SLOW_OK })).status).toBe(303);
    const { rows } = await pool.query(`SELECT id, code, status FROM tickets WHERE event_id = $1`, [id]);
    expect(rows).toHaveLength(1);
    const r = await api('GET', `/tickets/${rows[0].id}`);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ticketId: rows[0].id, code: rows[0].code, eventId: id, status: rows[0].status, checkedIn: false });
  });

  it('inexistente → 404 {"error":"ticket_not_found"}', async () => {
    const r = await api('GET', '/tickets/tkt_nao_existe');
    expect(r.status).toBe(404);
    expect(r.json).toEqual({ error: 'ticket_not_found' });
    expect(r.contentType).toMatch(/^application\/json/);
  });
});
