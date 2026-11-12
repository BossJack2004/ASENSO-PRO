/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Stock is never edited directly. Every change is a row in inventory_ledger,
 * and on-hand quantity is the sum of those rows for a product in a branch.
 */

export const MOVEMENT_TYPES = [
  "stock_in",
  "stock_out",
  "sale",
  "refund_return",
  "adjustment",
  "transfer_out",
  "transfer_in",
  "damaged",
  "expired",
  "count_correction",
  "purchase_receipt",
  "external_order",
  "external_order_reversal",
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

/** Sign each movement type is allowed to carry. "any" types need a reason. */
const SIGN: Record<MovementType, 1 | -1 | "any"> = {
  stock_in: 1,
  stock_out: -1,
  sale: -1,
  refund_return: 1,
  adjustment: "any",
  transfer_out: -1,
  transfer_in: 1,
  damaged: -1,
  expired: -1,
  count_correction: "any",
  purchase_receipt: 1,
  external_order: -1,
  external_order_reversal: 1,
};

export interface Movement {
  productId: string;
  branchId: string;
  quantity: number; // signed
  type: MovementType;
  reason?: string;
  referenceType?: string;
  referenceId?: string;
}

export function validateMovement(m: Movement): void {
  if (!MOVEMENT_TYPES.includes(m.type)) throw new Error(`unknown movement type ${m.type}`);
  if (!Number.isFinite(m.quantity) || m.quantity === 0) throw new Error("movement quantity must be non-zero");
  const sign = SIGN[m.type];
  if (sign === "any") {
    if (!m.reason?.trim()) throw new Error(`${m.type} requires a reason`);
  } else if (Math.sign(m.quantity) !== sign) {
    throw new Error(`${m.type} must have ${sign > 0 ? "positive" : "negative"} quantity`);
  }
}

export function onHand(movements: Pick<Movement, "quantity">[]): number {
  // Round to 3 decimals so fractional units (kg, L) do not drift.
  return Math.round(movements.reduce((a, m) => a + m.quantity, 0) * 1000) / 1000;
}

export type Availability = "available" | "low_stock" | "out_of_stock" | "temporarily_unavailable" | "archived";

export function availability(
  qty: number,
  minStock: number,
  opts: { trackStock: boolean; archived?: boolean; manuallyUnavailable?: boolean },
): Availability {
  if (opts.archived) return "archived";
  if (opts.manuallyUnavailable) return "temporarily_unavailable";
  if (!opts.trackStock) return "available";
  if (qty <= 0) return "out_of_stock";
  if (qty <= minStock) return "low_stock";
  return "available";
}

/**
 * Expand a sold product into ledger movements. Products with a recipe deduct
 * their ingredients instead of themselves (e.g. a milk tea deducts tea, milk,
 * pearls, and a cup).
 */
export function saleMovements(
  sold: { productId: string; quantity: number; recipe?: { ingredientId: string; quantity: number }[] }[],
  branchId: string,
  saleId: string,
): Movement[] {
  const out: Movement[] = [];
  for (const s of sold) {
    const parts = s.recipe?.length ? s.recipe.map((r) => ({ id: r.ingredientId, q: r.quantity * s.quantity })) : [{ id: s.productId, q: s.quantity }];
    for (const p of parts) {
      out.push({ productId: p.id, branchId, quantity: -p.q, type: "sale", referenceType: "sale", referenceId: saleId });
    }
  }
  return out;
}
