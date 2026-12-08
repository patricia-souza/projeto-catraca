import { Router, type Request } from 'express';
import { html } from '../web/html.js';
import { layout } from '../web/layout.js';
import { endSession, startSession, type SessionUser } from './session.js';
import { createUser, EMAIL_RE, EmailTakenError, verifyCredentials } from './users.js';

export const authRouter = Router();

/** Só aceita caminhos locais para evitar open redirect. */
function safeNext(value: unknown, user: SessionUser): string {
  if (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')) return value;
  return user.role === 'organizer' ? '/org' : '/';
}

function signupForm(values: { name?: string; email?: string } = {}) {
  return html`
    <form method="post" action="/signup">
      <label>Nome <input name="name" required value="${values.name ?? ''}"></label>
      <label>E-mail <input name="email" type="email" required value="${values.email ?? ''}"></label>
      <label>Senha (mínimo 6 caracteres) <input name="password" type="password" required minlength="6"></label>
      <button type="submit">Criar conta</button>
    </form>
    <p>Já tem conta? <a href="/login">Entrar</a></p>`;
}

function loginForm(req: Request, email = '') {
  const next = typeof req.query.next === 'string' ? req.query.next : typeof req.body?.next === 'string' ? req.body.next : '';
  return html`
    <form method="post" action="/login">
      <input type="hidden" name="next" value="${next}">
      <label>E-mail <input name="email" type="email" required value="${email}"></label>
      <label>Senha <input name="password" type="password" required></label>
      <button type="submit">Entrar</button>
    </form>
    <p>Participante novo? <a href="/signup">Criar conta</a></p>`;
}

authRouter.get('/signup', (req, res) => {
  res.type('html').send(layout({ title: 'Criar conta', user: req.user }, signupForm()));
});

authRouter.post('/signup', async (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const email = String(req.body?.email ?? '').trim();
  const password = String(req.body?.password ?? '');
  let error: string | null = null;
  if (!name) error = 'Informe o nome.';
  else if (!EMAIL_RE.test(email)) error = 'Informe um e-mail válido.';
  else if (password.length < 6) error = 'A senha precisa ter pelo menos 6 caracteres.';
  if (!error) {
    try {
      const user = await createUser({ name, email, password, role: 'participant' });
      await startSession(res, user.id);
      res.redirect(303, '/?welcome=1');
      return;
    } catch (err) {
      if (err instanceof EmailTakenError) error = 'Este e-mail já está cadastrado.';
      else throw err;
    }
  }
  res.status(422).type('html').send(layout({ title: 'Criar conta', user: req.user, error }, signupForm({ name, email })));
});

authRouter.get('/login', (req, res) => {
  res.type('html').send(layout({ title: 'Entrar', user: req.user }, loginForm(req)));
});

authRouter.post('/login', async (req, res) => {
  const email = String(req.body?.email ?? '');
  const user = await verifyCredentials(email, String(req.body?.password ?? ''));
  if (!user) {
    res
      .status(401)
      .type('html')
      .send(layout({ title: 'Entrar', user: null, error: 'E-mail ou senha inválidos.' }, loginForm(req, email)));
    return;
  }
  await startSession(res, user.id);
  res.redirect(303, safeNext(req.body?.next, user));
});

authRouter.post('/logout', async (req, res) => {
  await endSession(req, res);
  res.redirect(303, '/');
});
