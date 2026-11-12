/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Philippine business tax estimates for the owner's tax page. These are
 * planning numbers for the owner and their CPA, not filed returns. Amounts
 * are centavos. Rates as of 2026:
 * - Percentage tax (non-VAT, gross up to ₱3M): 3% of quarterly gross sales
 *   (the 1% CREATE rate ended June 30, 2023). Form 2551Q.
 * - VAT: 12% output less input. Form 2550Q, quarterly.
 * - Individual income tax: TRAIN graduated table from 2023, or 8% of gross
 *   above ₱250,000 (which replaces percentage tax). Forms 1701Q and 1701/1701A.
 * - Corporations: 25%, or 20% for net taxable income up to ₱5M with assets up
 *   to ₱100M (CREATE). Forms 1702Q and 1702.
 * Check these against current BIR issuances every January.
 */
import type { Centavos } from "./money.js";

export type TaxRegime = "graduated" | "eight_percent" | "corporate";

export const VAT_THRESHOLD: Centavos = 3_000_000_00;
export const PERCENTAGE_TAX_RATE = 0.03;
export const EIGHT_PERCENT_EXEMPTION: Centavos = 250_000_00;

const r = (x: number) => Math.round(x);

export function percentageTax(grossSales: Centavos): Centavos {
  return r(Math.max(0, grossSales) * PERCENTAGE_TAX_RATE);
}

/** Annual individual income tax on net taxable income (TRAIN, 2023 onwards). */
export function graduatedIncomeTax(taxable: Centavos): Centavos {
  const t = Math.max(0, taxable) / 100;
  const brackets: [number, number, number][] = [
    [8_000_000, 2_202_500, 0.35],
    [2_000_000, 402_500, 0.3],
    [800_000, 102_500, 0.25],
    [400_000, 22_500, 0.2],
    [250_000, 0, 0.15],
  ];
  for (const [over, base, rate] of brackets) if (t > over) return r((base + (t - over) * rate) * 100);
  return 0;
}

/** 8% of gross sales above ₱250,000 for the year so far. */
export function eightPercentTax(grossYtd: Centavos): Centavos {
  return r(Math.max(0, grossYtd - EIGHT_PERCENT_EXEMPTION) * 0.08);
}

/** 40% Optional Standard Deduction (OSD) leaves 60% of gross receipts taxable for individuals. */
export function osdTaxableIncome(grossYtd: Centavos): Centavos {
  return r(Math.max(0, grossYtd) * 0.6);
}

export function osdIncomeTax(grossYtd: Centavos): Centavos {
  return graduatedIncomeTax(osdTaxableIncome(grossYtd));
}

export interface SolePropOption {
  id: "eight_percent" | "osd" | "itemized";
  label: string;
  eligible: boolean;
  reason?: string;
  taxableIncome: Centavos;
  incomeTax: Centavos;
  percentageTax: Centavos;
  totalTax: Centavos;
}

export interface SolePropComparison {
  eightPercent: SolePropOption;
  osd: SolePropOption;
  itemized: SolePropOption;
  recommended: "eight_percent" | "osd" | "itemized";
  savingsVsNext: Centavos;
}

/**
 * Compares the three BIR tax options for Filipino freelancers and sole
 * proprietors: 8% flat rate on gross above ₱250k, Graduated + 40% OSD, and
 * Graduated + Itemized Deductions (receipted expenses + COGS).
 */
export function compareSolePropRegimes(
  grossYtd: Centavos,
  itemizedDeductions: Centavos,
  vatRegistered: boolean,
): SolePropComparison {
  const gross = Math.max(0, grossYtd);
  const pctTax = vatRegistered ? 0 : percentageTax(gross);
  const eightEligible = !vatRegistered && gross <= VAT_THRESHOLD;
  const eightIncome = eightPercentTax(gross);

  const eightPercent: SolePropOption = {
    id: "eight_percent",
    label: "8% flat on gross over ₱250k",
    eligible: eightEligible,
    reason: vatRegistered ? "Not available when VAT-registered" : gross > VAT_THRESHOLD ? "Gross exceeds ₱3M VAT threshold" : undefined,
    taxableIncome: Math.max(0, gross - EIGHT_PERCENT_EXEMPTION),
    incomeTax: eightIncome,
    percentageTax: 0,
    totalTax: eightIncome,
  };

  const osdTaxable = osdTaxableIncome(gross);
  const osdIncome = graduatedIncomeTax(osdTaxable);
  const osd: SolePropOption = {
    id: "osd",
    label: "Graduated + 40% OSD (no expense receipts needed)",
    eligible: true,
    taxableIncome: osdTaxable,
    incomeTax: osdIncome,
    percentageTax: pctTax,
    totalTax: osdIncome + pctTax,
  };

  const itemTaxable = Math.max(0, gross - Math.max(0, itemizedDeductions));
  const itemIncome = graduatedIncomeTax(itemTaxable);
  const itemized: SolePropOption = {
    id: "itemized",
    label: "Graduated + itemized expenses",
    eligible: true,
    taxableIncome: itemTaxable,
    incomeTax: itemIncome,
    percentageTax: pctTax,
    totalTax: itemIncome + pctTax,
  };

  const eligible = [eightPercent, osd, itemized].filter((o) => o.eligible).sort((a, b) => a.totalTax - b.totalTax);
  const best = eligible[0]!;
  const second = eligible[1] ?? best;
  return {
    eightPercent,
    osd,
    itemized,
    recommended: best.id,
    savingsVsNext: Math.max(0, second.totalTax - best.totalTax),
  };
}

export function corporateIncomeTax(taxable: Centavos, small = true): Centavos {
  const t = Math.max(0, taxable);
  return r(t * (small && t <= 5_000_000_00 ? 0.2 : 0.25));
}

