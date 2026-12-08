import { toDatetimeLocalValue } from '../../src/web/format.js';
import type { Client } from './server.js';

export function daysFromNow(days: number): string {
  return toDatetimeLocalValue(new Date(Date.now() + days * 86_400_000));
}

export interface EventFormOverrides {
  name?: string;
  venue?: string;
  startsAt?: string;
  capacity?: string;
  price?: string;
}

export function eventForm(o: EventFormOverrides = {}): Record<string, string> {
  return {
    name: o.name ?? `Evento ${Math.random().toString(36).slice(2, 7)}`,
    venue: o.venue ?? 'Bar do Teste',
    startsAt: o.startsAt ?? daysFromNow(30),
    capacity: o.capacity ?? '2',
    price: o.price ?? '100,00',
  };
}

/** Cria evento como o organizador logado no client; devolve o id. */
export async function createEvent(org: Client, o: EventFormOverrides = {}): Promise<string> {
  const r = await org.post('/org/events', eventForm(o));
  if (r.status !== 303 || !r.location) throw new Error(`criação falhou: ${r.status} ${r.text.slice(0, 300)}`);
  return decodeURIComponent(r.location.split('/org/events/')[1].split('?')[0]);
}

export async function createPublishedEvent(org: Client, o: EventFormOverrides = {}): Promise<string> {
  const id = await createEvent(org, o);
  const r = await org.post(`/org/events/${id}/publish`);
  if (r.status !== 303) throw new Error(`publicação falhou: ${r.status}`);
  return id;
}
