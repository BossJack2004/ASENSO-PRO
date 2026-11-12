/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { makeCode, parseCode, codeNumber, canMoveJob, jobTotal, jobBalance } from "../src/index.ts";

test("codes: make, read back, reject look-alikes", () => {
  const c = makeCode("JO", 123);
  assert.match(c, /^AP-JO-000123-[2-9A-HJ-NP-Z]{8}$/);
  const p = parseCode(c)!;
  assert.equal(p.kind, "job_order");
  assert.equal(p.number, "JO-000123");
  assert.equal(parseCode(` https://asensopro.com/t/${c.toLowerCase()} `)!.code, c);
  assert.equal(parseCode("4800016644566"), null, "product barcode is not ours");
  assert.equal(parseCode("AP-XX-000001-ABCDEFGH"), null, "unknown kind");
  assert.equal(codeNumber("DP", 7), "DP-000007");
});

test("job orders: status moves, totals and balance", () => {
  assert.ok(canMoveJob("received", "ready"));
  assert.ok(!canMoveJob("claimed", "ready"));
  assert.ok(!canMoveJob("cancelled", "received"));
  const total = jobTotal([{ name: "Wash dry fold", quantity: 6.5, unitPrice: 3500 }, { name: "Fabcon", quantity: 1, unitPrice: 1500 }]);
  assert.equal(total, 24250);
  assert.equal(jobBalance(total, 10000), 14250);
  assert.equal(jobBalance(5000, 10000), 0);
});
