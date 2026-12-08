/** Fuso do produto: America/Sao_Paulo, sem horário de verão (−03:00). */
export const TZ_OFFSET = '-03:00';
const OFFSET_MS = -3 * 60 * 60 * 1000;

/** "R$ 1.234,50" com espaço comum (sem NBSP). */
export function formatBRL(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const reais = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const centavos = String(abs % 100).padStart(2, '0');
  return `${negative ? '-' : ''}R$ ${reais},${centavos}`;
}

/** Converte "100", "100,00", "100.5", "1.234,56" em centavos; null se inválido. */
export function parseReaisToCents(input: string): number | null {
  const s = input.trim();
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(s)) return null;
  let normalized: string;
  if (s.includes(',')) normalized = s.replace(/\./g, '').replace(',', '.');
  else normalized = s;
  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100);
}

/** ISO 8601 com offset −03:00, ex.: 2026-12-05T21:00:00-03:00 */
export function toIsoLocal(d: Date): string {
  const shifted = new Date(d.getTime() + OFFSET_MS);
  return shifted.toISOString().slice(0, 19) + TZ_OFFSET;
}

/** Valor para <input type="datetime-local">: 2026-12-05T21:00 */
export function toDatetimeLocalValue(d: Date): string {
  return toIsoLocal(d).slice(0, 16);
}

/** Lê "2026-12-05T21:00" (horário de Brasília) ou ISO com offset. null se inválido. */
export function parseDatetimeLocal(input: string): Date | null {
  const s = input.trim();
  let iso: string;
  let local = false;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) { iso = `${s}:00${TZ_OFFSET}`; local = true; }
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) { iso = `${s}${TZ_OFFSET}`; local = true; }
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(s)) iso = s;
  else return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  // Rejeita datas inexistentes (ex.: 30/02), que o Date "rolaria" para o mês seguinte.
  if (local && toIsoLocal(d).slice(0, 16) !== s.slice(0, 16)) return null;
  if (!local) {
    const [y, m, day] = s.slice(0, 10).split('-').map(Number);
    const check = new Date(Date.UTC(y, m - 1, day));
    if (check.getUTCMonth() !== m - 1 || check.getUTCDate() !== day) return null;
  }
  return d;
}

/** "05/12/2026 21:00" no horário de Brasília */
export function formatDateTime(d: Date): string {
  const iso = toIsoLocal(d);
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)} ${iso.slice(11, 16)}`;
}
