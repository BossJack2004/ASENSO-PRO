/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { INDUSTRIES, STARTER_INDUSTRIES, starterCatalog } from "../src/index.ts";

test("every business type gets a starter catalog with sane items", () => {
  for (const ind of INDUSTRIES) {
    const items = starterCatalog(ind.id, ind.base);
    assert.ok(items.length >= 2, `${ind.id} has no starter items`);
    const names = new Set<string>();
    for (const it of items) {
      assert.ok(it.name.trim() && it.category.trim() && it.unit.trim(), `${ind.id}: blank field in ${JSON.stringify(it)}`);
      assert.ok(Number.isInteger(it.price) && it.price > 0, `${ind.id}: ${it.name} price must be positive centavos`);
      assert.ok(!names.has(it.name.toLowerCase()), `${ind.id}: ${it.name} listed twice`);
      names.add(it.name.toLowerCase());
    }
  }
  for (const id of STARTER_INDUSTRIES) assert.ok(INDUSTRIES.some((i) => i.id === id), `starter list for unknown industry ${id}`);
  // Service businesses do not get stock-tracked services.
  assert.ok(starterCatalog("salon").some((i) => i.service));
  assert.ok(starterCatalog("grocery").some((i) => !i.service));
  assert.equal(starterCatalog(null, "cafe")[0].name, "Americano");
});

import { loyaltyPointsEarned } from "../src/index.ts";

test("loyalty points: one per full step, off at zero", () => {
  assert.equal(loyaltyPointsEarned(9999, 100), 0);
  assert.equal(loyaltyPointsEarned(10000, 100), 1);
  assert.equal(loyaltyPointsEarned(25050, 50), 5);
  assert.equal(loyaltyPointsEarned(50000, 0), 0);
  assert.equal(loyaltyPointsEarned(-500, 10), 0);
});
