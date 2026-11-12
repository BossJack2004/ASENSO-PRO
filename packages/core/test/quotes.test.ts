/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { quoteTotals, quoteStatus } from "../src/index.ts";

test("quotations: totals, discount cap, expiry, discount spread keeps the total", () => {
  const lines = [{ name: "Cement", quantity: 40, unitPrice: 26500 }, { name: "Rebar 10mm", quantity: 25, unitPrice: 18000 }];
  assert.deepEqual(quoteTotals(lines, 50000), { subtotal: 1510000, discount: 50000, total: 1460000 });
  assert.equal(quoteTotals(lines, 99999999).total, 0);
  assert.equal(quoteStatus("sent", "2026-11-10", "2026-11-12"), "expired");
  assert.equal(quoteStatus("accepted", "2026-11-10", "2026-11-12"), "accepted");
});
