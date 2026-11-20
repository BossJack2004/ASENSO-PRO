/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPriceTiers, parsePriceTiers, unitPriceFor } from "../src/pricing.ts";

test("wholesale price applies from its quantity up", () => {
  const tiers = parsePriceTiers('[{"min":50,"price":4800},{"min":25,"price":5000}]');
  assert.deepEqual(tiers.map((t) => t.min), [25, 50]);
  assert.equal(unitPriceFor(5200, tiers, 1), 5200);
  assert.equal(unitPriceFor(5200, tiers, 24.5), 5200);
  assert.equal(unitPriceFor(5200, tiers, 25), 5000);
  assert.equal(unitPriceFor(5200, tiers, 49), 5000);
  assert.equal(unitPriceFor(5200, tiers, 100), 4800);
  assert.equal(unitPriceFor(5200, [], 100), 5200);
});

test("bad tiers are refused or ignored", () => {
  assert.deepEqual(parsePriceTiers("not json"), []);
  assert.deepEqual(parsePriceTiers(null), []);
  assert.equal(typeof checkPriceTiers([{ min: 0, price: 100 }]), "string");
  assert.equal(typeof checkPriceTiers([{ min: 5, price: 1.5 }]), "string");
  assert.equal(typeof checkPriceTiers([{ min: 5, price: 100 }, { min: 5, price: 90 }]), "string");
  assert.equal(typeof checkPriceTiers(new Array(6).fill(0).map((_, i) => ({ min: i + 1, price: 100 }))), "string");
  assert.deepEqual(checkPriceTiers([{ min: 10, price: 900 }]), [{ min: 10, price: 900 }]);
});
