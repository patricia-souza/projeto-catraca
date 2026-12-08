import type { Express } from 'express';
import { organizerRouter } from './events/routes.js';
import { publicEventsRouter } from './events/public.js';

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
}
