import type { Request, Response } from 'express';
import type { SessionUser } from '../auth/session.js';
import { formatBRL, formatDateTime, toDatetimeLocalValue } from '../web/format.js';
import { html, type Raw } from '../web/html.js';
import { layout } from '../web/layout.js';
import { STATUS_LABEL, type EventRecord } from './repo.js';

/**
 * Ponto de extensão da página de gestão (R04): cada feature registra uma seção
 * (check-in, painel, cancelamento…). `messages` carrega o resultado da última ação da seção.
 */
export interface ManageSectionContext {
  event: EventRecord;
  user: SessionUser;
  messages: Record<string, string | undefined>;
}
export interface ManageSection {
  id: string;
  order: number;
  render(ctx: ManageSectionContext): Promise<Raw> | Raw;
}

const sections: ManageSection[] = [];
export function registerManageSection(section: ManageSection): void {
  if (sections.some((s) => s.id === section.id)) return;
  sections.push(section);
  sections.sort((a, b) => a.order - b.order);
}

export function managePath(eventId: string): string {
  return `/org/events/${encodeURIComponent(eventId)}`;
}

export function eventFormFields(values: Partial<Record<'name' | 'venue' | 'startsAt' | 'capacity' | 'price', string>>) {
  return html`
    <label>Nome <input name="name" required value="${values.name ?? ''}"></label>
    <label>Início (horário de Brasília) <input name="startsAt" type="datetime-local" required value="${values.startsAt ?? ''}"></label>
    <label>Local <input name="venue" required value="${values.venue ?? ''}"></label>
    <label>Lotação <input name="capacity" type="number" min="1" step="1" required value="${values.capacity ?? ''}"></label>
    <label>Preço (R$) <input name="price" inputmode="decimal" required value="${values.price ?? ''}" placeholder="100,00"></label>`;
}

export function eventToFormValues(ev: EventRecord) {
  return {
    name: ev.name,
    venue: ev.venue,
    startsAt: toDatetimeLocalValue(ev.startsAt),
    capacity: String(ev.capacity),
    price: (ev.priceCents / 100).toFixed(2).replace('.', ','),
  };
}

export interface ManagePageOptions {
  status?: number;
  notice?: string | null;
  error?: string | null;
  formValues?: Partial<Record<'name' | 'venue' | 'startsAt' | 'capacity' | 'price', string>>;
  messages?: Record<string, string | undefined>;
}

/** Renderiza a página de gestão do evento. Só deve ser chamada com evento do próprio organizador. */
export async function renderManagePage(req: Request, res: Response, event: EventRecord, opts: ManagePageOptions = {}): Promise<void> {
  const user = req.user!;
  const ctx: ManageSectionContext = { event, user, messages: opts.messages ?? {} };
  const rendered = await Promise.all(sections.map((s) => s.render(ctx)));
  const editable = event.status !== 'cancelled';

  const body = html`
    <p><a href="/org">← Meus eventos</a></p>
    <section class="card" id="detalhes">
      <p><strong>Status:</strong> <span data-status="${event.status}">${STATUS_LABEL[event.status]}</span></p>
      <p><strong>Início:</strong> ${formatDateTime(event.startsAt)} · <strong>Local:</strong> ${event.venue}</p>
      <p><strong>Lotação:</strong> ${event.capacity} · <strong>Preço:</strong> ${formatBRL(event.priceCents)}</p>
      ${event.status === 'published' ? html`<p>Página pública: <a href="/events/${event.id}">/events/${event.id}</a></p>` : ''}
      ${event.status === 'draft'
        ? html`<form method="post" action="${managePath(event.id)}/publish"><button type="submit">Publicar evento</button></form>`
        : ''}
      ${event.status === 'cancelled' ? html`<p class="error">Evento cancelado: não pode ser editado nem republicado.</p>` : ''}
    </section>
    ${editable
      ? html`<section class="card" id="editar">
          <h2>Editar evento</h2>
          <form method="post" action="${managePath(event.id)}">
            ${eventFormFields(opts.formValues ?? eventToFormValues(event))}
            <button type="submit">Salvar alterações</button>
          </form>
        </section>`
      : ''}
    ${rendered}`;

  res
    .status(opts.status ?? 200)
    .type('html')
    .send(layout({ title: event.name, user, notice: opts.notice, error: opts.error }, body));
}
