import { managePath, registerManageSection } from '../events/manage.js';
import { formatDateTime } from '../web/format.js';
import { html } from '../web/html.js';

let registered = false;

/**
 * F06 — seção "cancel" (ordem 30) da página de gestão:
 * publicado → formulário "Cancelar evento" com aviso de irreversível;
 * cancelado → "Evento cancelado em <data>"; rascunho → nada.
 */
export function registerCancelSection(): void {
  if (registered) return;
  registered = true;
  registerManageSection({
    id: 'cancel',
    order: 30,
    render({ event }) {
      if (event.status === 'published') {
        return html`<section class="card" id="cancelar">
          <h2>Cancelar evento</h2>
          <p class="error">Atenção: o cancelamento é irreversível. O evento sai da vitrine e da API, ingressos confirmados são estornados e pendentes são cancelados.</p>
          <form method="post" action="${managePath(event.id)}/cancel">
            <button type="submit">Cancelar evento</button>
          </form>
        </section>`;
      }
      if (event.status === 'cancelled') {
        const when = event.cancelledAt ? formatDateTime(event.cancelledAt) : '';
        return html`<section class="card" id="cancelar">
          <p data-cancelled-at="${event.cancelledAt ? event.cancelledAt.toISOString() : ''}">Evento cancelado em ${when}</p>
        </section>`;
      }
      return html``;
    },
  });
}
