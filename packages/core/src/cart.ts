/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { allocate, assertCentavos, roundCentavos, type Centavos } from "./money.js";

/**
 * Checkout math for Philippine retail and food service.
 *
 * The defaults below follow the common reading of RA 9994 (Senior Citizens) and
 * RA 10754 (PWD): a 20% discount plus VAT exemption on the qualifying portion of
 * the sale. AsensoPro does not hold BIR accreditation, and these rules must be
 * confirmed by a Philippine tax professional before production use. Every rate
 * is a field on TaxConfig so a business can change it without a code change.
 */

export interface TaxConfig {
  vatRegistered: boolean;
  /** Basis points. 1200 = 12%. */
  vatRateBps: number;
  /** Basis points. 2000 = 20%. */
  scPwdDiscountBps: number;
  /** When true, SC/PWD portions are VAT-exempt (VAT is removed before the discount). */
  scPwdVatExempt: boolean;
}

export const DEFAULT_TAX_CONFIG: TaxConfig = {
  vatRegistered: true,
  vatRateBps: 1200,
  scPwdDiscountBps: 2000,
  scPwdVatExempt: true,
};

export type Discount =
  | { kind: "percent"; bps: number; reason?: string }
  | { kind: "fixed"; amount: Centavos; reason?: string };

export interface CartLine {
  lineId: string;
  productId: string;
  name: string;
  /** Selling price per unit, VAT-inclusive when the business is VAT-registered. */
  unitPrice: Centavos;
  /** Supports fractional quantities for weighed goods (e.g. 0.25 kg). */
  quantity: number;
  /** Price adjustments from modifiers/add-ons, per unit. */
  modifierTotal?: Centavos;
  /** Item is VAT-exempt by law (e.g. some basic goods), independent of SC/PWD. */
  vatExempt?: boolean;
  discount?: Discount;
}

export interface ScPwdClaim {
  type: "SC" | "PWD";
  idNumber: string;
  name: string;
  /** Lines the claim covers. Omit to cover every line. */
  lineIds?: string[];
  /**
   * Portion of each covered line consumed by the SC/PWD holder, from 0 to 1.
   * Example: 1 senior in a party of 4 sharing a group meal = 0.25.
   */
  share?: number;
}

export interface CartInput {
  lines: CartLine[];
  orderDiscount?: Discount;
  scPwd?: ScPwdClaim[];
}

export interface LineResult {
  lineId: string;
  gross: Centavos;
  lineDiscount: Centavos;
  scPwdDiscount: Centavos;
  scPwdVatRemoved: Centavos;
  orderDiscount: Centavos;
  net: Centavos;
  vatableSales: Centavos;
  vatAmount: Centavos;
  vatExemptSales: Centavos;
}

export interface CartTotals {
  lines: LineResult[];
  grossSales: Centavos;
  lineDiscounts: Centavos;
  scPwdDiscount: Centavos;
  scPwdVatRemoved: Centavos;
  orderDiscount: Centavos;
  vatableSales: Centavos;
  vatAmount: Centavos;
  vatExemptSales: Centavos;
  total: Centavos;
}

function discountAmount(base: Centavos, d: Discount | undefined): Centavos {
  if (!d) return 0;
  const amt = d.kind === "percent" ? roundCentavos((base * d.bps) / 10000) : assertCentavos(d.amount, "discount");
  return Math.max(0, Math.min(base, amt));
}

function splitVat(inclusive: Centavos, cfg: TaxConfig): { vatable: Centavos; vat: Centavos } {
  if (!cfg.vatRegistered) return { vatable: 0, vat: 0 };
  const vatable = roundCentavos((inclusive * 10000) / (10000 + cfg.vatRateBps));
  return { vatable, vat: inclusive - vatable };
}

