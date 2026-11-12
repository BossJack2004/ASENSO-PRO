/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  allocate,
  computeCart,
  applyPayments,
  summarizeShift,
  validateMovement,
  onHand,
  saleMovements,
  availability,
  signLicense,
  verifyLicense,
  evaluateLicense,
  generateLicenseKey,
  decide,
  afterFailure,
  shouldApplyStatus,
  stockActionFor,
  formatDocNumber,
  formatPHP,
  DEFAULT_TAX_CONFIG,
  type LicensePayload,
} from "../src/index.js";

test("allocate always sums to the total", () => {
  const parts = allocate(1000, [1, 1, 1]);
  assert.equal(parts.reduce((a, b) => a + b, 0), 1000);
  assert.deepEqual(parts.sort(), [333, 333, 334]);
});

test("formatPHP", () => {
  assert.equal(formatPHP(123456), "₱1,234.56");
  assert.equal(formatPHP(-5), "-₱0.05");
});

test("regular VAT-inclusive sale splits 12% VAT", () => {
  const t = computeCart({ lines: [{ lineId: "a", productId: "p", name: "Burger", unitPrice: 11200, quantity: 1 }] });
  assert.equal(t.total, 11200);
  assert.equal(t.vatableSales, 10000);
  assert.equal(t.vatAmount, 1200);
});

test("senior citizen: VAT removed, then 20% off", () => {
  const t = computeCart({
    lines: [{ lineId: "a", productId: "p", name: "Meal", unitPrice: 11200, quantity: 1 }],
    scPwd: [{ type: "SC", idNumber: "SC-123", name: "Lola" }],
  });
  assert.equal(t.scPwdVatRemoved, 1200);
  assert.equal(t.scPwdDiscount, 2000);
  assert.equal(t.total, 8000);
  assert.equal(t.vatExemptSales, 8000);
  assert.equal(t.vatAmount, 0);
});

test("SC share on a group meal applies only to the holder's portion", () => {
  const t = computeCart({
    lines: [{ lineId: "a", productId: "p", name: "Family platter", unitPrice: 44800, quantity: 1 }],
    scPwd: [{ type: "SC", idNumber: "SC-1", name: "Lolo", share: 0.25 }],
  });
  // 1/4 of 448.00 = 112.00 -> 100.00 VAT-exempt -> 80.00 payable. Rest 336.00 regular.
  assert.equal(t.total, 8000 + 33600);
  assert.equal(t.vatAmount, 3600);
});

test("order discount does not stack on the SC portion", () => {
  const t = computeCart({
    lines: [
      { lineId: "a", productId: "p1", name: "Coffee", unitPrice: 11200, quantity: 1 },
      { lineId: "b", productId: "p2", name: "Cake", unitPrice: 11200, quantity: 1 },
    ],
    scPwd: [{ type: "PWD", idNumber: "PWD-9", name: "X", lineIds: ["a"] }],
    orderDiscount: { kind: "percent", bps: 1000 },
  });
  assert.equal(t.lines[0].orderDiscount, 0);
  assert.equal(t.lines[1].orderDiscount, 1120);
  assert.equal(t.total, 8000 + 10080);
});

test("non-VAT business records no VAT", () => {
  const t = computeCart(
    { lines: [{ lineId: "a", productId: "p", name: "Soap", unitPrice: 2500, quantity: 2 }] },
    { ...DEFAULT_TAX_CONFIG, vatRegistered: false },
  );
  assert.equal(t.total, 5000);
  assert.equal(t.vatAmount, 0);
  assert.equal(t.vatableSales, 0);
});

test("fractional quantity for weighed goods", () => {
  const t = computeCart({ lines: [{ lineId: "a", productId: "rice", name: "Rice", unitPrice: 5400, quantity: 2.5 }] });
  assert.equal(t.total, 13500);
});

test("split payment with cash change", () => {
  const r = applyPayments(15000, [
    { method: "gcash", amount: 10000, reference: "1234567890" },
    { method: "cash", amount: 10000 },
  ]);
  assert.equal(r.change, 5000);
  assert.equal(r.status, "paid");
});

test("GCash without reference is rejected; full card number rejected", () => {
  assert.throws(() => applyPayments(100, [{ method: "gcash", amount: 100 }]), /reference/);
  assert.throws(() => applyPayments(100, [{ method: "credit_card", amount: 100, cardLast4: "4111111111111111" }]), /last 4/);
});

test("non-cash overpayment is rejected", () => {
  assert.throws(() => applyPayments(100, [{ method: "maya", amount: 200, reference: "x" }]), /exceeds/);
});

test("shift expected cash and discrepancy", () => {
  const s = summarizeShift(
    [
      { type: "opening", amount: 200000 },
      { type: "cash_sale", amount: 50000 },
      { type: "cash_out", amount: 10000 },
      { type: "cash_refund", amount: 5000 },
    ],
    234000,
    500,
  );
  assert.equal(s.expected, 235000);
  assert.equal(s.discrepancy, -1000);
  assert.equal(s.needsApproval, true);
});

