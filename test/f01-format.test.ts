import { describe, expect, it } from 'vitest';
import { formatBRL, parseDatetimeLocal, parseReaisToCents, toIsoLocal } from '../src/web/format.js';
import { html, raw } from '../src/web/html.js';

describe('F01 — utilitários', () => {
  it('escapa HTML', () => {
    expect(html`<p>${'<script>'}</p>`.value).toBe('<p>&lt;script&gt;</p>');
    expect(html`<p>${raw('<b>')}</p>`.value).toBe('<p><b></p>');
  });
  it('formata reais sem NBSP', () => {
    expect(formatBRL(35000)).toBe('R$ 350,00');
    expect(formatBRL(123456)).toBe('R$ 1.234,56');
    expect(formatBRL(0)).toBe('R$ 0,00');
  });
  it('lê reais', () => {
    expect(parseReaisToCents('100')).toBe(10000);
    expect(parseReaisToCents('100,00')).toBe(10000);
    expect(parseReaisToCents('150.5')).toBe(15050);
    expect(parseReaisToCents('1.234,56')).toBe(123456);
    expect(parseReaisToCents('abc')).toBeNull();
    expect(parseReaisToCents('-5')).toBeNull();
  });
  it('datas em −03:00', () => {
    const d = parseDatetimeLocal('2026-12-05T21:00')!;
    expect(toIsoLocal(d)).toBe('2026-12-05T21:00:00-03:00');
    expect(parseDatetimeLocal('ontem')).toBeNull();
    expect(parseDatetimeLocal('2027-02-30T20:00')).toBeNull();
    expect(parseDatetimeLocal('2027-02-28T25:00')).toBeNull();
    expect(parseDatetimeLocal('2028-02-29T20:00')).not.toBeNull();
    expect(parseDatetimeLocal('2027-02-30T20:00:00-03:00')).toBeNull();
  });
});
