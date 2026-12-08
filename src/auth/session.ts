import type { NextFunction, Request, Response } from 'express';
import { pool } from '../db/pool.js';
import { newToken } from '../ids.js';

export type Role = 'organizer' | 'participant';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser | null;
      sessionToken?: string | null;
    }
  }
}

export const SESSION_COOKIE = 'catraca_sid';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}

export async function loadSession(req: Request, _res: Response, next: NextFunction): Promise<void> {
  req.user = null;
  req.sessionToken = null;
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) {
    const { rows } = await pool.query<SessionUser>(
      `SELECT u.id, u.name, u.email, u.role
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token = $1 AND s.expires_at > now()`,
      [token],
    );
    if (rows[0]) {
      req.user = rows[0];
      req.sessionToken = token;
    }
  }
  next();
}

export async function startSession(res: Response, userId: string): Promise<void> {
  const token = newToken();
  await pool.query(
    `INSERT INTO sessions(token, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [token, userId, SESSION_TTL_MS / 1000],
  );
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: SESSION_TTL_MS, path: '/' });
}

export async function endSession(req: Request, res: Response): Promise<void> {
  if (req.sessionToken) await pool.query('DELETE FROM sessions WHERE token = $1', [req.sessionToken]);
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}
