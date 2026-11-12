/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Digital weighing scales send their reading as a line of text over USB or
 * RS-232 serial, many times a second. Formats differ by brand, for example:
 *
 *   ST,GS,+  0.250kg      (stable, gross)        common on CAS, A&D and generic scales
 *   US,GS,+  0.255kg      (unstable, still moving)
 *   +0001.250 kg
 *   W:   1.234 kg
 *   0.55 lb
 *   250 g
 *
 * parseScaleLine reads the number and unit and returns the weight in grams,
 * and whether the scale says it is stable. Lines that are not a weight
 * return null. Negative weights (tare) are returned as negative grams.
 */

export interface ScaleReading {
  grams: number;
  stable: boolean;
}

const UNIT_GRAMS: Record<string, number> = { kg: 1000, g: 1, gr: 1, lb: 453.59237, oz: 28.349523125 };

export function parseScaleLine(line: string): ScaleReading | null {
  const s = line.replace(/[\x00-\x1f]/g, " ").trim();
  if (!s) return null;
  const m = /([+-])?\s*(\d+(?:[.,]\d+)?)\s*(kg|g|gr|lb|oz)?\b/i.exec(s);
  if (!m) return null;
  const unit = (m[3] ?? "kg").toLowerCase();
  const value = Number(m[2].replace(",", "."));
  if (!Number.isFinite(value)) return null;
  const grams = Math.round(value * UNIT_GRAMS[unit] * 10) / 10 * (m[1] === "-" ? -1 : 1);
  const upper = s.toUpperCase();
  const stable = !(upper.startsWith("US") || upper.includes(",US,") || upper.includes("UNST") || upper.includes("MOTION"));
  return { grams, stable };
}

/** A weight in grams as a quantity in the product's unit (kg, g, lb). Other units are not weights. */
export function gramsToUnit(grams: number, unit: string): number | null {
  const per = UNIT_GRAMS[unit.toLowerCase()];
  if (!per) return null;
  return Math.round((grams / per) * 1000) / 1000;
}
