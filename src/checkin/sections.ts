import { managePath, registerManageSection } from '../events/manage.js';
import { formatBRL } from '../web/format.js';
import { html } from '../web/html.js';
import { getPanel } from './service.js';

let registered = false;

/** F05: seções de check-in (ordem 10) e painel (ordem 20) na página de gestão (R04). */
export function registerCheckinSections(): void {
  if (registered) return;
  registered = true;

  registerManageSection({
    id: 'checkin',
    order: 10,
    render: ({ event, messages }) => html`<section class="card" id="checkin">
      <h2>Check-in</h2>
      <form method="post" action="${managePath(event.id)}/checkin">
        <label>Código do ingresso <input name="code" required autocomplete="off" autocapitalize="characters"></label>
        <button type="submit">Fazer check-in</button>
      </form>
      ${messages.checkin ? html`<p class="checkin-result" data-checkin-result>${messages.checkin}</p>` : ''}
    </section>`,
  });

  registerManageSection({
    id: 'panel',
    order: 20,
    async render({ event }) {
      const p = await getPanel(event.id);
      const metrics: [string, string, string | number][] = [
        ['Confirmados', 'confirmed', p.confirmed],
        ['Pendentes', 'pending', p.pending],
        ['Check-ins', 'checkins', p.checkins],
        ['Vagas disponíveis', 'available', p.available],
        ['Receita', 'revenue', formatBRL(p.revenueCents)],
        ['Estornados', 'refunded', p.refunded],
      ];
      return html`<section class="card" id="painel">
      <h2>Painel</h2>
      <dl class="panel">
        ${metrics.map(([label, key, value]) => html`<dt>${label}</dt><dd data-metric="${key}">${value}</dd>`)}
      </dl>
    </section>`;
    },
  });
}
