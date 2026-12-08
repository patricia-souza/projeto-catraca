import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, ORG_A, ORG_B, PARTICIPANT, startTestServer, uniqueEmail, type TestServer } from './helpers/server.js';
import { seed } from '../src/seed.js';
import { pool } from '../src/db/pool.js';

let srv: TestServer;
beforeAll(async () => {
  srv = await startTestServer();
});
afterAll(async () => {
  await srv.close();
});

describe('F01 — contas, sessão e harness', () => {
  it('health responde', async () => {
    const r = await new Client(srv.url).get('/health');
    expect(r.status).toBe(200);
    expect(JSON.parse(r.text)).toEqual({ ok: true });
  });

  it('F01-AC4: participante cria conta, entra e sai', async () => {
    const c = new Client(srv.url);
    const email = uniqueEmail('novo');
    const r = await c.post('/signup', { name: 'Novo Participante', email, password: 'segredo1' });
    expect(r.status).toBe(303);
    const home = await c.get('/');
    expect(home.text).toContain('Novo Participante');
    expect(home.text).toContain('Meus ingressos');
    await c.post('/logout');
    expect((await c.get('/')).text).toContain('Entrar');
    const c2 = new Client(srv.url);
    expect((await c2.post('/login', { email, password: 'segredo1' })).status).toBe(303);
    expect((await c2.post('/login', { email, password: 'errada' })).status).toBe(401);
  });

  it('F01-AC4: e-mail duplicado e dados inválidos são rejeitados', async () => {
    const c = new Client(srv.url);
    const dup = await c.post('/signup', { name: 'X', email: PARTICIPANT, password: 'segredo1' });
    expect(dup.status).toBe(422);
    expect(dup.text).toContain('já está cadastrado');
    expect((await c.post('/signup', { name: 'X', email: 'nao-e-email', password: 'segredo1' })).status).toBe(422);
    expect((await c.post('/signup', { name: 'X', email: uniqueEmail(), password: '123' })).status).toBe(422);
  });

  it('F01-AC4: cadastro sempre cria participante (não há cadastro de organizador)', async () => {
    const c = new Client(srv.url);
    await c.post('/signup', { name: 'Quer ser org', email: uniqueEmail(), password: 'segredo1', role: 'organizer' });
    const r = await c.get('/org');
    expect(r.status).toBe(403);
  });

  it('F01-AC5: contas da seed entram; seed roda de novo sem erro', async () => {
    await seed();
    await seed();
    for (const email of [ORG_A, ORG_B, PARTICIPANT]) {
      const r = await new Client(srv.url).post('/login', { email, password: 'catraca123' });
      expect(r.status).toBe(303);
    }
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM users WHERE email LIKE '%@catraca.dev'");
    expect(rows[0].n).toBe(3);
  });

  it('F01-AC6: visitante vai ao login e participante recebe 403 na área de organizador', async () => {
    const visitor = new Client(srv.url);
    const r1 = await visitor.get('/org');
    expect(r1.status).toBe(303);
    expect(r1.location).toMatch(/^\/login\?next=/);

    const p = new Client(srv.url);
    await p.login(PARTICIPANT);
    const r2 = await p.get('/org');
    expect(r2.status).toBe(403);
    expect(r2.text).toContain('Acesso negado');

    const org = new Client(srv.url);
    await org.login(ORG_A);
    expect((await org.get('/org')).status).toBe(200);
  });

  it('login redireciona só para caminhos locais', async () => {
    const r = await new Client(srv.url).post('/login', { email: ORG_A, password: 'catraca123', next: '//evil.com' });
    expect(r.location).toBe('/org');
  });
});
