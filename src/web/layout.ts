import type { SessionUser } from '../auth/session.js';
import { html, type Raw } from './html.js';

export interface LayoutOptions {
  title: string;
  user?: SessionUser | null;
  notice?: string | null;
  error?: string | null;
}

export function layout(opts: LayoutOptions, body: Raw): string {
  const { title, user } = opts;
  const nav = html`
    <nav>
      <a href="/">Vitrine</a>
      ${user?.role === 'participant' ? html`<a href="/my-tickets">Meus ingressos</a>` : ''}
      ${user?.role === 'organizer' ? html`<a href="/org">Área do organizador</a>` : ''}
      <span class="spacer"></span>
      ${user
        ? html`<span class="who">${user.name} (${user.role === 'organizer' ? 'organizador' : 'participante'})</span>
            <form method="post" action="/logout" class="inline"><button type="submit">Sair</button></form>`
        : html`<a href="/login">Entrar</a> <a href="/signup">Criar conta</a>`}
    </nav>`;
  return html`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Catraca</title>
<style>
  body{font-family:system-ui,sans-serif;max-width:880px;margin:0 auto;padding:0 16px 48px;color:#1d1d1f}
  nav{display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid #ddd;margin-bottom:16px}
  nav .spacer{flex:1} .inline{display:inline} .who{color:#555}
  .notice{background:#e8f5e9;border:1px solid #a5d6a7;padding:8px 12px;border-radius:6px}
  .error{background:#ffebee;border:1px solid #ef9a9a;padding:8px 12px;border-radius:6px}
  table{border-collapse:collapse;width:100%} td,th{border-bottom:1px solid #eee;padding:6px;text-align:left}
  label{display:block;margin:8px 0} input{padding:4px} .card{border:1px solid #ddd;border-radius:8px;padding:12px;margin:12px 0}
  .soldout{color:#b71c1c;font-weight:bold}
</style>
</head>
<body>
${nav}
<main>
<h1>${title}</h1>
${opts.notice ? html`<p class="notice" role="status">${opts.notice}</p>` : ''}
${opts.error ? html`<p class="error" role="alert">${opts.error}</p>` : ''}
${body}
</main>
</body>
</html>`.value;
}
