import type { NextFunction, Request, Response } from 'express';
import { html } from '../web/html.js';
import { layout } from '../web/layout.js';
import type { Role } from './session.js';

const ROLE_LABEL: Record<Role, string> = { organizer: 'organizadores', participant: 'participantes' };

/**
 * Exige sessão com o papel indicado.
 * Visitante: GET → redireciona para /login?next=…; outros métodos → 401.
 * Papel errado: 403 "Acesso negado", sem nenhum dado do recurso.
 */
export function requireRole(role: Role) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      if (req.method === 'GET') {
        res.redirect(303, `/login?next=${encodeURIComponent(req.originalUrl)}`);
      } else {
        res
          .status(401)
          .type('html')
          .send(layout({ title: 'Entre para continuar', user: null }, html`<p><a href="/login">Entrar</a></p>`));
      }
      return;
    }
    if (req.user.role !== role) {
      res
        .status(403)
        .type('html')
        .send(
          layout(
            { title: 'Acesso negado', user: req.user },
            html`<p>Esta área é restrita a ${ROLE_LABEL[role]}.</p>`,
          ),
        );
      return;
    }
    next();
  };
}
