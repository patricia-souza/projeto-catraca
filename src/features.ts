import type { Express } from 'express';
import { html } from './web/html.js';
import { layout } from './web/layout.js';
import { requireRole } from './auth/guard.js';

/**
 * Ponto único onde cada feature pluga suas rotas.
 * 'early': antes do urlencoded/sessão (APIs com parser próprio).
 * 'web':   depois da sessão (páginas HTML).
 */
export function registerFeatures(app: Express, phase: 'early' | 'web'): void {
  if (phase === 'early') {
    return;
  }

  // F01: vitrine provisória e área do organizador protegida (substituídas pela F02)
  app.get('/', (req, res) => {
    res.type('html').send(layout({ title: 'Vitrine', user: req.user }, html`<p>Nenhum evento à venda.</p>`));
  });
  app.get('/org', requireRole('organizer'), (req, res) => {
    res.type('html').send(layout({ title: 'Área do organizador', user: req.user }, html`<p>Seus eventos aparecerão aqui.</p>`));
  });
}