export interface TaxDeadline {
  form: string;
  label: string;
  due: string;
  /** Quarter or month the return covers, for display. */
  covers: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/**
 * BIR deadlines for a calendar-year business, from `from` for `days` days.
 * Dates that fall on a weekend or holiday move to the next working day; the
 * BIR also extends some by circular, so the page says to check.
 */
export function taxDeadlines(opts: { vatRegistered: boolean; regime: TaxRegime; hasEmployees: boolean }, from: string, days = 120): TaxDeadline[] {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = start + days * 86_400_000;
  const y0 = Number(from.slice(0, 4));
  const out: TaxDeadline[] = [];
  for (const y of [y0 - 1, y0, y0 + 1]) {
    for (let q = 1; q <= 4; q++) {
      const endMonth = q * 3;
      const dueY = endMonth === 12 ? y + 1 : y;
      const dueM = endMonth === 12 ? 1 : endMonth + 1;
      const covers = `Q${q} ${y}`;
      if (opts.vatRegistered) out.push({ form: "2550Q", label: "Quarterly VAT return", due: ymd(dueY, dueM, 25), covers });
      else if (opts.regime !== "eight_percent") out.push({ form: "2551Q", label: "Quarterly percentage tax", due: ymd(dueY, dueM, 25), covers });
      if (q < 4) {
        const iq = opts.regime === "corporate" ? "1702Q" : "1701Q";
        const m = q === 1 ? 5 : q === 2 ? 8 : 11;
        // Corporations file 60 days after the quarter; individuals on May 15, Aug 15, Nov 15.
        out.push({ form: iq, label: "Quarterly income tax", due: opts.regime === "corporate" ? ymd(y, endMonth + 2, endMonth + 2 === 5 || endMonth + 2 === 8 ? 30 : 29) : ymd(y, m, 15), covers });
      }
    }
    out.push({ form: opts.regime === "corporate" ? "1702" : opts.regime === "eight_percent" ? "1701A" : "1701", label: "Annual income tax", due: ymd(y + 1, 4, 15), covers: `${y}` });
    if (opts.hasEmployees) {
      for (let m = 1; m <= 12; m++) {
        if (m === 12) continue; // December withholding is due January 15
        out.push({ form: "1601-C", label: "Withholding on salaries", due: ymd(y, m + 1, 10), covers: `${y}-${pad(m)}` });
      }
      out.push({ form: "1601-C", label: "Withholding on salaries", due: ymd(y + 1, 1, 15), covers: `${y}-12` });
      out.push({ form: "1604-C", label: "Annual withholding information return", due: ymd(y + 1, 1, 31), covers: `${y}` });
    }
  }
  return out.filter((d) => Date.parse(`${d.due}T00:00:00Z`) >= start && Date.parse(`${d.due}T00:00:00Z`) <= end).sort((a, b) => a.due.localeCompare(b.due));
}

/** "2026-11-11" → 4 */
export const quarterOf = (date: string) => Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1;

export function quarterRange(year: number, q: number): { from: string; to: string } {
  const m = (q - 1) * 3 + 1;
  const last = new Date(Date.UTC(year, m + 2, 0)).getUTCDate();
  return { from: ymd(year, m, 1), to: ymd(year, m + 2, last) };
}

// ---------------------------------------------------------------------------
// Pricing
// ---------------------------------------------------------------------------

export interface PriceInput {
  /** Cost of one unit: ingredients or buying price, plus packaging. */
  cost: Centavos;
  mode: "margin" | "markup" | "profit";
  /** Percent for margin and markup, centavos for profit. */
  target: number;
  vatRegistered: boolean;
  /** Platform commission and card or e-wallet fee, percent of the selling price. */
  feePercent: number;
  /** Round the shelf price up to this many centavos (100 = whole peso, 500 = nearest ₱5). */
  roundTo: Centavos;
}

export interface PriceResult {
  /** Price on the menu or shelf, VAT included when VAT-registered. */
  price: Centavos;
  vat: Centavos;
  fees: Centavos;
  cost: Centavos;
  profit: Centavos;
  /** Profit over the price without VAT, percent. */
  margin: number;
  markup: number;
}

/** Works back from the profit wanted to the price, then rounds up. */
export function priceFor(i: PriceInput): PriceResult {
  const fee = Math.min(0.9, Math.max(0, i.feePercent) / 100);
  const vatK = i.vatRegistered ? 1.12 : 1;
  // Net of VAT the business keeps: n = price / vatK; profit = n - fee*price - cost.
  let net: number;
  if (i.mode === "markup") net = i.cost * (1 + i.target / 100);
  else if (i.mode === "profit") net = i.cost + i.target;
  else net = i.cost / Math.max(0.01, 1 - Math.min(95, i.target) / 100);
  // net is what should be left after fees, so gross it up for the fee on the shelf price.
  const raw = (net * vatK) / Math.max(0.1, 1 - fee * vatK);
  const step = Math.max(1, i.roundTo);
  // Trim floating-point dust (6000 / 0.6 = 10000.000000000002) before rounding up.
  const price = Math.ceil(Math.round((raw / step) * 1e6) / 1e6) * step;
  return breakdown(price, i.cost, i.vatRegistered, i.feePercent);
}

export function breakdown(price: Centavos, cost: Centavos, vatRegistered: boolean, feePercent: number): PriceResult {
  const exVat = vatRegistered ? price / 1.12 : price;
  const vat = r(price - exVat);
  const fees = r(price * (Math.max(0, feePercent) / 100));
  const profit = r(exVat - fees - cost);
  return { price, vat, fees, cost, profit, margin: exVat ? (profit / exVat) * 100 : 0, markup: cost ? (profit / cost) * 100 : 0 };
}
