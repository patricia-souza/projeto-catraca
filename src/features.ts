import type { Express } from 'express';
import { organizerRouter } from './events/routes.js';
import { publicEventsRouter } from './events/public.js';
import { registerSalesHooks } from './sales/hooks.js';
import { salesRouter } from './sales/routes.js';
import { checkinRouter } from './checkin/routes.js';
import { registerCheckinSections } from './checkin/sections.js';

/**
 * Ponto único onde cada feature pluga suas rotas.
 * 'early': antes do urlencoded/sessão (APIs com parser próprio).
 * 'web':   depois da sessão (páginas HTML).
 */
export function registerFeatures(app: Express, phase: 'early' | 'web'): void {
  if (phase === 'early') {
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
}
