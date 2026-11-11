/**
 * All money is stored and computed as integer centavos (1 PHP = 100 centavos).
 * Floating point is never used for stored amounts.
 */
export type Centavos = number;

export function assertCentavos(value: number, label = "amount"): Centavos {
  if (!Number.isInteger(value)) {
    throw new Error(`${label} must be an integer number of centavos, got ${value}`);
  }
  return value;
}

/** Round half away from zero. Used for every division that produces money. */
export function roundCentavos(value: number): Centavos {
  const rounded = Math.sign(value) * Math.round(Math.abs(value));
  return rounded === 0 ? 0 : rounded; // normalise -0
}

export function pesosToCentavos(pesos: number): Centavos {
  return roundCentavos(pesos * 100);
}

export function formatPHP(amount: Centavos): string {
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  const pesos = Math.floor(abs / 100).toLocaleString("en-PH");
  const cents = String(abs % 100).padStart(2, "0");
  return `${sign}₱${pesos}.${cents}`;
}

/**
 * Split `total` across `weights` so the parts always sum exactly to `total`.
 * Leftover centavos go to the largest remainders first.
 */
export function allocate(total: Centavos, weights: number[]): Centavos[] {
  const weightSum = weights.reduce((a, b) => a + b, 0);
  if (weightSum === 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / weightSum);
  const parts = raw.map((r) => Math.trunc(r));
  let remainder = total - parts.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => ({ i, frac: Math.abs(r - Math.trunc(r)) }))
    .sort((a, b) => b.frac - a.frac);
  const step = Math.sign(remainder);
  for (let k = 0; remainder !== 0; k = (k + 1) % order.length) {
    parts[order[k].i] += step;
    remainder -= step;
  }
  return parts;
}
