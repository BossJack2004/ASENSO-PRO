/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import type { Centavos } from "./money.js";

export type CashMovementType = "opening" | "cash_in" | "cash_out" | "cash_sale" | "cash_refund" | "payout";

export interface CashMovement {
  type: CashMovementType;
  /** Always positive; the type decides the direction. */
  amount: Centavos;
}

const DIRECTION: Record<CashMovementType, 1 | -1> = {
  opening: 1,
  cash_in: 1,
  cash_sale: 1,
  cash_out: -1,
  cash_refund: -1,
  payout: -1,
};

export interface ShiftSummary {
  opening: Centavos;
  cashIn: Centavos;
  cashOut: Centavos;
  cashSales: Centavos;
  cashRefunds: Centavos;
  expected: Centavos;
  actual?: Centavos;
  /** actual - expected. Negative means the drawer is short. */
  discrepancy?: Centavos;
  needsApproval: boolean;
}

export function summarizeShift(
  movements: CashMovement[],
  actualCount?: Centavos,
  approvalThreshold: Centavos = 0,
): ShiftSummary {
  const total = (t: CashMovementType) => movements.filter((m) => m.type === t).reduce((a, m) => a + m.amount, 0);
  for (const m of movements) {
    if (!(m.amount >= 0) || !Number.isInteger(m.amount)) throw new Error("cash movement amounts must be non-negative centavos");
  }
  const expected = movements.reduce((a, m) => a + DIRECTION[m.type] * m.amount, 0);
  const discrepancy = actualCount === undefined ? undefined : actualCount - expected;
  return {
    opening: total("opening"),
    cashIn: total("cash_in"),
    cashOut: total("cash_out") + total("payout"),
    cashSales: total("cash_sale"),
    cashRefunds: total("cash_refund"),
    expected,
    actual: actualCount,
    discrepancy,
    needsApproval: discrepancy !== undefined && Math.abs(discrepancy) > approvalThreshold,
  };
}
