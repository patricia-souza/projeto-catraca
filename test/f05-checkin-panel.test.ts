import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, ORG_A, ORG_B, PARTICIPANT, startTestServer, type TestServer } from './helpers/server.js';
import { createPublishedEvent, eventForm } from './helpers/events.js';
import { waitFor } from './helpers/wait.js';
import { purchaseTicket } from '../src/sales/purchase.js';
import { getTicket, type TicketRecord, type TicketStatus } from '../src/sales/tickets.js';
import { pool } from '../src/db/pool.js';

let srv: TestServer;
let orgA: Client;
let orgB: Client;
beforeAll(async () => {
  srv = await startTestServer();
  orgA = new Client(srv.url);
  await orgA.login(ORG_A);
  orgB = new Client(srv.url);
  await orgB.login(ORG_B);
});
afterAll(async () => {
  await srv.close();
});

const CARD_OK = '4000000000000001';
const CARD_DECLINE = '4000000000000002';
const CARD_SLOW_OK = '4000000000000003';

async function buy(eventId: string, card: string, channel: 'web' | 'partner' = 'partner'): Promise<TicketRecord> {
  return purchaseTicket({ eventId, buyerEmail: 'comprador@example.com', cardNumber: card, channel });
}
async function settle(t: TicketRecord, status: TicketStatus): Promise<void> {
  await waitFor(async () => (await getTicket(t.id))!.status, (s) => s === status);
}
/** Mantém o ingresso pendente: adia a resposta do gateway. */
async function holdPending(t: TicketRecord): Promise<void> {
  await pool.query(`UPDATE payment_responses SET respond_at = now() + interval '1 hour' WHERE ticket_id = $1`, [t.id]);
}

function checkinResult(text: string): string | null {
  const m = /<p class="checkin-result" data-checkin-result>([^<]*)<\/p>/.exec(text);
  return m ? m[1] : null;
}
async function checkin(c: Client, eventId: string, code: string) {
  const r = await c.post(`/org/events/${eventId}/checkin`, { code });
  return { status: r.status, text: r.text, message: checkinResult(r.text) };
}

const LABELS: Record<string, string> = {
  confirmed: 'Confirmados',
  pending: 'Pendentes',
  checkins: 'Check-ins',
  available: 'Vagas disponíveis',
  revenue: 'Receita',
  refunded: 'Estornados',
};
async function panel(eventId: string): Promise<Record<string, string>> {
  const r = await orgA.get(`/org/events/${eventId}`);
  expect(r.status).toBe(200);
  expect(r.text).toContain('Painel');
  const out: Record<string, string> = {};
  for (const [key, label] of Object.entries(LABELS)) {
    const m = new RegExp(`<dt>${label}</dt><dd data-metric="${key}">([^<]*)</dd>`).exec(r.text);
    expect(m, `métrica ${key}`).not.toBeNull();
    out[key] = m![1];
  }
  return out;
}

describe('F05 — check-in (R10)', () => {
  it('F05-AC1: cada mensagem exata, na ordem da lista', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '10' });
    const other = await createPublishedEvent(orgA, { capacity: '2' });
    const ok = await buy(id, CARD_OK, 'web');
    const ok2 = await buy(id, CARD_OK, 'partner');
    const declined = await buy(id, CARD_DECLINE);
    const pending = await buy(id, CARD_SLOW_OK);
    await holdPending(pending);
    const fromOther = await buy(other, CARD_OK);
    await Promise.all([settle(ok, 'confirmed'), settle(ok2, 'confirmed'), settle(declined, 'declined'), settle(fromOther, 'confirmed')]);

    // 1. inválido / outro evento
    expect((await checkin(orgA, id, 'ZZZZZZZZ')).message).toBe('Ingresso inválido para este evento');
    expect((await checkin(orgA, id, '')).message).toBe('Ingresso inválido para este evento');
    expect((await checkin(orgA, id, fromOther.code)).message).toBe('Ingresso inválido para este evento');
    // 3. não confirmado (pendente e recusado)
    expect((await checkin(orgA, id, pending.code)).message).toBe('Ingresso não confirmado');
    expect((await checkin(orgA, id, declined.code)).message).toBe('Ingresso não confirmado');
    // 5. entrada liberada (código normalizado: espaços e minúsculas) e 4. já utilizado
    const first = await checkin(orgA, id, `  ${ok.code.toLowerCase()} `);
    expect(first.status).toBe(200);
    expect(first.message).toBe('Entrada liberada');
    expect(first.text).toContain('name="code"');
    expect((await getTicket(ok.id))!.checkedInAt).not.toBeNull();
    expect((await checkin(orgA, id, ok.code)).message).toBe('Ingresso já utilizado');

    // 2. evento cancelado (status ajustado por SQL; cancelamento é da F06) vem antes de não confirmado/já usado
    await pool.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [id]);
    expect((await checkin(orgA, id, ok2.code)).message).toBe('Evento cancelado');
    expect((await checkin(orgA, id, ok.code)).message).toBe('Evento cancelado');
    expect((await checkin(orgA, id, pending.code)).message).toBe('Evento cancelado');
    // inválido continua vindo primeiro
    expect((await checkin(orgA, id, fromOther.code)).message).toBe('Ingresso inválido para este evento');
    expect((await getTicket(ok2.id))!.checkedInAt).toBeNull();
    const p = await panel(id);
    expect(p.available).toBe('0');
  });

  it('check-ins simultâneos do mesmo código liberam uma única entrada', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '2' });
    const t = await buy(id, CARD_OK);
    await settle(t, 'confirmed');
    const results = await Promise.all(Array.from({ length: 8 }, () => checkin(orgA, id, t.code)));
    const msgs = results.map((r) => r.message);
    expect(msgs.filter((m) => m === 'Entrada liberada')).toHaveLength(1);
    expect(msgs.filter((m) => m === 'Ingresso já utilizado')).toHaveLength(7);
  });
});

