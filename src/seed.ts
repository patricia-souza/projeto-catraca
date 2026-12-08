import { pool } from './db/pool.js';
import { hashPassword, normalizeEmail } from './auth/users.js';
import type { Role } from './auth/session.js';

/** Contas fixas da seed (documentadas no README). */
export const SEED_USERS: { id: string; name: string; email: string; password: string; role: Role }[] = [
  { id: 'usr_org_a', name: 'Organizadora A', email: 'org.a@catraca.dev', password: 'catraca123', role: 'organizer' },
  { id: 'usr_org_b', name: 'Organizador B', email: 'org.b@catraca.dev', password: 'catraca123', role: 'organizer' },
  { id: 'usr_participante', name: 'Participante Seed', email: 'participante@catraca.dev', password: 'catraca123', role: 'participant' },
];

/** Idempotente: pode rodar quantas vezes for preciso. Reafirma nome, papel e senha das contas da seed. */
export async function seed(): Promise<void> {
  for (const u of SEED_USERS) {
    await pool.query(
      `INSERT INTO users(id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role`,
      [u.id, u.name, normalizeEmail(u.email), await hashPassword(u.password), u.role],
    );
  }
}
