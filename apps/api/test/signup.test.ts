/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv, client } from "./setup.ts";

const { env, d1 } = await makeEnv();
const call = client(env);
const base = { password: "signup-pass-1", ownerName: "Ana", contactNumber: "0917", address: "Makati" };

test("sign-up stores the website, rejects a bad one, and starts a 14-day trial", async () => {
  const bad = await call("POST", "/api/v1/auth/register", { ...base, email: "bad@site.ph", businessName: "X", businessType: "salon", website: "not a url" });
  assert.equal(bad.status, 400);

  const reg = await call("POST", "/api/v1/auth/register", { ...base, email: "ana@salon.ph", businessName: "Ana Salon", businessType: "salon", website: "https://anasalon.ph" });
  assert.equal(reg.status, 201, JSON.stringify(reg.data));
  const T = reg.data.accessToken;
  const me = await call("GET", "/api/v1/businesses/me", undefined, T);
  assert.equal(me.data.website, "https://anasalon.ph");

  const ob = await call("GET", "/api/v1/onboarding", undefined, T);
  assert.equal(ob.data.trial, true);
  assert.equal(ob.data.daysLeft, 14);
  assert.equal(ob.data.locked, false);
  assert.equal(ob.data.counts.users, 1);
});

test("setup checklist counts settings and can be dismissed", async () => {
  const reg = await call("POST", "/api/v1/auth/register", { ...base, email: "list@cafe.ph", businessName: "List Cafe", businessType: "cafe" });
  const T = reg.data.accessToken;
  const ob = await call("GET", "/api/v1/onboarding", undefined, T);
  assert.equal(ob.data.checklistDismissed, false);
  for (const k of ["prices", "batches", "quotes", "jobs", "plans", "deposits", "kitchen", "appointments", "tin", "receipt"]) {
    assert.equal(typeof ob.data.counts[k], "number", `missing count ${k}`);
  }
  assert.equal(ob.data.counts.tin, 0);
  assert.equal((await call("PATCH", "/api/v1/businesses/me", { tin: "123-456-789-00000", receipt_header: "List Cafe" }, T)).status, 200);
  const filled = await call("GET", "/api/v1/onboarding", undefined, T);
  assert.equal(filled.data.counts.tin, 1);
  assert.equal(filled.data.counts.receipt, 1);
  assert.equal((await call("PATCH", "/api/v1/businesses/me", { onboarding_step: 99 }, T)).status, 200);
  assert.equal((await call("GET", "/api/v1/onboarding", undefined, T)).data.checklistDismissed, true);
});

test("after the trial ends selling stops until the owner activates a license key", async () => {
  const reg = await call("POST", "/api/v1/auth/register", { ...base, email: "owner@store.ph", businessName: "Store", businessType: "retail" });
  const T = reg.data.accessToken;
  const tenant = reg.data.tenantId;
  const branchId = reg.data.branchId;
  const dev = await call("POST", "/api/v1/devices", { branchId, name: "Counter", platform: "android", hardwareFingerprint: "s-1" }, T);
  const pid = (await call("POST", "/api/v1/products", { name: "Soap", selling_price: 5000, sku: "SOAP" }, T)).data.id;
  let n = 0;
  const sell = () => {
    const d = `SI-${dev.data.terminalCode}-${String(++n).padStart(8, "0")}`;
    return call("POST", "/api/v1/sales", { idempotencyKey: d, branchId, deviceId: dev.data.deviceId, docNumber: d, channel: "takeout", localCreatedAt: new Date().toISOString(), lines: [{ productId: pid, name: "Soap", quantity: 1, unitPrice: 5000 }], clientTotal: 5000, payments: [{ method: "cash", amount: 5000 }] }, T);
  };

  d1.db.exec(`UPDATE license_keys SET expires_at = '2020-01-01T00:00:00.000Z' WHERE tenant_id = '${tenant}'`);
  const ob = await call("GET", "/api/v1/onboarding", undefined, T);
  assert.equal(ob.data.locked, true);
  assert.equal(ob.data.daysLeft, 0);
  assert.equal((await sell()).status, 403);

  d1.db.exec(`INSERT INTO license_keys (id, license_key, plan_id, status, max_branches, max_terminals, max_users, features, created_at, updated_at)
              VALUES ('lk-new', 'PCPOS-AAAA-BBBB-CCCC-DDDD', 'plan_starter', 'unused', 1, 1, 3, '[]', '2026-01-01', '2026-01-01')`);
  assert.equal((await call("POST", "/api/v1/licenses/activate", { licenseKey: "nope" }, T)).status, 404);
  const act = await call("POST", "/api/v1/licenses/activate", { licenseKey: "pcpos-aaaa-bbbb-cccc-dddd" }, T);
  assert.equal(act.status, 200, JSON.stringify(act.data));
  assert.equal(act.data.plan_code, "starter");
  assert.equal((await call("POST", "/api/v1/licenses/activate", { licenseKey: "PCPOS-AAAA-BBBB-CCCC-DDDD" }, T)).status, 409);

  const after = await call("GET", "/api/v1/onboarding", undefined, T);
  assert.equal(after.data.locked, false);
  assert.equal(after.data.trial, false);
  const ok = await sell();
  assert.equal(ok.status, 201, JSON.stringify(ok.data));
});

