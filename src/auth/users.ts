import bcrypt from 'bcryptjs';
import { pool } from '../db/pool.js';
import { newId } from '../ids.js';
import type { Role, SessionUser } from './session.js';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export class EmailTakenError extends Error {}

export async function createUser(input: {
  name: string;
  email: string;
  password: string;
  role: Role;
  id?: string;
}): Promise<SessionUser> {
  const id = input.id ?? newId('usr');
  const email = normalizeEmail(input.email);
  try {
    await pool.query(
      'INSERT INTO users(id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)',
      [id, input.name.trim(), email, await hashPassword(input.password), input.role],
    );
  } catch (err) {
    if ((err as { code?: string }).code === '23505') throw new EmailTakenError();
    throw err;
  }
  return { id, name: input.name.trim(), email, role: input.role };
}

export async function verifyCredentials(email: string, password: string): Promise<SessionUser | null> {
  const { rows } = await pool.query<SessionUser & { password_hash: string }>(
    'SELECT id, name, email, role, password_hash FROM users WHERE email = $1',
    [normalizeEmail(email)],
  );
  const row = rows[0];
  if (!row || !(await bcrypt.compare(password, row.password_hash))) return null;
  return { id: row.id, name: row.name, email: row.email, role: row.role };
}
