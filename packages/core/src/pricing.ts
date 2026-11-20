/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import type { Centavos } from "./money.js";

/** A wholesale price: from `min` units up, each unit costs `price`. */
export interface PriceTier {
  min: number;
  price: Centavos;
}

/** Reads a product's `price_tiers` column (JSON text, an array, or nothing). Bad rows are skipped. */
export function parsePriceTiers(raw: unknown): PriceTier[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list
    .filter((t): t is PriceTier => !!t && typeof t === "object" && Number.isFinite((t as PriceTier).min) && (t as PriceTier).min > 0 && Number.isInteger((t as PriceTier).price) && (t as PriceTier).price >= 0)
    .sort((a, b) => a.min - b.min);
}

/**
 * The unit price for buying `quantity`: the regular price, or the price of the
 * largest wholesale tier the quantity reaches. "₱52 a kilo, ₱50 from 25 kilos."
 */
export function unitPriceFor(regular: Centavos, tiers: readonly PriceTier[], quantity: number): Centavos {
  let price = regular;
  for (const t of tiers) if (quantity >= t.min) price = t.price;
  return price;
}

/** Validates tiers sent by a dashboard or device: increasing quantities, at most 5. */
export function checkPriceTiers(raw: unknown): PriceTier[] | string {
  if (!Array.isArray(raw)) return "price_tiers must be a list";
  if (raw.length > 5) return "at most 5 wholesale prices";
  const out = parsePriceTiers(raw);
  if (out.length !== raw.length) return "each wholesale price needs a quantity above 0 and a price in centavos";
  for (let i = 1; i < out.length; i++) if (out[i].min === out[i - 1].min) return "two wholesale prices have the same quantity";
  return out;
}
