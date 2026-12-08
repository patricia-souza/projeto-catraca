import type { Express } from 'express';
import { organizerRouter } from './events/routes.js';
import { publicEventsRouter } from './events/public.js';
import { registerSalesHooks } from './sales/hooks.js';
import { salesRouter } from './sales/routes.js';
import { partnerRouter } from './partner/routes.js';
import { checkinRouter } from './checkin/routes.js';
import { registerCheckinSections } from './checkin/sections.js';
import { cancelRouter } from './cancel/routes.js';
import { registerCancelSection } from './cancel/sections.js';

/**
 * Ponto único onde cada feature pluga suas rotas.
 * 'early': antes do urlencoded/sessão (APIs com parser próprio).
 * 'web':   depois da sessão (páginas HTML).
 */
export function registerFeatures(app: Express, phase: 'early' | 'web'): void {
  if (phase === 'early') {
    // F04: API de parceiros (JSON, chave X-Api-Key; parser próprio)
    app.use('/api/partner', partnerRouter);
    return;
  }

  // F02: vitrine, página pública e área do organizador
  app.use(publicEventsRouter);
  app.use(organizerRouter);

  // F03: página pública com compra, "Meus ingressos" e regra de lotação (R03)
  registerSalesHooks();
  app.use(salesRouter);

  // F05: check-in e painel na página de gestão (R10, R12)
  registerCheckinSections();
  app.use(checkinRouter);

  // F06: cancelamento de evento (seção "cancel" na gestão + POST /org/events/:id/cancel)
  registerCancelSection();
  app.use(cancelRouter);
}