describe('F05 — painel (R12)', () => {
  it('F05-AC2 / CF-10: conta vitrine e API; receita usa o preço pago; check-ins; estornados', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '5', price: '100,00' });
    expect(await panel(id)).toEqual({ confirmed: '0', pending: '0', checkins: '0', available: '5', revenue: 'R$ 0,00', refunded: '0' });

    const web = await buy(id, CARD_OK, 'web');
    const pend = await buy(id, CARD_SLOW_OK, 'partner');
    await holdPending(pend);
    await settle(web, 'confirmed');
    expect(await panel(id)).toEqual({ confirmed: '1', pending: '1', checkins: '0', available: '3', revenue: 'R$ 100,00', refunded: '0' });

    // troca de preço vale só para as compras seguintes
    expect((await orgA.post(`/org/events/${id}`, eventForm({ capacity: '5', price: '150,00' }))).status).toBe(303);
    const api = await buy(id, CARD_OK, 'partner');
    const declined = await buy(id, CARD_DECLINE, 'web');
    await Promise.all([settle(api, 'confirmed'), settle(declined, 'declined')]);
    expect((await checkin(orgA, id, web.code)).message).toBe('Entrada liberada');
    expect(await panel(id)).toEqual({ confirmed: '2', pending: '1', checkins: '1', available: '2', revenue: 'R$ 250,00', refunded: '0' });

    // estornado (status da F06, ajustado por SQL): sai de confirmados e da receita
    await pool.query(`UPDATE tickets SET status = 'refunded' WHERE id = $1`, [api.id]);
    expect(await panel(id)).toEqual({ confirmed: '1', pending: '1', checkins: '1', available: '3', revenue: 'R$ 100,00', refunded: '1' });
  });

  it('receita com milhar usa formatBRL', async () => {
    const id = await createPublishedEvent(orgA, { capacity: '3', price: '1.200,50' });
    const a = await buy(id, CARD_OK);
    const b = await buy(id, CARD_OK, 'web');
    await Promise.all([settle(a, 'confirmed'), settle(b, 'confirmed')]);
    expect((await panel(id)).revenue).toBe('R$ 2.401,00');
  });
});

describe('F05 — acesso (R13, CF-09, CF-13)', () => {
  it('B recebe 404 sem dados; participante 403; visitante 401; check-in não muda', async () => {
    const name = `Evento Secreto ${Date.now()}`;
    const id = await createPublishedEvent(orgA, { name, capacity: '3' });
    const t = await buy(id, CARD_OK);
    await settle(t, 'confirmed');

    const page = await orgB.get(`/org/events/${id}`);
    expect(page.status).toBe(404);
    const post = await checkin(orgB, id, t.code);
    expect(post.status).toBe(404);
    for (const text of [page.text, post.text]) {
      expect(text).not.toContain(name);
      expect(text).not.toContain('data-metric');
      expect(text).not.toContain('data-checkin-result');
    }
    expect((await checkin(orgB, 'evt_nao_existe', t.code)).status).toBe(404);

    const participant = new Client(srv.url);
    await participant.login(PARTICIPANT);
    const pr = await checkin(participant, id, t.code);
    expect(pr.status).toBe(403);
    expect(pr.text).not.toContain(name);

    const visitor = new Client(srv.url);
    const vr = await checkin(visitor, id, t.code);
    expect(vr.status).toBe(401);
    expect(vr.text).not.toContain(name);

    expect((await getTicket(t.id))!.checkedInAt).toBeNull();
    // o dono continua conseguindo
    expect((await checkin(orgA, id, t.code)).message).toBe('Entrada liberada');
  });

  it('CF-09: seções de check-in e painel aparecem na página de gestão do dono', async () => {
    const id = await createPublishedEvent(orgA);
    const r = await orgA.get(`/org/events/${id}`);
    expect(r.text).toContain(`action="/org/events/${id}/checkin"`);
    expect(r.text).toContain('name="code"');
    expect(r.text).not.toContain('data-checkin-result');
    expect(r.text.indexOf('id="checkin"')).toBeLessThan(r.text.indexOf('id="painel"'));
  });
});
