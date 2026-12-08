import express, { type NextFunction, type Request, type Response } from 'express';
import { authRouter } from './auth/routes.js';
import { loadSession } from './auth/session.js';
import { pool } from './db/pool.js';
import { html } from './web/html.js';
import { layout } from './web/layout.js';
import { registerFeatures } from './features.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);

  app.get('/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  });

  // Rotas que precisam de parser próprio (ex.: API de parceiros) registram-se antes dos parsers globais.
  registerFeatures(app, 'early');

  app.use(express.urlencoded({ extended: false }));
  app.use(loadSession);
  app.use(authRouter);

  registerFeatures(app, 'web');

  app.use((req, res) => {
    res.status(404).type('html').send(layout({ title: 'Página não encontrada', user: req.user }, html`<p><a href="/">Voltar à vitrine</a></p>`));
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    if (res.headersSent) return;
    res.status(500).type('html').send(layout({ title: 'Erro interno', user: req.user }, html`<p>Tente novamente.</p>`));
  });

  return app;
}
