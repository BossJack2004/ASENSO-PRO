/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { percentageTax, graduatedIncomeTax, eightPercentTax, corporateIncomeTax, taxDeadlines, quarterRange, priceFor, breakdown } from "../src/tax.ts";

const P = (x: number) => Math.round(x * 100);

test("percentage tax is 3% of gross", () => {
  assert.equal(percentageTax(P(500_000)), P(15_000));
});

test("graduated income tax follows the 2023 TRAIN table", () => {
  assert.equal(graduatedIncomeTax(P(250_000)), 0);
  assert.equal(graduatedIncomeTax(P(400_000)), P(22_500));
  assert.equal(graduatedIncomeTax(P(600_000)), P(62_500));
  assert.equal(graduatedIncomeTax(P(1_000_000)), P(152_500));
  assert.equal(graduatedIncomeTax(P(3_000_000)), P(702_500));
});

test("8% option exempts the first 250,000; corporations 20% or 25%", () => {
  assert.equal(eightPercentTax(P(1_000_000)), P(60_000));
  assert.equal(eightPercentTax(P(200_000)), 0);
  assert.equal(corporateIncomeTax(P(1_000_000)), P(200_000));
  assert.equal(corporateIncomeTax(P(6_000_000)), P(1_500_000));
});

test("deadlines: non-VAT on graduated rates gets 2551Q on the 25th and 1701Q on the 15th", () => {
  const d = taxDeadlines({ vatRegistered: false, regime: "graduated", hasEmployees: true }, "2026-11-11", 90);
  assert.ok(d.some((x) => x.form === "1701Q" && x.due === "2026-11-15"));
  assert.ok(d.some((x) => x.form === "2551Q" && x.due === "2027-01-25" && x.covers === "Q4 2026"));
  assert.ok(d.some((x) => x.form === "1601-C" && x.due === "2026-12-10"));
  assert.ok(!d.some((x) => x.form === "2550Q"));
  const e = taxDeadlines({ vatRegistered: false, regime: "eight_percent", hasEmployees: false }, "2026-11-11", 90);
  assert.ok(!e.some((x) => x.form === "2551Q"), "8% replaces percentage tax");
});

test("quarter ranges", () => {
  assert.deepEqual(quarterRange(2026, 1), { from: "2026-01-01", to: "2026-03-31" });
  assert.deepEqual(quarterRange(2024, 1).to, "2024-03-31");
  assert.deepEqual(quarterRange(2026, 4), { from: "2026-10-01", to: "2026-12-31" });
});

test("price works back from the margin wanted, with VAT and platform fees", () => {
  const plain = priceFor({ cost: P(60), mode: "margin", target: 40, vatRegistered: false, feePercent: 0, roundTo: 100 });
  assert.equal(plain.price, P(100));
  assert.equal(plain.profit, P(40));
  const vat = priceFor({ cost: P(60), mode: "margin", target: 40, vatRegistered: true, feePercent: 0, roundTo: 100 });
  assert.equal(vat.price, P(112));
  const grab = priceFor({ cost: P(60), mode: "margin", target: 40, vatRegistered: false, feePercent: 30, roundTo: 500 });
  // After a 30% commission the business still keeps at least the 40 pesos wanted.
  assert.ok(grab.profit >= P(40));
  assert.equal(grab.price % 500, 0);
  assert.equal(breakdown(P(100), P(60), false, 0).margin, 40);
});