test("ledger rules", () => {
  assert.throws(() => validateMovement({ productId: "p", branchId: "b", quantity: 5, type: "sale" }), /negative/);
  assert.throws(() => validateMovement({ productId: "p", branchId: "b", quantity: 5, type: "adjustment" }), /reason/);
  assert.equal(onHand([{ quantity: 10 }, { quantity: -0.1 }, { quantity: -0.2 }]), 9.7);
  assert.equal(availability(3, 5, { trackStock: true }), "low_stock");
  assert.equal(availability(0, 5, { trackStock: false }), "available");
});

test("recipe products deduct ingredients", () => {
  const m = saleMovements(
    [{ productId: "milktea", quantity: 2, recipe: [{ ingredientId: "pearls", quantity: 50 }, { ingredientId: "cup", quantity: 1 }] }],
    "b1",
    "s1",
  );
  assert.deepEqual(m.map((x) => [x.productId, x.quantity]), [["pearls", -100], ["cup", -2]]);
});

test("license sign/verify and evaluation", async () => {
  const kp = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const p: LicensePayload = {
    v: 1,
    licenseId: "l1",
    tenantId: "t1",
    deviceId: "d1",
    planCode: "starter",
    features: ["pos"],
    maxBranches: 1,
    maxTerminals: 1,
    maxUsers: 3,
    status: "active",
    issuedAt: "2026-11-01T00:00:00Z",
    expiresAt: "2026-12-01T00:00:00Z",
    offlineGraceDays: 7,
    renewalGraceDays: 5,
  };
  const token = await signLicense(p, kp.privateKey);
  assert.deepEqual(await verifyLicense(token, kp.publicKey), p);
  const tampered = token.replace(/^./, (c) => (c === "e" ? "f" : "e"));
  await assert.rejects(() => verifyLicense(tampered, kp.publicKey));

  const now = new Date("2026-11-10T00:00:00Z");
  assert.equal(evaluateLicense(p, now, now).mode, "full");
  assert.equal(evaluateLicense(p, now, new Date("2026-11-05T00:00:00Z")).mode, "grace");
  assert.equal(evaluateLicense(p, now, new Date("2026-11-01T00:00:00Z")).mode, "restricted");
  assert.equal(evaluateLicense(p, new Date("2026-12-03T00:00:00Z"), new Date("2026-12-03T00:00:00Z")).mode, "grace");
  assert.equal(evaluateLicense(p, new Date("2026-12-07T00:00:00Z"), new Date("2026-12-07T00:00:00Z")).mode, "restricted");
  assert.match(generateLicenseKey(), /^PCPOS-([2-9A-HJ-NP-Z]{4}-){3}[2-9A-HJ-NP-Z]{4}$/);
});

test("sync decisions", () => {
  assert.deepEqual(decide({ entity: "sale" }, { alreadyApplied: true }), { result: "duplicate" });
  assert.deepEqual(decide({ entity: "sale" }, { alreadyApplied: false }), { result: "applied" });
  assert.equal(decide({ entity: "product", baseVersion: 2 }, { alreadyApplied: false, serverVersion: 3 }).result, "conflict");
  const op = { idempotencyKey: "k", entity: "sale" as const, entityId: "s", payload: {}, createdAt: "", attempts: 11, status: "failed" as const };
  assert.equal(afterFailure(op, "x", true, new Date()).status, "requires_attention");
});

test("external order status ordering and stock", () => {
  assert.equal(shouldApplyStatus("preparing", "accepted"), false);
  assert.equal(shouldApplyStatus("completed", "cancelled"), false);
  assert.equal(shouldApplyStatus("accepted", "cancelled"), true);
  assert.equal(stockActionFor("on_accept", "new", "accepted", false), "deduct");
  assert.equal(stockActionFor("on_accept", "accepted", "accepted", true), "none");
  assert.equal(stockActionFor("on_accept", "accepted", "cancelled", true), "restore");
  assert.equal(formatDocNumber("SI", "T01", 42), "SI-T01-00000042");
});

test("shared cart fixtures still match this engine (the Dart POS reads the same file)", async () => {
  const { readFileSync } = await import("node:fs");
  const cases = JSON.parse(readFileSync(new URL("../fixtures/cart-cases.json", import.meta.url), "utf8"));
  assert.ok(cases.length >= 10);
  for (const c of cases) {
    const t = computeCart(c.input, c.config);
    assert.equal(t.total, c.expected.total, c.name);
    assert.equal(t.vatAmount, c.expected.vatAmount, c.name);
    assert.equal(t.vatExemptSales, c.expected.vatExemptSales, c.name);
    assert.deepEqual(t.lines.map((l) => l.net), c.expected.lines.map((l: { net: number }) => l.net), c.name);
  }
});
