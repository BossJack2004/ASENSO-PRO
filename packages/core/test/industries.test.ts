/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { INDUSTRIES, INDUSTRY_GROUPS, categoryProfile, isFreelanceIndustry } from "../src/industries.ts";
import { MODULE_BY_ID } from "../src/modules.ts";
import { compareSolePropRegimes } from "../src/tax.ts";

const VALID_BASES = new Set(["grocery", "cafe", "restaurant", "retail", "fast_food", "salon", "hotel", "pharmacy", "other"]);

test("every industry references valid modules, groups, units and DB base types", () => {
  assert.ok(INDUSTRIES.length >= 39);
  for (const ind of INDUSTRIES) {
    assert.ok(INDUSTRY_GROUPS.includes(ind.group), `unknown group ${ind.group}`);
    assert.ok(VALID_BASES.has(ind.base), `invalid base ${ind.base} on ${ind.id}`);
    assert.ok(ind.units.length > 0, `missing units on ${ind.id}`);
    for (const mod of ind.modules) {
      assert.ok(MODULE_BY_ID[mod], `unknown module ${mod} on ${ind.id}`);
    }
  }
});

test("freelancer categories use client/invoice vocabulary, 8% tax default, and no cash drawer", () => {
  const freelanceIds = INDUSTRIES.filter((i) => i.group === "Freelancers").map((i) => i.id);
  assert.deepEqual(freelanceIds, [
    "freelance_tech",
    "freelance_creative",
    "freelance_va",
    "freelance_photo_events",
    "freelance_consultant",
  ]);
  for (const id of freelanceIds) {
    assert.equal(isFreelanceIndustry(id), true);
    const p = categoryProfile(id, "other");
    assert.equal(p.archetype, "freelance");
    assert.equal(p.serviceFirst, true);
    assert.equal(p.usesCashDrawer, false);
    assert.equal(p.defaultTaxRegime, "eight_percent");
    assert.equal(p.nav.pos, "Issue invoice");
    assert.equal(p.nav.customers, "Clients");
    assert.equal(p.nav.products, "Services & packages");
    assert.equal(p.terms.customerSingular, "Client");
    assert.equal(p.terms.saleSingular, "Invoice");
    assert.ok(!p.defaultTools.includes("payroll"));
  }
});

test("category profiles match domain vocabulary for wet markets, hardware, clinics, salons and hotels", () => {
  assert.equal(categoryProfile("wet_market_fish", "grocery").terms.customerSingular, "Suki");
  assert.equal(categoryProfile("construction_supply", "retail").nav.credit, "Charge accounts");
  assert.equal(categoryProfile("clinic", "salon").terms.customerSingular, "Patient");
  assert.equal(categoryProfile("pharmacy", "pharmacy").nav.batches, "FEFO lots & expiry");
  assert.equal(categoryProfile("hotel", "hotel").nav.rooms, "Room board & folios");
  assert.equal(categoryProfile("laundry", "other").nav.jobOrders, "Laundry tickets & stubs");
  assert.equal(categoryProfile("cafe", "cafe").nav.kitchen, "Barista & prep screen");
});

test("compareSolePropRegimes recommends 8% flat for low-expense freelancers and itemized for thin-margin sellers", () => {
  // Freelancer earning ₱900,000/yr with ₱60,000 software/internet expenses (non-VAT):
  // 8% flat = 8% of (900k - 250k) = ₱52,000 (no 3% percentage tax!)
  // OSD = graduated(540k) + 3%(900k) = ₱50,500 + ₱27,000 = ₱77,500
  const freelancer = compareSolePropRegimes(900_000_00, 60_000_00, false);
  assert.equal(freelancer.recommended, "eight_percent");
  assert.equal(freelancer.eightPercent.totalTax, 52_000_00);
  assert.equal(freelancer.osd.totalTax, 77_500_00);

  // Store earning ₱1,500,000/yr with ₱1,300,000 COGS + rent (net ₱200,000 <= ₱250k):
  // Itemized = ₱0 income tax + ₱45,000 percentage tax = ₱45,000
  // 8% flat = 8% of 1,250,000 = ₱100,000
  const thinMarginStore = compareSolePropRegimes(1_500_000_00, 1_300_000_00, false);
  assert.equal(thinMarginStore.recommended, "itemized");
  assert.equal(thinMarginStore.itemized.totalTax, 45_000_00);
});

