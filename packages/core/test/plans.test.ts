/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { quote, addonsToFit, cheapestFit, limitsFor, prorate, firstPlanWith } from "../src/plans.ts";

test("Negosyo with 15 users and 4 devices costs 499 + 79 + 99", () => {
  const add = addonsToFit("negosyo", { users: 15, devices: 4, branches: 1, modules: [] })!;
  assert.deepEqual(add, { device: 1, users5: 1 });
  const q = quote("negosyo", "monthly", add);
  assert.equal(q.total, 67700);
  assert.equal(q.limits.users, 15);
  assert.equal(q.limits.devices, 4);
});

test("the cheapest fit moves up a plan when add-ons cost more", () => {
  const n = { users: 30, devices: 6, branches: 1, modules: ["payroll"] };
  const negosyo = quote("negosyo", "monthly", addonsToFit("negosyo", n)!);
  assert.equal(negosyo.total, 49900 + 4 * 7900 + 3 * 9900 + 14900);
  assert.equal(cheapestFit(n)!.plan, "asenso");
  assert.equal(cheapestFit({ users: 1, devices: 1, branches: 1, modules: [] })!.plan, "libre");
});

test("add-ons only where they make sense; yearly is ten months", () => {
  assert.throws(() => quote("libre", "monthly", { users5: 1 }));
  assert.throws(() => quote("asenso", "monthly", { payroll: 1 }));
  assert.equal(addonsToFit("libre", { users: 2, devices: 1, branches: 1, modules: [] }), null);
  assert.equal(quote("asenso", "yearly").total, 999000);
  assert.equal(limitsFor("pro").users, null);
  assert.ok(limitsFor("tindahan", { payroll: 1 }).modules.includes("payroll"));
});

test("prorating and plan hints", () => {
  assert.equal(prorate(7900, new Date("2026-11-16T00:00:00Z"), new Date("2026-12-01T00:00:00Z"), 30), 3950);
  assert.equal(firstPlanWith("payroll")!.code, "asenso");
  assert.equal(firstPlanWith("tables")!.code, "negosyo");
});

test("selling by amount: ₱100 of pork at ₱380/kg is 0.263 kg", async () => {
  const { quantityForAmount, isMeasured } = await import("../src/money.ts");
  assert.equal(quantityForAmount(10000, 38000), 0.263);
  assert.ok(isMeasured("kg") && !isMeasured("pc"));
});
