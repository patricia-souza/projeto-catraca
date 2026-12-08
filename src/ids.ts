import { randomBytes, randomInt } from 'node:crypto';

const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

export function newId(prefix: string, size = 10): string {
  let s = '';
  for (let i = 0; i < size; i++) s += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
  return `${prefix}_${s}`;
}

export function newToken(): string {
  return randomBytes(32).toString('hex');
}
