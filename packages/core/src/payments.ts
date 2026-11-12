/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { assertCentavos, type Centavos } from "./money.js";

/** "credit" is utang on the palista: the customer pays later, and the sale needs a customer. */
export const PAYMENT_METHODS = ["cash", "gcash", "maya", "debit_card", "credit_card", "bank_transfer", "credit", "deposit", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Methods where the cashier types a reference number from the customer's app or slip. */
export const REFERENCE_REQUIRED: ReadonlySet<PaymentMethod> = new Set(["gcash", "maya", "bank_transfer"]);

export interface PaymentInput {
  method: PaymentMethod;
  /** Amount tendered. For cash this can exceed the amount due; the difference is change. */
  amount: Centavos;
  /** GCash/Maya/bank reference typed by the cashier. Recorded as entered; not verified with the provider. */
  reference?: string;
  /** Last 4 digits only. Full card numbers are rejected. */
  cardLast4?: string;
}

export interface PaymentResult {
  applied: { method: PaymentMethod; amount: Centavos; tendered: Centavos; reference?: string; cardLast4?: string }[];
  paid: Centavos;
  change: Centavos;
  balance: Centavos;
  status: "paid" | "partial";
}

/**
 * Apply payments to an amount due. Non-cash payments may not exceed the
 * remaining balance. Only cash produces change, and change comes from the
 * cash tendered last.
 */
export function applyPayments(due: Centavos, payments: PaymentInput[], allowPartial = false): PaymentResult {
  assertCentavos(due, "due");
  if (payments.length === 0 && due > 0 && !allowPartial) throw new Error("at least one payment is required");
  let remaining = due;
  let change = 0;
  const applied: PaymentResult["applied"] = [];
  for (const p of payments) {
    if (!PAYMENT_METHODS.includes(p.method)) throw new Error(`unknown payment method ${p.method}`);
    assertCentavos(p.amount, "payment amount");
    if (p.amount <= 0) throw new Error("payment amount must be positive");
    if (REFERENCE_REQUIRED.has(p.method) && !p.reference?.trim()) {
      throw new Error(`${p.method} payment needs a reference number`);
    }
    if (p.cardLast4 !== undefined && !/^\d{4}$/.test(p.cardLast4)) {
      throw new Error("store only the last 4 card digits");
    }
    if (p.method !== "cash" && p.amount > remaining) {
      throw new Error(`${p.method} payment of ${p.amount} exceeds remaining balance ${remaining}`);
    }
    const take = Math.min(p.amount, remaining);
    if (p.method === "cash") change += p.amount - take;
    remaining -= take;
    applied.push({ method: p.method, amount: take, tendered: p.amount, reference: p.reference?.trim(), cardLast4: p.cardLast4 });
  }
  if (remaining > 0 && !allowPartial) throw new Error(`payment short by ${remaining} centavos`);
  return { applied, paid: due - remaining, change, balance: remaining, status: remaining === 0 ? "paid" : "partial" };
}
