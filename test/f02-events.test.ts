import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, ORG_A, ORG_B, PARTICIPANT, startTestServer, type TestServer } from './helpers/server.js';
import { createEvent, createPublishedEvent, daysFromNow, eventForm } from './helpers/events.js';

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

describe('F02 — gestão de eventos', () => {
  it('F02-AC1/AC3: evento nasce rascunho e fica fora da vitrine; publicado aparece (R02)', async () => {
    const name = `Jazz Rascunho ${Date.now()}`;
    const id = await createEvent(orgA, { name });
    const manage = await orgA.get(`/org/events/${id}`);
    expect(manage.status).toBe(200);
    expect(manage.text).toContain('Rascunho');
    const visitor = new Client(srv.url);
    expect((await visitor.get('/')).text).not.toContain(name);
    expect((await visitor.get(`/events/${id}`)).status).toBe(404);

    expect((await orgA.post(`/org/events/${id}/publish`)).status).toBe(303);
    expect((await orgA.get(`/org/events/${id}`)).text).toContain('Publicado');
    expect((await visitor.get('/')).text).toContain(name);
    expect((await visitor.get(`/events/${id}`)).status).toBe(200);
  });

  it('F02-AC1: campos inválidos são rejeitados (R01)', async () => {
    const cases = [
      { name: '' },
      { venue: '' },
      { capacity: '0' },
      { capacity: '2.5' },
      { capacity: 'abc' },
      { price: '0' },
      { price: '0,00' },
      { price: '-10' },
      { startsAt: 'amanhã' },
      { startsAt: '2027-02-30T20:00' },
      { startsAt: '2027-13-01T20:00' },
      { capacity: '99999999999' },
      { capacity: '100001' },
      { price: '99999999999' },
      { price: '1000000,01' },
    ];
    for (const c of cases) {
      const r = await orgA.post('/org/events', eventForm(c));
      expect(r.status, JSON.stringify(c)).toBe(422);
    }
  });

  it('F02-AC2: data no passado é rejeitada ao criar e ao editar (R01)', async () => {
    const r = await orgA.post('/org/events', eventForm({ startsAt: daysFromNow(-1) }));
    expect(r.status).toBe(422);
    expect(r.text).toContain('precisa estar no futuro');

    const id = await createEvent(orgA);
    const e = await orgA.post(`/org/events/${id}`, eventForm({ startsAt: daysFromNow(-1) }));
    expect(e.status).toBe(422);
    expect(e.text).toContain('precisa estar no futuro');
  });

  it('F02-AC4: página de gestão com URL própria permite editar (R04)', async () => {
    const id = await createPublishedEvent(orgA, { name: 'Antes' });
    const r = await orgA.post(`/org/events/${id}`, eventForm({ name: 'Depois', capacity: '10', price: '150,00' }));
    expect(r.status).toBe(303);
    const page = await orgA.get(`/org/events/${id}`);
    expect(page.text).toContain('Depois');
    expect(page.text).toContain('R$ 150,00');
  });

  it('F02-AC5 / CF-01: organizador só vê os próprios eventos, nem por URL direta (R13)', async () => {
    const name = `Evento Secreto A ${Date.now()}`;
    const id = await createEvent(orgA, { name });
    expect((await orgA.get('/org')).text).toContain(name);
    expect((await orgB.get('/org')).text).not.toContain(name);

    const direct = await orgB.get(`/org/events/${id}`);
    expect(direct.status).toBe(404);
    expect(direct.text).not.toContain(name);
    expect((await orgB.post(`/org/events/${id}`, eventForm({ name: 'hack' }))).status).toBe(404);
    expect((await orgB.post(`/org/events/${id}/publish`)).status).toBe(404);
    expect((await orgA.get(`/org/events/${id}`)).text).toContain(name);
    expect((await orgA.get(`/org/events/${id}`)).text).toContain('Rascunho');

    const participant = new Client(srv.url);
    await participant.login(PARTICIPANT);
    const p = await participant.get(`/org/events/${id}`);
    expect(p.status).toBe(403);
    expect(p.text).not.toContain(name);

    const visitor = new Client(srv.url);
    const v = await visitor.get(`/org/events/${id}`);
    expect(v.status).toBe(303);
    expect(v.location).toContain('/login');
    expect((await visitor.post(`/org/events/${id}/publish`)).status).toBe(401);
  });

  it('organizador da seed entra direto na área de organizador (CF-01)', async () => {
    const c = new Client(srv.url);
    const r = await c.login(ORG_A);
    expect(r.location).toBe('/org');
    expect((await c.get('/org')).text).toContain('Meus eventos');
  });
});