export function computeCart(input: CartInput, cfg: TaxConfig = DEFAULT_TAX_CONFIG): CartTotals {
  const lineIds = new Set<string>();
  for (const l of input.lines) {
    if (lineIds.has(l.lineId)) throw new Error(`duplicate lineId ${l.lineId}`);
    lineIds.add(l.lineId);
    assertCentavos(l.unitPrice, "unitPrice");
    if (!(l.quantity > 0)) throw new Error(`quantity must be > 0 for line ${l.lineId}`);
  }

  // Share of each line consumed by SC/PWD holders (capped at 1).
  const scShare = new Map<string, number>();
  for (const claim of input.scPwd ?? []) {
    const share = claim.share ?? 1;
    if (share <= 0 || share > 1) throw new Error("SC/PWD share must be within (0, 1]");
    if (!claim.idNumber.trim()) throw new Error("SC/PWD ID number is required");
    const covered = claim.lineIds ?? input.lines.map((l) => l.lineId);
    for (const id of covered) {
      if (!lineIds.has(id)) throw new Error(`SC/PWD claim references unknown line ${id}`);
      scShare.set(id, Math.min(1, (scShare.get(id) ?? 0) + share));
    }
  }

  const stage = input.lines.map((l) => {
    const gross = roundCentavos((l.unitPrice + (l.modifierTotal ?? 0)) * l.quantity);
    const lineDiscount = discountAmount(gross, l.discount);
    const afterLine = gross - lineDiscount;
    const share = scShare.get(l.lineId) ?? 0;
    const scPortion = roundCentavos(afterLine * share);
    let scPwdVatRemoved = 0;
    let scBase = scPortion;
    if (scPortion > 0 && cfg.vatRegistered && cfg.scPwdVatExempt && !l.vatExempt) {
      scBase = splitVat(scPortion, cfg).vatable;
      scPwdVatRemoved = scPortion - scBase;
    }
    const scPwdDiscount = roundCentavos((scBase * cfg.scPwdDiscountBps) / 10000);
    return { l, gross, lineDiscount, regular: afterLine - scPortion, scBase, scPwdDiscount, scPwdVatRemoved };
  });

  // Order-level discounts apply only to the regular (non-SC/PWD) portion, so a
  // holder never receives the statutory discount and a promo on the same amount.
  const regularTotal = stage.reduce((a, s) => a + s.regular, 0);
  const orderDiscountTotal = discountAmount(regularTotal, input.orderDiscount);
  const orderParts = allocate(orderDiscountTotal, stage.map((s) => s.regular));

  const lines: LineResult[] = stage.map((s, i) => {
    const regularNet = s.regular - orderParts[i];
    const scNet = s.scBase - s.scPwdDiscount;
    let vatableSales = 0;
    let vatAmount = 0;
    let vatExemptSales = 0;
    if (s.l.vatExempt || !cfg.vatRegistered) {
      vatExemptSales = cfg.vatRegistered ? regularNet + scNet : 0;
    } else {
      const v = splitVat(regularNet, cfg);
      vatableSales = v.vatable;
      vatAmount = v.vat;
      vatExemptSales = cfg.scPwdVatExempt ? scNet : 0;
      if (!cfg.scPwdVatExempt && scNet > 0) {
        const sv = splitVat(scNet, cfg);
        vatableSales += sv.vatable;
        vatAmount += sv.vat;
      }
    }
    return {
      lineId: s.l.lineId,
      gross: s.gross,
      lineDiscount: s.lineDiscount,
      scPwdDiscount: s.scPwdDiscount,
      scPwdVatRemoved: s.scPwdVatRemoved,
      orderDiscount: orderParts[i],
      net: regularNet + scNet,
      vatableSales,
      vatAmount,
      vatExemptSales,
    };
  });

  const sum = (k: keyof Omit<LineResult, "lineId">) => lines.reduce((a, r) => a + r[k], 0);
  return {
    lines,
    grossSales: sum("gross"),
    lineDiscounts: sum("lineDiscount"),
    scPwdDiscount: sum("scPwdDiscount"),
    scPwdVatRemoved: sum("scPwdVatRemoved"),
    orderDiscount: sum("orderDiscount"),
    vatableSales: sum("vatableSales"),
    vatAmount: sum("vatAmount"),
    vatExemptSales: sum("vatExemptSales"),
    total: sum("net"),
  };
}