test("sign-up with a specific industry, a custom label, or a bad choice", async () => {
  const hw = await call("POST", "/api/v1/auth/register", { ...base, email: "hw@buildmart.ph", businessName: "BuildMart", industry: "construction_supply" });
  assert.equal(hw.status, 201, JSON.stringify(hw.data));
  const b = (await call("GET", "/api/v1/businesses/me", undefined, hw.data.accessToken)).data;
  assert.equal(b.business_type, "retail");
  assert.equal(b.industry, "construction_supply");
  assert.ok(JSON.parse(b.enabled_modules).includes("delivery"));

  assert.equal((await call("POST", "/api/v1/auth/register", { ...base, email: "c1@x.ph", businessName: "X", industry: "custom" })).status, 400, "custom needs a label");
  const c = await call("POST", "/api/v1/auth/register", { ...base, email: "c2@x.ph", businessName: "Lola's Ukay", industry: "custom", industryLabel: "Ukay-ukay" });
  assert.equal(c.status, 201);
  const cb = (await call("GET", "/api/v1/businesses/me", undefined, c.data.accessToken)).data;
  assert.deepEqual([cb.business_type, cb.industry, cb.industry_label], ["other", "custom", "Ukay-ukay"]);

  assert.equal((await call("POST", "/api/v1/auth/register", { ...base, email: "c3@x.ph", businessName: "X", industry: "spaceport" })).status, 400);
  const old = await call("POST", "/api/v1/auth/register", { ...base, email: "c4@x.ph", businessName: "Old App", businessType: "cafe" });
  assert.equal(old.status, 201, "older apps that send businessType still work");
});

test("web terminal registration reclaims unused web terminal, returns terminalCode on reuse, and redirects public downloads", async () => {
  const reg = await call("POST", "/api/v1/auth/register", { ...base, email: "jcoffe@cafe.ph", businessName: "JCoffe", industry: "cafe" });
  assert.equal(reg.status, 201);
  const T = reg.data.accessToken;
  const branchId = reg.data.branchId;

  const first = await call("POST", "/api/v1/devices", { branchId, name: "Web POS", platform: "web", hardwareFingerprint: "web-fp-1" }, T);
  assert.equal(first.status, 201, JSON.stringify(first.data));
  assert.equal(first.data.terminalCode, "T01");
  assert.ok(first.data.licenseToken.includes("."));

  const sameFp = await call("POST", "/api/v1/devices", { branchId, name: "Web POS", platform: "web", hardwareFingerprint: "web-fp-1" }, T);
  assert.equal(sameFp.status, 200);
  assert.equal(sameFp.data.reused, true);
  assert.equal(sameFp.data.terminalCode, "T01");
  assert.equal(sameFp.data.deviceId, first.data.deviceId);

  // If browser storage was cleared before any sales were issued, re-registering reclaims T01 instead of stranding it.
  const reclaimed = await call("POST", "/api/v1/devices", { branchId, name: "Web POS", platform: "web", hardwareFingerprint: "web-fp-2" }, T);
  assert.equal(reclaimed.status, 200);
  assert.equal(reclaimed.data.reused, true);
  assert.equal(reclaimed.data.terminalCode, "T01");
  assert.equal(reclaimed.data.deviceId, first.data.deviceId);

  // Once T01 records a sale, a second browser gets its own sequential terminal T02.
  const pid = (await call("POST", "/api/v1/products", { name: "Spanish Latte", selling_price: 12000, sku: "LATTE" }, T)).data.id;
  const sale = await call(
    "POST",
    "/api/v1/sales",
    {
      idempotencyKey: "sale-t01-1",
      branchId,
      deviceId: first.data.deviceId,
      docNumber: "SI-T01-00000001",
      channel: "takeout",
      localCreatedAt: new Date().toISOString(),
      lines: [{ productId: pid, name: "Spanish Latte", quantity: 1, unitPrice: 12000 }],
      clientTotal: 12000,
      payments: [{ method: "cash", amount: 12000 }],
    },
    T,
  );
  assert.equal(sale.status, 201);

  const secondCounter = await call("POST", "/api/v1/devices", { branchId, name: "Web POS Counter 2", platform: "web", hardwareFingerprint: "web-fp-counter-2" }, T);
  assert.equal(secondCounter.status, 201);
  assert.equal(secondCounter.data.terminalCode, "T02");

  const winDl = await call("GET", "/api/v1/public/download/windows");
  assert.equal(winDl.status, 302);
  const andDl = await call("GET", "/api/v1/public/download/android");
  assert.equal(andDl.status, 302);
});

test("starter items: added at sign-up for the business type, and never duplicated", async () => {
  const reg = await call("POST", "/api/v1/auth/register", { ...base, email: "starter@cafe.ph", businessName: "Starter Cafe", industry: "cafe", starterCatalog: true });
  assert.equal(reg.status, 201, JSON.stringify(reg.data));
  const T = reg.data.accessToken;
  const products = await call("GET", "/api/v1/products", undefined, T);
  const list = (Array.isArray(products.data) ? products.data : products.data.items) as { name: string }[];
  assert.ok(list.some((p) => p.name === "Americano"), "cafe starter items missing");
  const again = await call("POST", "/api/v1/products/starter", undefined, T);
  assert.equal(again.status, 201);
  assert.equal(again.data.created, 0);

  const salon = await call("POST", "/api/v1/auth/register", { ...base, email: "starter@salon.ph", businessName: "Starter Salon", industry: "salon" });
  const S = salon.data.accessToken;
  assert.equal((await call("GET", "/api/v1/onboarding", undefined, S)).data.counts.products, 0);
  const add = await call("POST", "/api/v1/products/starter", undefined, S);
  assert.ok(add.data.created >= 5);
  const haircut = (await call("GET", "/api/v1/products", undefined, S)).data;
  const rows = (Array.isArray(haircut) ? haircut : haircut.items) as { name: string; track_stock: number }[];
  assert.equal(rows.find((p) => p.name === "Haircut (men)")?.track_stock, 0);
});
