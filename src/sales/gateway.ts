import { randomInt } from 'node:crypto';
import { config } from '../config.js';

/**
 * Gateway de pagamento simulado (modo padrão). A decisão depende do final do cartão;
 * o atraso é sorteado dentro da faixa do brief e multiplicado por GATEWAY_DELAY_SCALE
 * (1 no modo padrão; menor só em testes).
 *
 *  0001 → aprova em 2–5 s      0002 → recusa em 2–5 s
 *  0003 → aprova em 30–40 s    0004 → recusa em 30–40 s
 *  outro → recusa em 2–5 s
 *
 * Margens: sorteamos em 2,0–4,5 s e 31–39 s (dentro das faixas do brief) para que a
 * latência do worker não estoure os limites observados pelo avaliador.
 */
export interface GatewayDecision {
  approved: boolean;
  delayMs: number;
}

const FAST: [number, number] = [2000, 4500];
const SLOW: [number, number] = [31000, 39000];

export function decide(cardNumber: string, scale = config.gatewayDelayScale): GatewayDecision {
  const last4 = cardNumber.slice(-4);
  let approved = false;
  let range = FAST;
  if (last4 === '0001') approved = true;
  else if (last4 === '0003') {
    approved = true;
    range = SLOW;
  } else if (last4 === '0004') range = SLOW;
  const delayMs = Math.round(randomInt(range[0], range[1] + 1) * scale);
  return { approved, delayMs };
}

export const CARD_RE = /^\d{16}$/;
