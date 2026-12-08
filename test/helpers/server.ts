import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../../src/app.js';
import { startBackgroundJobs } from '../../src/background.js';

export interface TestServer {
  url: string;
  close(): Promise<void>;
}

/** Sobe a app numa porta efêmera, com os jobs de fundo (worker do gateway). */
export async function startTestServer(): Promise<TestServer> {
  const server: Server = await new Promise((resolve) => {
    const s = createApp().listen(0, () => resolve(s));
  });
  const stops = startBackgroundJobs();
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    async close() {
      await Promise.all(stops.map((s) => s()));
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}

/** Cliente HTTP com cookie jar e sem seguir redirects. */
export class Client {
  private cookies = new Map<string, string>();
  constructor(private readonly base: string) {}

  private absorb(res: Response) {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const idx = pair.indexOf('=');
      const name = pair.slice(0, idx);
      const value = pair.slice(idx + 1);
      if (value === '' || /expires=Thu, 01 Jan 1970/i.test(c)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    const h: Record<string, string> = { ...extra };
    if (this.cookies.size) h.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    return h;
  }

  async get(path: string): Promise<{ status: number; text: string; location: string | null }> {
    const res = await fetch(this.base + path, { headers: this.headers(), redirect: 'manual' });
    this.absorb(res);
    return { status: res.status, text: await res.text(), location: res.headers.get('location') };
  }

  async post(path: string, form: Record<string, string> = {}): Promise<{ status: number; text: string; location: string | null }> {
    const res = await fetch(this.base + path, {
      method: 'POST',
      headers: this.headers({ 'content-type': 'application/x-www-form-urlencoded' }),
      body: new URLSearchParams(form).toString(),
      redirect: 'manual',
    });
    this.absorb(res);
    return { status: res.status, text: await res.text(), location: res.headers.get('location') };
  }

  async login(email: string, password = 'catraca123') {
    const r = await this.post('/login', { email, password });
    if (r.status !== 303) throw new Error(`login falhou para ${email}: ${r.status}`);
    return r;
  }
}

export const ORG_A = 'org.a@catraca.dev';
export const ORG_B = 'org.b@catraca.dev';
export const PARTICIPANT = 'participante@catraca.dev';
export const PARTNER_KEY = 'pk_test_catraca_2026';

export function uniqueEmail(prefix = 'user'): string {
  return `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@example.com`;
}
