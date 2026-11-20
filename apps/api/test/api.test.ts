/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyLicense } from "@precodes/core";
import { makeEnv, client, slugOf } from "./setup.ts";
import worker from "../src/index.ts";
import { hmacHex } from "../src/crypto.ts";
import { totpAt } from "../src/totp.ts";

const { env, d1, publicKey } = await makeEnv();
const call = client(env);

const iso = () => new Date().toISOString();
const manilaToday = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);

async function registerBusiness(email: string, extra: Record<string, unknown> = {}) {
  const r = await call("POST", "/api/v1/auth/register", {
    email,
    password: "correct horse battery",
    businessName: "Aling Nena Sari-Sari",
    ownerName: "Nena Cruz",
    contactNumber: "09171234567",
    address: "123 Rizal St, Quezon City",
    businessType: "cafe",
    ...extra,
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data as { tenantId: string; userId: string; branchId: string; accessToken: string };
}

// One business used across tests, built up step by step.
const biz = await registerBusiness("owner@nena.ph");
const T = biz.accessToken;
let deviceId = "";
let terminal = "";
let coffee = "";
let pearls = "";
let milktea = "";
let shiftId = "";
let saleId = "";
let seq = 0;
const nextDoc = () => `SI-${terminal}-${String(++seq).padStart(8, "0")}`;

test("onboarding creates tenant, owner, branch and trial license", async () => {
  const me = await call("GET", "/api/v1/auth/me", undefined, T);
  assert.equal(me.status, 200);
  assert.equal(me.data.isOwner, true);
  assert.ok(me.data.permissions.includes("reports.financial"));
  const lic = await call("GET", "/api/v1/licenses/current", undefined, T);
  assert.equal(lic.data.status, "active");
  assert.equal(lic.data.plan_code, "trial");
  assert.equal(lic.data.usage.branches, 1);
});

test("duplicate registration email is rejected", async () => {
  const r = await call("POST", "/api/v1/auth/register", { email: "owner@nena.ph", password: "another password", businessName: "x", ownerName: "x", contactNumber: "1", address: "x", businessType: "retail" });
  assert.equal(r.status, 409);
});

test("device registration returns a license token the device can verify offline", async () => {
  const r = await call("POST", "/api/v1/devices", { branchId: biz.branchId, name: "Front tablet", platform: "android", hardwareFingerprint: "android-abc-123" }, T);
  assert.equal(r.status, 201, JSON.stringify(r.data));
  deviceId = r.data.deviceId;
  terminal = r.data.terminalCode;
  const payload = await verifyLicense(r.data.licenseToken, publicKey);
  assert.equal(payload.tenantId, biz.tenantId);
  assert.equal(payload.deviceId, deviceId);
  // Limits come from the license; a one-device plan refuses a second device and says how to add one.
  d1.db.exec(`UPDATE license_keys SET max_terminals = 1 WHERE tenant_id = '${biz.tenantId}'`);
  const second = await call("POST", "/api/v1/devices", { branchId: biz.branchId, name: "Second", platform: "android", hardwareFingerprint: "android-other" }, T);
  assert.equal(second.status, 403);
  assert.equal(second.data.error.code, "plan_limit");
  d1.db.exec(`UPDATE license_keys SET max_terminals = 30 WHERE tenant_id = '${biz.tenantId}'`);
});

test("products, recipe ingredients and stock in", async () => {
  const cat = await call("POST", "/api/v1/categories", { name: "Drinks" }, T);
  assert.equal(cat.status, 201);
  const c = await call("POST", "/api/v1/products", { name: "Iced Coffee", selling_price: 11200, cost_price: 4000, category_id: cat.data.id, sku: "IC-01", min_stock: 5 }, T);
  assert.equal(c.status, 201, JSON.stringify(c.data));
  coffee = c.data.id;
  const p = await call("POST", "/api/v1/products", { name: "Tapioca pearls (g)", selling_price: 0, unit: "g", is_ingredient: true }, T);
  pearls = p.data.id;
  const mt = await call("POST", "/api/v1/products", { name: "Milk Tea", selling_price: 9500, track_stock: false, recipe: [{ ingredient_id: pearls, quantity: 50 }] }, T);
  milktea = mt.data.id;
  const stockIn = await call("POST", "/api/v1/inventory/movements", { branchId: biz.branchId, type: "stock_in", reason: "opening stock", items: [{ productId: coffee, quantity: 20 }, { productId: pearls, quantity: 1000 }] }, T);
  assert.equal(stockIn.status, 201, JSON.stringify(stockIn.data));
  const inv = await call("GET", `/api/v1/inventory?branchId=${biz.branchId}`, undefined, T);
  assert.equal(inv.data.find((x: any) => x.id === coffee).on_hand, 20);
});

test("wrong-sign movement is rejected", async () => {
  const r = await call("POST", "/api/v1/inventory/movements", { branchId: biz.branchId, type: "damaged", reason: "dropped", items: [{ productId: coffee, quantity: 2 }] }, T);
  assert.equal(r.status, 400);
});

test("product edits use optimistic versioning", async () => {
  const ok = await call("PATCH", `/api/v1/products/${coffee}`, { version: 1, selling_price: 11200 }, T);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.version, 2);
  const stale = await call("PATCH", `/api/v1/products/${coffee}`, { version: 1, selling_price: 9900 }, T);
  assert.equal(stale.status, 409);
  assert.equal(stale.data.error.details.current.version, 2);
});

test("shift open, then a sale with senior discount, GCash and cash change", async () => {
  const s = await call("POST", "/api/v1/shifts", { branchId: biz.branchId, deviceId, openingCash: 200000 }, T);
  assert.equal(s.status, 201);
  shiftId = s.data.id;

  const docNumber = nextDoc();
  const sale = {
    idempotencyKey: `sale-${docNumber}`,
    branchId: biz.branchId,
    deviceId,
    shiftId,
    docNumber,
    channel: "dine_in",
    localCreatedAt: iso(),
    lines: [
      { lineId: "1", productId: coffee, unitPrice: 11200, quantity: 2 },
      { lineId: "2", productId: milktea, unitPrice: 9500, quantity: 1 },
    ],
    scPwd: [{ type: "SC", idNumber: "SC-0001", name: "Lola Nena", lineIds: ["1"], share: 0.5 }],
    // 1 of 2 coffees for the senior: 112 -> 100 -> 80. Other coffee 112, milk tea 95. Total 287.
    clientTotal: 28700,
    payments: [
      { method: "gcash", amount: 10000, reference: "GC123456789" },
      { method: "cash", amount: 20000 },
    ],
  };
  const r = await call("POST", "/api/v1/sales", sale, T);
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.total, 28700);
  assert.equal(r.data.change, 1300);
  saleId = r.data.saleId;

  // Retrying the same sale is safe.
  const again = await call("POST", "/api/v1/sales", sale, T);
  assert.equal(again.status, 200);
  assert.equal(again.data.duplicate, true);
  assert.equal(again.data.saleId, saleId);

  const inv = await call("GET", `/api/v1/inventory?branchId=${biz.branchId}`, undefined, T);
  assert.equal(inv.data.find((x: any) => x.id === coffee).on_hand, 18, "coffee deducted once");
  assert.equal(inv.data.find((x: any) => x.id === pearls).on_hand, 950, "recipe deducted pearls");

  const detail = await call("GET", `/api/v1/sales/${saleId}`, undefined, T);
  assert.equal(detail.data.sc_pwd_discount, 2000);
  assert.equal(detail.data.payments.find((p: any) => p.method === "gcash").verification, "manual");
});

test("server rejects a sale whose device total disagrees", async () => {
  const docNumber = nextDoc();
  const r = await call("POST", "/api/v1/sales", { idempotencyKey: `bad-${docNumber}`, branchId: biz.branchId, deviceId, docNumber, channel: "takeout", localCreatedAt: iso(), lines: [{ productId: coffee, unitPrice: 11200, quantity: 1 }], clientTotal: 10000, payments: [{ method: "cash", amount: 11200 }] }, T);
  assert.equal(r.status, 422);
  assert.equal(r.data.error.code, "total_mismatch");
  seq--; // number was not used
});

test("full card numbers are refused", async () => {
  const docNumber = nextDoc();
  const r = await call("POST", "/api/v1/sales", { idempotencyKey: `card-${docNumber}`, branchId: biz.branchId, deviceId, docNumber, channel: "takeout", localCreatedAt: iso(), lines: [{ productId: coffee, unitPrice: 11200, quantity: 1 }], payments: [{ method: "credit_card", amount: 11200, cardLast4: "4111111111111111" }] }, T);
  assert.equal(r.status, 400);
  seq--;
});

test("offline sync push: applied, then duplicate, then dependent ordering", async () => {
  const docNumber = nextDoc();
  const op = {
    idempotencyKey: `op-${docNumber}`,
    entity: "sale",
    entityId: crypto.randomUUID(),
    createdAt: iso(),
    payload: { branchId: biz.branchId, shiftId, docNumber, channel: "takeout", localCreatedAt: iso(), lines: [{ productId: coffee, unitPrice: 11200, quantity: 1 }], clientTotal: 11200, payments: [{ method: "cash", amount: 11200 }] },
  };
  const r1 = await call("POST", "/api/v1/sync/push", { deviceId, operations: [op] }, T);
  assert.equal(r1.status, 200);
  assert.equal(r1.data.results[0].result, "applied");
  const r2 = await call("POST", "/api/v1/sync/push", { deviceId, operations: [op] }, T);
  assert.equal(r2.data.results[0].result, "duplicate");

  // A sale referencing a shift the server has not seen is retryable, and stops the batch.
  const orphan = { ...op, idempotencyKey: "orphan", payload: { ...op.payload, shiftId: crypto.randomUUID(), docNumber: nextDoc() } };
  const after = { ...op, idempotencyKey: "after-orphan", payload: { ...op.payload, docNumber: nextDoc() } };
  const r3 = await call("POST", "/api/v1/sync/push", { deviceId, operations: [orphan, after] }, T);
  assert.equal(r3.data.results.length, 1);
  assert.equal(r3.data.results[0].result, "rejected");
  assert.equal(r3.data.results[0].retryable, true);
  seq -= 2;

  const inv = await call("GET", `/api/v1/inventory?branchId=${biz.branchId}`, undefined, T);
  assert.equal(inv.data.find((x: any) => x.id === coffee).on_hand, 17);
});

test("sync pull returns a snapshot then only changes", async () => {
  const full = await call("GET", `/api/v1/sync/pull?since=0&branchId=${biz.branchId}`, undefined, T);
  assert.equal(full.data.full, true);
  assert.ok(full.data.products.length >= 3);
  assert.ok(full.data.business.vat_registered === 1);
  const cursor = full.data.cursor;
  await call("POST", "/api/v1/products", { name: "Ensaymada", selling_price: 4500 }, T);
  const delta = await call("GET", `/api/v1/sync/pull?since=${cursor}`, undefined, T);
  assert.equal(delta.data.products.length, 1);
  assert.equal(delta.data.products[0].name, "Ensaymada");
});

test("standalone tablet upgrade: local category, product, shift, sale and refund sync in one push", async () => {
  const catId = crypto.randomUUID();
  const prodId = crypto.randomUUID();
  const shift = crypto.randomUUID();
  const sale = crypto.randomUUID();
  const item = crypto.randomUUID();
  const docNumber = nextDoc();
  const at = iso();
  const ops = [
    { idempotencyKey: `category:${catId}`, entity: "category", entityId: catId, createdAt: at, payload: { name: "Snacks" } },
    { idempotencyKey: `product:${prodId}`, entity: "product", entityId: prodId, createdAt: at, payload: { name: "Chicharon", selling_price: 3500, category_id: catId, track_stock: false } },
    { idempotencyKey: `shift-open:${shift}`, entity: "shift", entityId: shift, createdAt: at, payload: { action: "open", branchId: biz.branchId, openingCash: 50000, openedAt: at } },
    {
      idempotencyKey: `sale:${sale}`,
      entity: "sale",
      entityId: sale,
      createdAt: at,
      payload: { id: sale, branchId: biz.branchId, shiftId: shift, docNumber, channel: "takeout", localCreatedAt: at, lines: [{ lineId: "1", itemId: item, productId: prodId, unitPrice: 3500, quantity: 2 }], clientTotal: 7000, payments: [{ method: "cash", amount: 10000 }] },
    },
    { idempotencyKey: `refund:${sale}:1`, entity: "refund", entityId: crypto.randomUUID(), createdAt: at, payload: { saleId: sale, reason: "stale", method: "cash", returnToStock: false, items: [{ saleItemId: item, quantity: 1 }] } },
  ];
  const r = await call("POST", "/api/v1/sync/push", { deviceId, operations: ops }, T);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.results.map((x: any) => x.result), ["applied", "applied", "applied", "applied", "applied"], JSON.stringify(r.data.results));
  const detail = await call("GET", `/api/v1/sales/${sale}`, undefined, T);
  assert.equal(detail.data.items[0].id, item, "device item id kept");
  assert.equal(detail.data.refunds[0].amount, 3500);
  const close = await call("POST", `/api/v1/shifts/${shift}/close`, { actualCash: 50000 + 7000 - 3500 }, T);
  assert.equal(close.data.discrepancy, 0);
});

let cashierToken = "";
let managerId = "";

test("staff roles: cashier is limited, manager approves by PIN", async () => {
  const roles = await call("GET", "/api/v1/roles", undefined, T);
  const cashierRole = roles.data.find((r: any) => r.system_role === "cashier").id;
  const mgrRole = roles.data.find((r: any) => r.system_role === "branch_manager").id;
  // A license for 3 users: owner + 2.
  d1.db.exec(`UPDATE license_keys SET max_users = 3 WHERE tenant_id = '${biz.tenantId}'`);
  const c = await call("POST", "/api/v1/users", { email: "cashier@nena.ph", fullName: "Juan Cashier", password: "cashier-pass-1", roleId: cashierRole, branchIds: [biz.branchId], pin: "111100" }, T);
  assert.equal(c.status, 201, JSON.stringify(c.data));
  const m = await call("POST", "/api/v1/users", { email: "mgr@nena.ph", fullName: "Maria Manager", password: "manager-pass-1", roleId: mgrRole, branchIds: [biz.branchId], pin: "432100" }, T);
  managerId = m.data.id;
  const over = await call("POST", "/api/v1/users", { email: "extra@nena.ph", fullName: "Extra", password: "extra-pass-1", roleId: cashierRole, branchIds: [biz.branchId] }, T);
  assert.equal(over.status, 403, "plan user limit enforced");
  assert.equal(over.data.error.code, "plan_limit");
  d1.db.exec(`UPDATE license_keys SET max_users = 100000 WHERE tenant_id = '${biz.tenantId}'`);

  const login = await call("POST", "/api/v1/auth/login", { email: "cashier@nena.ph", password: "cashier-pass-1", business: slugOf(d1, "cashier@nena.ph") });
  assert.equal(login.status, 200);
  cashierToken = login.data.accessToken;

  const fin = await call("GET", `/api/v1/reports/financial?from=${manilaToday()}&to=${manilaToday()}`, undefined, cashierToken);
  assert.equal(fin.status, 403);
  const lic = await call("POST", "/api/v1/branches", { code: "B2", name: "Branch 2" }, cashierToken);
  assert.equal(lic.status, 403);

  const items = (await call("GET", `/api/v1/sales/${saleId}`, undefined, T)).data.items;
  const coffeeLine = items.find((i: any) => i.product_id === coffee);
  const noPin = await call("POST", `/api/v1/sales/${saleId}/refunds`, { idempotencyKey: "rf-1", reason: "spilled", method: "cash", items: [{ saleItemId: coffeeLine.id, quantity: 1 }] }, cashierToken);
  assert.equal(noPin.status, 403);
  const wrongPin = await call("POST", `/api/v1/sales/${saleId}/refunds`, { idempotencyKey: "rf-1", reason: "spilled", method: "cash", items: [{ saleItemId: coffeeLine.id, quantity: 1 }], approverId: managerId, approverPin: "000000" }, cashierToken);
  assert.equal(wrongPin.status, 403);
  const ok = await call("POST", `/api/v1/sales/${saleId}/refunds`, { idempotencyKey: "rf-1", reason: "spilled", method: "cash", items: [{ saleItemId: coffeeLine.id, quantity: 1 }], approverId: managerId, approverPin: "432100" }, cashierToken);
  assert.equal(ok.status, 201, JSON.stringify(ok.data));
  // coffee line net = 80 + 112 = 192.00; one of two = 96.00
  assert.equal(ok.data.amount, 9600);
  assert.equal(ok.data.saleStatus, "partially_refunded");
  const over2 = await call("POST", `/api/v1/sales/${saleId}/refunds`, { idempotencyKey: "rf-2", reason: "x", method: "cash", items: [{ saleItemId: coffeeLine.id, quantity: 2 }], approverId: managerId, approverPin: "432100" }, cashierToken);
  assert.equal(over2.status, 400, "cannot refund more than sold");
});

test("shift close computes expected cash from movements", async () => {
  await call("POST", `/api/v1/shifts/${shiftId}/cash`, { type: "cash_out", amount: 5000, reason: "ice delivery" }, T);
  // opening 2000 + cash sale 187 (200 tendered - 13 change) + sync sale 112 - refund 96 - cash out 50 = 2153.00
  const r = await call("POST", `/api/v1/shifts/${shiftId}/close`, { actualCash: 215000 }, T);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.expected, 215300);
  assert.equal(r.data.discrepancy, -300);
  const approve = await call("POST", `/api/v1/shifts/${shiftId}/approve`, { note: "short 3 pesos, coins" }, T);
  assert.equal(approve.status, 200);
});

test("reports separate gross, discounts, refunds and net", async () => {
  const d = manilaToday();
  const fin = await call("GET", `/api/v1/reports/financial?from=${d}&to=${d}`, undefined, T);
  assert.equal(fin.status, 200);
  // includes the ₱70 standalone-upgrade sale and its ₱35 refund
  assert.equal(fin.data.sales_after_discounts, 28700 + 11200 + 7000);
  assert.equal(fin.data.refunds, 9600 + 3500);
  assert.equal(fin.data.net_sales, 28700 + 11200 + 7000 - 9600 - 3500);
  assert.equal(fin.data.sc_pwd_discounts, 2000);
  const csv = await call("GET", `/api/v1/reports/sales-by-product?from=${d}&to=${d}&format=csv`, undefined, T);
  assert.match(csv.data, /^product_id,name,category,quantity,net_sales,cost/);
});

test("X-reading any time; Z-reading once per day with running grand total", async () => {
  const d = manilaToday();
  const x = await call("POST", "/api/v1/readings/x", { deviceId, businessDate: d }, T);
  assert.equal(x.status, 200);
  const z = await call("POST", "/api/v1/readings/z", { deviceId, businessDate: d }, T);
  assert.equal(z.status, 201, JSON.stringify(z.data));
  assert.equal(z.data.zCounter, 1);
  assert.equal(z.data.grandTotalAfter, 28700 + 11200 + 7000 - 9600 - 3500);
  const z2 = await call("POST", "/api/v1/readings/z", { deviceId, businessDate: d }, T);
  assert.equal(z2.status, 409);
});

test("electronic journal detects tampering", async () => {
  const ok = await call("GET", `/api/v1/journal/${deviceId}/verify`, undefined, T);
  assert.equal(ok.data.valid, true);
  assert.ok(ok.data.entries >= 3);
  d1.db.exec("UPDATE electronic_journal_entries SET content = replace(content, '28700', '1') WHERE doc_type = 'SI'");
  const bad = await call("GET", `/api/v1/journal/${deviceId}/verify`, undefined, T);
  assert.equal(bad.data.valid, false);
});

test("product photos: type checked by content, served only to the owning business, listed in sync", async () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const up = await worker.fetch(new Request(`https://api.test/api/v1/products/${coffee}/images`, { method: "POST", headers: { authorization: `Bearer ${T}`, "content-type": "image/png" }, body: png }), env);
  assert.equal(up.status, 201);
  const { id } = await up.json();
  const fake = await worker.fetch(new Request(`https://api.test/api/v1/products/${coffee}/images`, { method: "POST", headers: { authorization: `Bearer ${T}`, "content-type": "image/png" }, body: new TextEncoder().encode("<svg onload=alert(1)>") }), env);
  assert.equal(fake.status, 400, "a script disguised as an image is refused");
  const got = await call("GET", `/api/v1/products/${coffee}/images/${id}`, undefined, T);
  assert.deepEqual([...got.data], [...png]);
  const list = await call("GET", "/api/v1/products?q=Iced", undefined, T);
  assert.equal(list.data.items[0].image_id, id);
  const pull = await call("GET", "/api/v1/sync/pull?since=0", undefined, T);
  assert.ok(pull.data.images.some((i: any) => i.id === id));
  const other = await registerBusiness("owner@other-photo.ph", { businessName: "Other" });
  assert.equal((await call("GET", `/api/v1/products/${coffee}/images/${id}`, undefined, other.accessToken)).status, 404);
});

test("sizes and add-ons: set, archive on removal, sold with ingredient deduction, sent in delta pull", async () => {
  const before = await call("GET", "/api/v1/sync/pull?since=0", undefined, T);
  const opts = await call("PUT", `/api/v1/products/${milktea}/options`, {
    variants: [{ name: "Regular", price_delta: 0 }, { name: "Large", price_delta: 2000 }],
    modifiers: [
      { group_name: "Sugar", name: "50%", min_select: 1, max_select: 1 },
      { group_name: "Sugar", name: "100%", min_select: 1, max_select: 1 },
      { group_name: "Add-ons", name: "Extra pearls", price_delta: 1500, ingredient_id: pearls, ingredient_qty: 30, max_select: 3 },
    ],
  }, T);
  assert.equal(opts.status, 200, JSON.stringify(opts.data));
  assert.equal(opts.data.variants.length, 2);
  const large = opts.data.variants.find((x: any) => x.name === "Large");
  const extra = opts.data.modifiers.find((x: any) => x.name === "Extra pearls");
  const delta = await call("GET", `/api/v1/sync/pull?since=${before.data.cursor}`, undefined, T);
  assert.deepEqual(delta.data.optionProductIds, [milktea]);
  assert.equal(delta.data.modifiers.length, 3);

  const pearlsBefore = (await call("GET", `/api/v1/inventory?branchId=${biz.branchId}`, undefined, T)).data.find((x: any) => x.id === pearls).on_hand;
  const docNumber = nextDoc();
  const sale = await call("POST", "/api/v1/sales", {
    idempotencyKey: `opt-${docNumber}`, branchId: biz.branchId, deviceId, docNumber, channel: "takeout", localCreatedAt: iso(),
    lines: [{ productId: milktea, variantId: large.id, unitPrice: 9500 + 2000, quantity: 2, modifiers: [{ modifierId: extra.id, name: "Extra pearls", priceDelta: 1500 }] }],
    clientTotal: (9500 + 2000 + 1500) * 2,
    payments: [{ method: "cash", amount: 26000 }],
  }, T);
  assert.equal(sale.status, 201, JSON.stringify(sale.data));
  const pearlsAfter = (await call("GET", `/api/v1/inventory?branchId=${biz.branchId}`, undefined, T)).data.find((x: any) => x.id === pearls).on_hand;
  assert.equal(pearlsBefore - pearlsAfter, 2 * 50 + 2 * 30, "recipe pearls plus extra-pearls add-on");

  const removed = await call("PUT", `/api/v1/products/${milktea}/options`, { variants: [{ id: large.id, name: "Large", price_delta: 2000 }], modifiers: [] }, T);
  assert.equal(removed.data.variants.length, 1);
  assert.equal(removed.data.modifiers.length, 0);
  const archived = d1.db.prepare("SELECT COUNT(*) AS n FROM product_modifiers WHERE product_id = ? AND archived_at IS NOT NULL").get(milktea) as { n: number };
  assert.equal(archived.n, 3, "removed options are archived, not deleted");
});

test("CSV import: creates, updates by SKU, makes categories, adds opening stock, reports bad rows", async () => {
  const r = await call("POST", "/api/v1/products/import", {
    branchId: biz.branchId,
    rows: [
      { name: "Lucky Me Pancit Canton", sku: "LM-PC", barcode: "4800016644", category: "Noodles", selling_price: 1800, cost_price: 1400, opening_stock: 48 },
      { name: "Kopiko Brown", sku: "KOP-B", category: "Coffee", selling_price: 1000, opening_stock: 24 },
      { name: "Iced Coffee", sku: "IC-01", selling_price: 11500, cost_price: 4000 },
      { name: "", sku: "BAD-1", selling_price: 100 },
      { name: "Dup", sku: "LM-PC", selling_price: 100 },
      { name: "Negative", sku: "NEG", selling_price: 100, opening_stock: -2 },
    ],
  }, T);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.created, 2);
  assert.equal(r.data.updated, 1);
  assert.equal(r.data.stocked, 2);
  assert.deepEqual(r.data.errors.map((e: any) => e.row), [4, 5, 6]);
  const coffeeNow = await call("GET", `/api/v1/products/${coffee}`, undefined, T);
  assert.equal(coffeeNow.data.selling_price, 11500);
  const inv = (await call("GET", `/api/v1/inventory?branchId=${biz.branchId}`, undefined, T)).data;
  assert.equal(inv.find((x: any) => x.sku === "LM-PC").on_hand, 48);
  const cats = await call("GET", "/api/v1/categories", undefined, T);
  assert.ok(cats.data.some((c: any) => c.name === "Noodles"));
});

test("tenant isolation: another business cannot see these records", async () => {
  const other = await registerBusiness("owner@kape.ph", { businessName: "Kape Tayo" });
  for (const path of [`/api/v1/sales/${saleId}`, `/api/v1/products/${coffee}`]) {
    const r = await call("GET", path, undefined, other.accessToken);
    assert.equal(r.status, 404, path);
  }
  const inv = await call("GET", `/api/v1/inventory?branchId=${biz.branchId}`, undefined, other.accessToken);
  assert.equal(inv.status, 404);
  const sales = await call("GET", "/api/v1/sales", undefined, other.accessToken);
  assert.equal(sales.data.length, 0);
  const patch = await call("PATCH", `/api/v1/products/${coffee}`, { version: 2, selling_price: 1 }, other.accessToken);
  assert.equal(patch.status, 404);
  const sync = await call("POST", "/api/v1/sync/push", { deviceId, operations: [] }, other.accessToken);
  assert.equal(sync.status, 403, "cannot push as another tenant's device");
});

test("delivery integration in mock mode: inbox, duplicates, signatures, statuses", async () => {
  const prod = await call("POST", "/api/v1/integrations", { platform: "grabfood", environment: "production", credentials: { apiKey: "x" } }, T);
  assert.equal(prod.status, 403, "production refused until the connector is activated");

  const integ = await call("POST", "/api/v1/integrations", { platform: "grabfood", environment: "mock", credentials: { apiKey: "secret-value" } }, T);
  assert.equal(integ.status, 201);
  const id = integ.data.id;
  assert.equal((await call("POST", `/api/v1/integrations/${id}/stores`, { externalStoreId: "GF-STORE-1", branchId: biz.branchId }, T)).status, 201);
  await call("PUT", `/api/v1/integrations/${id}/products`, { mappings: [{ externalProductId: "GF-COFFEE", name: "Iced Coffee (Grab)", productId: coffee }] }, T);

  const unmapped = await call("GET", `/api/v1/integrations/${id}/unmapped`, undefined, T);
  assert.ok(unmapped.data.internalWithoutExternal.some((p: any) => p.id === milktea));

  const order = await call("POST", `/api/v1/integrations/${id}/test-order`, { items: [{ externalProductId: "GF-COFFEE", name: "Iced Coffee", quantity: 2, unitPrice: 13900 }] }, T);
  assert.equal(order.status, 200, JSON.stringify(order.data));
  const inbox = await call("GET", "/api/v1/integrations/orders", undefined, T);
  assert.equal(inbox.data.length, 1);
  assert.equal(inbox.data[0].isTest, true, "mock orders are labelled as tests");
  assert.equal(inbox.data[0].items[0].product_id, coffee);

  // Redelivered webhook with the same event id
  const body = JSON.stringify({ eventId: "evt-1", kind: "order_status", externalStoreId: "GF-STORE-1", externalOrderId: order.data.externalOrderId, status: "cancelled", occurredAt: iso() });
  const sig = await hmacHex("mock-secret", body);
  const bad = await call("POST", "/api/v1/integrations/webhooks/grabfood/mock", body, undefined, { "x-precodes-signature": "deadbeef" });
  assert.equal(bad.status, 401);

  const accept = await call("POST", `/api/v1/integrations/orders/${inbox.data[0].id}/status`, { status: "accepted" }, T);
  assert.equal(accept.status, 200);
  const stale = await call("POST", `/api/v1/integrations/orders/${inbox.data[0].id}/status`, { status: "accepted" }, T);
  assert.equal(stale.status, 409);

  const first = await call("POST", "/api/v1/integrations/webhooks/grabfood/mock", body, undefined, { "x-precodes-signature": sig });
  assert.equal(first.status, 200);
  assert.equal(first.data.applied, true);
  const dup = await call("POST", "/api/v1/integrations/webhooks/grabfood/mock", body, undefined, { "x-precodes-signature": sig });
  assert.equal(dup.data.duplicate, true);

  // Mock orders never touch real stock.
  const inv = await call("GET", `/api/v1/inventory?branchId=${biz.branchId}`, undefined, T);
  assert.equal(inv.data.find((x: any) => x.id === coffee).on_hand, 18);

  const logs = await call("GET", `/api/v1/integrations/${id}/logs`, undefined, T);
  assert.ok(logs.data.jobs.some((j: any) => j.kind === "push_status"));
  const stored = d1.db.prepare("SELECT ciphertext FROM integration_credentials WHERE integration_id = ?").get(id) as { ciphertext: string };
  assert.ok(!stored.ciphertext.includes("secret-value"), "credentials are encrypted at rest");
});

test("purchase order: items listed, partial then full receiving updates stock and cost", async () => {
  const sup = await call("POST", "/api/v1/suppliers", { name: "Bean Supplier" }, T);
  const po = await call("POST", "/api/v1/purchases", { branchId: biz.branchId, supplierId: sup.data.id, submit: true, items: [{ productId: coffee, quantity: 10, unitCost: 4500 }] }, T);
  assert.equal(po.status, 201);
  const items = await call("GET", `/api/v1/purchases/${po.data.id}/items`, undefined, T);
  assert.equal(items.data[0].product_name, "Iced Coffee");
  const before = (await call("GET", `/api/v1/inventory?branchId=${biz.branchId}`, undefined, T)).data.find((x: any) => x.id === coffee).on_hand;
  const part = await call("POST", `/api/v1/purchases/${po.data.id}/receive`, { items: [{ itemId: items.data[0].id, quantity: 4 }] }, T);
  assert.equal(part.data.status, "partially_received");
  const over = await call("POST", `/api/v1/purchases/${po.data.id}/receive`, { items: [{ itemId: items.data[0].id, quantity: 7 }] }, T);
  assert.equal(over.status, 400, "cannot receive more than ordered");
  const rest = await call("POST", `/api/v1/purchases/${po.data.id}/receive`, { items: [{ itemId: items.data[0].id, quantity: 6 }], supplierInvoiceRef: "DR-100" }, T);
  assert.equal(rest.data.status, "received");
  const inv = (await call("GET", `/api/v1/inventory?branchId=${biz.branchId}`, undefined, T)).data.find((x: any) => x.id === coffee);
  assert.equal(inv.on_hand, before + 10);
  assert.equal(inv.cost_price, 4500);
});

test("stock transfer between branches: listed while in transit, received once", async () => {
  // The trial plan allows one branch; raise it through the provider-free path by editing the license row directly.
  d1.db.exec(`UPDATE license_keys SET max_branches = 3 WHERE tenant_id = '${biz.tenantId}'`);
  const b2 = await call("POST", "/api/v1/branches", { code: "B2", name: "Branch 2" }, T);
  assert.equal(b2.status, 201, JSON.stringify(b2.data));
  const x = await call("POST", "/api/v1/inventory/transfers", { fromBranchId: biz.branchId, toBranchId: b2.data.id, items: [{ productId: coffee, quantity: 3 }] }, T);
  assert.equal(x.status, 201);
  const incoming = await call("GET", `/api/v1/inventory/transfers?branchId=${b2.data.id}`, undefined, T);
  assert.equal(incoming.data.length, 1);
  assert.equal(incoming.data[0].items[0].quantity, 3);
  assert.equal((await call("POST", `/api/v1/inventory/transfers/${x.data.id}/receive`, {}, T)).status, 200);
  assert.equal((await call("POST", `/api/v1/inventory/transfers/${x.data.id}/receive`, {}, T)).status, 409, "cannot receive twice");
  const inv2 = (await call("GET", `/api/v1/inventory?branchId=${b2.data.id}`, undefined, T)).data.find((r: any) => r.id === coffee);
  assert.equal(inv2.on_hand, 3);
});

test("cashier with readings.x can list their branch terminals but not register one", async () => {
  const list = await call("GET", "/api/v1/devices", undefined, cashierToken);
  assert.equal(list.status, 200);
  assert.ok(list.data.every((d: any) => d.branch_id === biz.branchId));
  const reg = await call("POST", "/api/v1/devices", { branchId: biz.branchId, name: "x", platform: "web", hardwareFingerprint: "web-x" }, cashierToken);
  assert.equal(reg.status, 403);
});

test("revoking a device ends its sessions", async () => {
  const login = await call("POST", "/api/v1/auth/login", { email: "owner@nena.ph", password: "correct horse battery", deviceId });
  assert.equal(login.status, 200);
  const devToken = login.data.accessToken;
  assert.equal((await call("POST", `/api/v1/devices/${deviceId}/heartbeat`, {}, devToken)).status, 200);
  assert.equal((await call("POST", `/api/v1/devices/${deviceId}/revoke`, {}, T)).status, 200);
  assert.equal((await call("GET", "/api/v1/auth/me", undefined, devToken)).status, 401);
});

test("refresh tokens rotate and reuse is rejected", async () => {
  const login = await call("POST", "/api/v1/auth/login", { email: "owner@nena.ph", password: "correct horse battery" });
  const r1 = await call("POST", "/api/v1/auth/refresh", { refreshToken: login.data.refreshToken });
  assert.equal(r1.status, 200);
  const reuse = await call("POST", "/api/v1/auth/refresh", { refreshToken: login.data.refreshToken });
  assert.equal(reuse.status, 401);
});

test("login lockout after repeated failures", async () => {
  for (let i = 0; i < 5; i++) await call("POST", "/api/v1/auth/login", { email: "mgr@nena.ph", password: "wrong", business: slugOf(d1, "mgr@nena.ph") });
  const r = await call("POST", "/api/v1/auth/login", { email: "mgr@nena.ph", password: "manager-pass-1", business: slugOf(d1, "mgr@nena.ph") });
  assert.equal(r.status, 401);
  assert.match(r.data.error.message, /too many/);
});

test("provider admin must enrol 2FA, sees no sales data, and controls licenses", async () => {
  const boot = await call("POST", "/api/v1/auth/provider-bootstrap", { email: "admin@asensopro.com", fullName: "Precodes Admin", password: "provider-password-123" });
  assert.equal(boot.status, 201);
  const l1 = await call("POST", "/api/v1/auth/login", { email: "admin@asensopro.com", password: "provider-password-123" });
  assert.equal(l1.data.mustEnroll2fa, true);
  const blocked = await call("GET", "/api/v1/provider/overview", undefined, l1.data.accessToken);
  assert.equal(blocked.status, 403);

  const setup = await call("POST", "/api/v1/auth/2fa/setup", {}, l1.data.accessToken);
  const code = await totpAt(setup.data.secret, Date.now());
  assert.equal((await call("POST", "/api/v1/auth/2fa/enable", { pending: setup.data.pending, code }, l1.data.accessToken)).status, 200);
  const l2 = await call("POST", "/api/v1/auth/login", { email: "admin@asensopro.com", password: "provider-password-123", totpCode: await totpAt(setup.data.secret, Date.now()) });
  assert.equal(l2.status, 200);
  const P = l2.data.accessToken;

  const ov = await call("GET", "/api/v1/provider/overview", undefined, P);
  assert.equal(ov.status, 200);
  assert.equal(ov.data.businesses_total, 3); // main test business, isolation test, photo test
  assert.equal(ov.data.trials_active, 3);
  assert.equal(ov.data.signups_7d, 3);
  assert.equal(ov.data.recent_signups.length, 3);
  assert.ok(ov.data.by_type.length >= 1);
  assert.ok(!("total_sales" in ov.data), "overview carries no sales figures");
  const biz = await call("GET", "/api/v1/provider/businesses", undefined, P);
  assert.equal(biz.data[0].plan_code, "trial");
  assert.ok(biz.data[0].license_id);
  assert.equal((await call("GET", "/api/v1/sales", undefined, P)).status, 403, "provider cannot read tenant sales");

  const plans = await call("GET", "/api/v1/provider/plans", undefined, P);
  const growth = plans.data.find((p: any) => p.code === "growth");
  const keys = await call("POST", "/api/v1/provider/licenses", { planId: growth.id, count: 1 }, P);
  assert.equal(keys.status, 201);
  const reg = await call("POST", "/api/v1/auth/register", { email: "owner@growth.ph", password: "growth-pass-123", businessName: "Growth Resto", ownerName: "G", contactNumber: "1", address: "Makati", businessType: "restaurant", licenseKey: keys.data[0].licenseKey });
  assert.equal(reg.status, 201);
  const reuse = await call("POST", "/api/v1/auth/register", { email: "owner2@growth.ph", password: "growth-pass-123", businessName: "Copy", ownerName: "G", contactNumber: "1", address: "x", businessType: "retail", licenseKey: keys.data[0].licenseKey });
  assert.equal(reuse.status, 409, "a license key activates once");

  const suspend = await call("POST", `/api/v1/provider/licenses/${keys.data[0].id}/actions`, { action: "suspend" }, P);
  assert.equal(suspend.data.status, "suspended");
  const audit = await call("GET", "/api/v1/provider/audit", undefined, P);
  assert.ok(audit.data.some((x: any) => x.action === "provider.license_suspend"));
});

test("owner insights match the financial report, and the tax page adds up", async () => {
  const day = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
  const e = await call("POST", "/api/v1/expenses", { branchId: biz.branchId, category: "Supplies", amount: 112000, inputVat: 12000, supplierName: "Puregold", expenseDate: day, paymentMethod: "cash" }, T);
  assert.equal(e.status, 201, JSON.stringify(e.data));
  assert.equal((await call("POST", "/api/v1/expenses", { branchId: biz.branchId, category: "Supplies", amount: 100, inputVat: 500, expenseDate: day, paymentMethod: "cash" }, T)).status, 400);
  const q = `from=${day}&to=${day}`;
  const ins = await call("GET", `/api/v1/insights?${q}`, undefined, T);
  assert.equal(ins.status, 200, JSON.stringify(ins.data));
  const fin = await call("GET", `/api/v1/reports/financial?${q}`, undefined, T);
  assert.equal(ins.data.kpis.netSales, fin.data.net_sales);
  assert.equal(ins.data.kpis.expenses, fin.data.expenses);
  assert.equal(ins.data.kpis.grossProfit, fin.data.gross_profit);
  assert.equal(ins.data.series.length, 1);
  assert.equal(ins.data.series[0].sales, ins.data.kpis.netSales);
  assert.equal(ins.data.heat.length, 7);
  assert.equal(ins.data.today.transactions, ins.data.kpis.transactions);
  assert.ok(ins.data.products.length > 0);

  const tax = await call("GET", `/api/v1/tax/overview?year=${day.slice(0, 4)}`, undefined, T);
  assert.equal(tax.status, 200, JSON.stringify(tax.data));
  assert.equal(tax.data.quarters.length, 4);
  const qq = tax.data.quarters.find((x: any) => x.state === "open");
  assert.ok(qq.inputVat >= 12000);
  assert.ok(tax.data.deadlines.length > 0);
  assert.equal((await call("PUT", "/api/v1/tax/settings", { regime: "eight_percent" }, T)).status, 200);
  assert.equal((await call("GET", `/api/v1/tax/overview?year=${day.slice(0, 4)}`, undefined, T)).data.regime, "eight_percent");
  await call("PUT", "/api/v1/tax/settings", { regime: "graduated" }, T);
});

test("palista: utang sale, balance, payment, terms, reminder; today's prices; exports", async () => {
  // The trial allows every feature; switch Palista on as the owner would.
  const feats = await call("GET", "/api/v1/business/features", undefined, T);
  const on = feats.data.items.filter((i: any) => i.on).map((i: any) => i.id);
  assert.equal((await call("PUT", "/api/v1/business/features", { on: [...on, "credit", "daily_prices"] }, T)).status, 200);
  const cust = await call("POST", "/api/v1/customers", { name: "Aling Rosa", contact_number: "0917 000 1111" }, T);
  assert.equal(cust.status, 201, JSON.stringify(cust.data));
  const cid = cust.data.id;
  const base = (doc: string, payments: unknown[], customerId?: string) => ({ idempotencyKey: `pal-${doc}`, branchId: biz.branchId, deviceId, docNumber: doc, channel: "takeout", localCreatedAt: iso(), lines: [{ lineId: "1", productId: milktea, unitPrice: 9500, quantity: 2 }], clientTotal: 19000, payments, ...(customerId ? { customerId } : {}) });
  const d1n = nextDoc();
  assert.equal((await call("POST", "/api/v1/sales", base(d1n, [{ method: "credit", amount: 19000 }]), T)).status, 400, "utang needs a customer");
  const d2n = nextDoc();
  const s = await call("POST", "/api/v1/sales", base(d2n, [{ method: "cash", amount: 5000 }, { method: "credit", amount: 14000 }], cid), T);
  assert.equal(s.status, 201, JSON.stringify(s.data));
  let pal = await call("GET", "/api/v1/palista", undefined, T);
  assert.equal(pal.data.customers.find((c: any) => c.id === cid).credit_balance, 14000);
  assert.equal((await call("POST", `/api/v1/palista/${cid}/payments`, { amount: 20000, method: "cash" }, T)).status, 400);
  assert.equal((await call("POST", `/api/v1/palista/${cid}/payments`, { amount: 4000, method: "gcash" }, T)).data.balance, 10000);
  assert.equal((await call("PUT", `/api/v1/palista/${cid}/terms`, { limit: 5000, dueDays: 15 }, T)).status, 200);
  pal = await call("GET", "/api/v1/palista", undefined, T);
  const row = pal.data.customers.find((c: any) => c.id === cid);
  assert.equal(row.over_limit, true);
  const led = await call("GET", `/api/v1/palista/${cid}`, undefined, T);
  assert.deepEqual(led.data.entries.map((e: any) => e.kind).sort(), ["charge", "payment"]);
  assert.match((await call("POST", `/api/v1/palista/${cid}/remind`, {}, T)).data.message, /₱100\.00/);

  // Today's prices.
  const pr = await call("PUT", "/api/v1/products/prices", { items: [{ id: milktea, price: 9900 }, { id: coffee, price: 11200 }] }, T);
  assert.equal(pr.status, 200, JSON.stringify(pr.data));
  assert.ok(pr.data.changed >= 1);
  assert.equal((await call("GET", `/api/v1/products/${milktea}/price-history`, undefined, T)).data[0].new_price, 9900);

  // Exports.
  const list = await call("GET", "/api/v1/exports", undefined, T);
  for (const ds of list.data) {
    const res = await call("GET", `/api/v1/exports/${ds.id}?format=json&from=2026-01-01&to=2026-12-31`, undefined, T);
    assert.equal(res.status, 200, `${ds.id}: ${JSON.stringify(res.data)}`);
  }
  const sales = await call("GET", "/api/v1/exports/sales?format=json&from=2026-01-01&to=2026-12-31", undefined, T);
  assert.ok(sales.data.some((x: any) => x.receipt === d2n && x.paid_by.includes("credit")));
  assert.equal(typeof sales.data[0].total, "string", "money in pesos");
  const csv = await call("GET", "/api/v1/exports/palista?from=2026-01-01&to=2026-12-31", undefined, T);
  assert.equal(csv.status, 200);
});

test("job orders: claim stub code, scan, status, ready message, deposit at pick-up, public tracking", async () => {
  const feats = await call("GET", "/api/v1/business/features", undefined, T);
  const on = feats.data.items.filter((i: any) => i.on).map((i: any) => i.id);
  assert.equal((await call("PUT", "/api/v1/business/features", { on: [...on, "job_orders"] }, T)).status, 200);
  const jo = await call("POST", "/api/v1/job-orders", { branchId: biz.branchId, customerName: "Mang Ben", contactNumber: "0918 222 3333", description: "Wash dry fold", items: [{ productId: milktea, name: "Wash dry fold (kg)", quantity: 6.5, unitPrice: 3500 }], deposit: 10000, depositMethod: "cash" }, T);
  assert.equal(jo.status, 201, JSON.stringify(jo.data));
  assert.match(jo.data.code, /^AP-JO-\d{6}-[2-9A-HJ-NP-Z]{8}$/);
  assert.equal(jo.data.total, 22750);
  assert.equal(jo.data.balance, 12750);
  const id = jo.data.id;

  // The Scan button on any POS.
  const scan = await call("GET", `/api/v1/codes/${jo.data.code.toLowerCase()}`, undefined, T);
  assert.equal(scan.status, 200);
  assert.equal(scan.data.kind, "job_order");
  assert.equal(scan.data.id, id);
  assert.equal((await call("GET", "/api/v1/codes/4800016644566", undefined, T)).data.error.code, "not_asenso_code");
  assert.equal((await call("GET", "/api/v1/codes/AP-JO-000999-ABCDEFGH", undefined, T)).status, 404);

  assert.equal((await call("POST", `/api/v1/job-orders/${id}/status`, { status: "in_progress" }, T)).status, 200);
  const ready = await call("POST", `/api/v1/job-orders/${id}/status`, { status: "ready" }, T);
  assert.match(ready.data.readyMessage, /ready for pick-up.*₱127\.50/);
  const list = await call("GET", `/api/v1/job-orders?branchId=${biz.branchId}&status=open`, undefined, T);
  assert.equal(list.data.counts.ready, 1);

  // Customer checks status without signing in; only stub details come back.
  const pub = await call("GET", `/api/v1/public/track/${jo.data.code}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.data.statusLabel, "Ready for pick-up");
  assert.equal(pub.data.contact_number, undefined);

  // Pick-up: the sale pays the balance in cash and the deposit counts as paid.
  const doc = nextDoc();
  const sale = await call("POST", "/api/v1/sales", { idempotencyKey: `jo-${doc}`, branchId: biz.branchId, deviceId, docNumber: doc, channel: "takeout", localCreatedAt: iso(), lines: [{ lineId: "1", productId: milktea, unitPrice: 3500, quantity: 6.5 }], clientTotal: 22750, payments: [{ method: "deposit", amount: 10000 }, { method: "cash", amount: 12750 }], depositFrom: { type: "job_order", id } }, T);
  assert.equal(sale.status, 201, JSON.stringify(sale.data));
  assert.equal((await call("POST", `/api/v1/job-orders/${id}/claim`, { saleId: sale.data.id ?? sale.data.saleId }, T)).data.status, "claimed");
  const after = await call("GET", `/api/v1/job-orders/${id}`, undefined, T);
  assert.equal(after.data.deposit_applied, 10000);
  assert.deepEqual(after.data.events.map((e: any) => e.status), ["received", "in_progress", "ready", "claimed"]);
  assert.equal((await call("POST", `/api/v1/job-orders/${id}/status`, { status: "ready" }, T)).status, 409, "claimed is final");
});

test("container deposits: slip with code, holders, partial return refund, scan", async () => {
  const feats = await call("GET", "/api/v1/business/features", undefined, T);
  const on = feats.data.items.filter((i: any) => i.on).map((i: any) => i.id);
  assert.equal((await call("PUT", "/api/v1/business/features", { on: [...on, "container_deposits", "memberships"] }, T)).status, 200);
  const t = await call("POST", "/api/v1/container-types", { name: "5-gal round", depositAmount: 25000 }, T);
  assert.equal(t.status, 201, JSON.stringify(t.data));
  const dp = await call("POST", "/api/v1/container-deposits", { branchId: biz.branchId, typeId: t.data.id, quantity: 3, customerName: "Aling Nena", method: "cash" }, T);
  assert.equal(dp.status, 201, JSON.stringify(dp.data));
  assert.equal(dp.data.paid, 75000);
  assert.match(dp.data.code, /^AP-DP-/);
  const scan = await call("GET", `/api/v1/codes/${dp.data.code}`, undefined, T);
  assert.equal(scan.data.kind, "deposit");
  assert.equal((await call("POST", `/api/v1/container-deposits/${dp.data.id}/return`, { quantity: 4, method: "cash" }, T)).status, 409);
  const ret = await call("POST", `/api/v1/container-deposits/${dp.data.id}/return`, { quantity: 1, deduction: 5000, method: "cash", note: "cracked" }, T);
  assert.equal(ret.data.refund, 20000);
  assert.equal(ret.data.stillOut, 2);
  const list = await call("GET", "/api/v1/container-deposits", undefined, T);
  assert.equal(list.data.totals.containers, 2);
  assert.equal(list.data.totals.held, 50000);
  assert.equal(list.data.holders[0].holding, 2);
  assert.equal((await call("GET", "/api/v1/container-types", undefined, T)).data[0].out_count, 2);
});

test("memberships: plan with product, pending until sold, activate once, check-in, renew early, scan, public pass", async () => {
  const plan = await call("POST", "/api/v1/membership-plans", { name: "Monthly pass", days: 30, price: 120000 }, T);
  assert.equal(plan.status, 201, JSON.stringify(plan.data));
  const m = await call("POST", "/api/v1/memberships", { branchId: biz.branchId, planId: plan.data.id, memberName: "Carlo Reyes", contactNumber: "0917 111 2222" }, T);
  assert.equal(m.status, 201, JSON.stringify(m.data));
  assert.equal(m.data.state, "pending_payment");
  const id = m.data.id;
  assert.equal((await call("POST", `/api/v1/memberships/${id}/checkin`, {}, T)).status, 409, "not paid yet");
  const sell = async () => {
    const doc = nextDoc();
    const s = await call("POST", "/api/v1/sales", { idempotencyKey: `mb-${doc}`, branchId: biz.branchId, deviceId, docNumber: doc, channel: "takeout", localCreatedAt: iso(), lines: [{ lineId: "1", productId: plan.data.productId, unitPrice: 120000, quantity: 1 }], clientTotal: 120000, payments: [{ method: "cash", amount: 120000 }] }, T);
    assert.equal(s.status, 201, JSON.stringify(s.data));
    return s.data.saleId ?? s.data.id;
  };
  const sale1 = await sell();
  const act = await call("POST", `/api/v1/memberships/${id}/activate`, { saleId: sale1 }, T);
  assert.equal(act.data.state, "active");
  assert.equal(act.data.days_left, 30);
  const again = await call("POST", `/api/v1/memberships/${id}/activate`, { saleId: sale1 }, T);
  assert.equal(again.data.ends_on, act.data.ends_on, "same sale never adds days twice");
  const scan = await call("GET", `/api/v1/codes/${m.data.code}`, undefined, T);
  assert.equal(scan.data.kind, "membership");
  assert.equal(scan.data.record.can_check_in, true);
  assert.equal((await call("POST", `/api/v1/memberships/${id}/checkin`, { branchId: biz.branchId }, T)).status, 200);
  assert.equal((await call("POST", `/api/v1/memberships/${id}/checkin`, {}, T)).data.error.code, "already_checked_in");
  // Renew early: the new 30 days start after the current end.
  await call("POST", `/api/v1/memberships/${id}/renew`, {}, T);
  const r2 = await call("POST", `/api/v1/memberships/${id}/activate`, { saleId: await sell() }, T);
  assert.equal(r2.data.days_left, 60);
  const one = await call("GET", `/api/v1/memberships/${id}`, undefined, T);
  assert.equal(one.data.periods.length, 2);
  assert.equal(one.data.checkins.length, 1);
  const list = await call("GET", "/api/v1/memberships?filter=active", undefined, T);
  assert.equal(list.data.counts.active, 1);
  assert.equal(list.data.counts.checkinsToday, 1);
  assert.equal((await call("GET", "/api/v1/memberships/offline-list", undefined, T)).data.length, 1);
  const pub = await call("GET", `/api/v1/public/track/${m.data.code}`);
  assert.equal(pub.data.firstName, "Carlo");
  assert.equal(pub.data.state, "active");
  assert.equal(pub.data.contact_number, undefined);
});

test("quotations: create, send link, customer accepts online, sell at POS with the quoted discount, to job order and to booking", async () => {
  const feats = await call("GET", "/api/v1/business/features", undefined, T);
  const on = feats.data.items.filter((i: any) => i.on).map((i: any) => i.id);
  assert.equal((await call("PUT", "/api/v1/business/features", { on: [...on, "quotations", "event_bookings", "job_orders"] }, T)).status, 200);
  const mk = (discount = 0) => call("POST", "/api/v1/quotations", { branchId: biz.branchId, customerName: "RJ Builders", contactNumber: "0917 555 1212", items: [{ productId: milktea, quantity: 40, unitPrice: 26500 }, { productId: coffee, quantity: 25, unitPrice: 18000 }], discount, validUntil: "2099-12-31", terms: "50% down, balance on delivery" }, T);
  const q = await mk(50000);
  assert.equal(q.status, 201, JSON.stringify(q.data));
  assert.equal(q.data.total, 1460000);
  assert.match(q.data.code, /^AP-QT-/);
  const one = await call("GET", `/api/v1/quotations/${q.data.id}`, undefined, T);
  assert.match(one.data.message, /₱14,600\.00/);
  await call("POST", `/api/v1/quotations/${q.data.id}/status`, { status: "sent" }, T);
  const pub = await call("GET", `/api/v1/public/track/${q.data.code}`);
  assert.equal(pub.data.kind, "quotation");
  assert.equal(pub.data.items.length, 2);
  assert.equal((await call("POST", `/api/v1/public/quotes/${q.data.code}/accept`, { name: "Ramon J." })).status, 200);
  assert.equal((await call("GET", `/api/v1/quotations/${q.data.id}`, undefined, T)).data.status, "accepted");
  assert.equal((await call("PATCH", `/api/v1/quotations/${q.data.id}`, { discount: 0 }, T)).status, 409, "accepted is locked");
  assert.equal((await call("GET", `/api/v1/codes/${q.data.code}`, undefined, T)).data.kind, "quotation");

  // Sell it: the quoted discount is allowed even for a cashier without discount rights.
  const doc = nextDoc();
  const sale = await call("POST", "/api/v1/sales", { idempotencyKey: `qt-${doc}`, branchId: biz.branchId, deviceId, docNumber: doc, channel: "takeout", localCreatedAt: iso(), lines: [{ lineId: "1", productId: milktea, unitPrice: 26500, quantity: 40 }, { lineId: "2", productId: coffee, unitPrice: 18000, quantity: 25 }], orderDiscount: { kind: "fixed", amount: 50000, reason: "Quotation" }, fromQuote: q.data.id, clientTotal: 1460000, payments: [{ method: "cash", amount: 1460000 }] }, T);
  assert.equal(sale.status, 201, JSON.stringify(sale.data));
  assert.equal((await call("POST", `/api/v1/records/quotation/${q.data.id}/close`, { saleId: sale.data.saleId ?? sale.data.id }, T)).status, 200);
  assert.equal((await call("GET", `/api/v1/quotations/${q.data.id}`, undefined, T)).data.status, "converted");

  // Printing: a quote becomes a job order.
  const q2 = await mk(0);
  const jo = await call("POST", `/api/v1/quotations/${q2.data.id}/to-job-order`, { deposit: 50000, depositMethod: "gcash" }, T);
  assert.equal(jo.status, 201, JSON.stringify(jo.data));
  assert.equal((await call("GET", `/api/v1/job-orders/${jo.data.jobOrderId}`, undefined, T)).data.balance, 1510000 - 50000);
  assert.equal((await call("POST", `/api/v1/quotations/${q2.data.id}/to-booking`, { title: "x", eventDate: "2099-01-01" }, T)).status, 409, "already converted");
});

test("event bookings: from a quote, deposit, same-day clash, pay balance with deposit, calendar", async () => {
  const q = await call("POST", "/api/v1/quotations", { branchId: biz.branchId, customerName: "Santos family", items: [{ productId: milktea, quantity: 150, unitPrice: 35000 }] }, T);
  const bk = await call("POST", `/api/v1/quotations/${q.data.id}/to-booking`, { title: "Debut, 150 pax", eventDate: "2099-02-14", eventTime: "6:00 PM", venue: "Clubhouse", pax: 150, deposit: 2000000, depositMethod: "cash" }, T);
  assert.equal(bk.status, 201, JSON.stringify(bk.data));
  assert.equal(bk.data.balance, 5250000 - 2000000);
  assert.match(bk.data.code, /^AP-BK-/);
  const other = await call("POST", "/api/v1/event-bookings", { branchId: biz.branchId, customerName: "Reyes", title: "Wedding", eventDate: "2099-02-14", items: [{ productId: coffee, quantity: 1 }] }, T);
  assert.equal(other.status, 201, JSON.stringify(other.data));
  const one = await call("GET", `/api/v1/event-bookings/${bk.data.id}`, undefined, T);
  assert.equal(one.data.sameDay.length, 1, "clash shown");
  assert.match(one.data.message, /Balance: ₱32,500\.00/);
  assert.equal((await call("GET", "/api/v1/event-bookings?month=2099-02", undefined, T)).data.bookings.length, 2);
  await call("POST", `/api/v1/event-bookings/${bk.data.id}/status`, { status: "confirmed" }, T);
  const doc = nextDoc();
  const sale = await call("POST", "/api/v1/sales", { idempotencyKey: `bk-${doc}`, branchId: biz.branchId, deviceId, docNumber: doc, channel: "takeout", localCreatedAt: iso(), lines: [{ lineId: "1", productId: milktea, unitPrice: 35000, quantity: 150 }], clientTotal: 5250000, payments: [{ method: "deposit", amount: 2000000 }, { method: "cash", amount: 3250000 }], depositFrom: { type: "booking", id: bk.data.id } }, T);
  assert.equal(sale.status, 201, JSON.stringify(sale.data));
  await call("POST", `/api/v1/records/booking/${bk.data.id}/close`, { saleId: sale.data.saleId ?? sale.data.id }, T);
  const done = await call("GET", `/api/v1/event-bookings/${bk.data.id}`, undefined, T);
  assert.equal(done.data.status, "completed");
  assert.equal(done.data.deposit_applied, 2000000);
  assert.equal((await call("GET", `/api/v1/public/track/${bk.data.code}`)).data.statusLabel, "Done");
});

test("packs: receive 2 trays adds 60 eggs, selling a tray takes 30, pack list", async () => {
  const egg = await call("POST", "/api/v1/products", { name: "Egg (large)", unit: "pc", selling_price: 900, track_stock: true }, T);
  assert.equal(egg.status, 201, JSON.stringify(egg.data));
  const eggId = egg.data.id;
  const tray = await call("POST", `/api/v1/products/${eggId}/packs`, { unit: "tray", factor: 30, price: 25000 }, T);
  assert.equal(tray.status, 201, JSON.stringify(tray.data));
  assert.match(tray.data.name, /tray of 30 pc/);
  assert.equal((await call("GET", `/api/v1/products/${eggId}/packs`, undefined, T)).data[0].factor, 30);
  const rcv = await call("POST", "/api/v1/inventory/movements", { branchId: biz.branchId, type: "stock_in", reason: "Delivery", items: [{ productId: tray.data.id, quantity: 2 }] }, T);
  assert.equal(rcv.status, 201, JSON.stringify(rcv.data));
  const onHand = async () => (await call("GET", `/api/v1/inventory?branchId=${biz.branchId}`, undefined, T)).data.find((x: any) => x.id === eggId)?.on_hand;
  assert.equal(await onHand(), 60);
  const doc = nextDoc();
  const s = await call("POST", "/api/v1/sales", { idempotencyKey: `tray-${doc}`, branchId: biz.branchId, deviceId, docNumber: doc, channel: "takeout", localCreatedAt: iso(), lines: [{ lineId: "1", productId: tray.data.id, unitPrice: 25000, quantity: 1 }, { lineId: "2", productId: eggId, unitPrice: 900, quantity: 3 }], clientTotal: 27700, payments: [{ method: "cash", amount: 27700 }] }, T);
  assert.equal(s.status, 201, JSON.stringify(s.data));
  assert.equal(await onHand(), 27);
});

test("digital menu: table QR, customer orders with server prices, limits, cashier scans and the order is only confirmed after payment", async () => {
  const feats = await call("GET", "/api/v1/business/features", undefined, T);
  const on = feats.data.items.filter((i: any) => i.on).map((i: any) => i.id);
  assert.equal((await call("PUT", "/api/v1/business/features", { on: [...on, "digital_menu"] }, T)).status, 200);
  assert.equal((await call("POST", "/api/v1/menu-qr", { branchId: biz.branchId, label: "Counter" }, T)).status, 201);
  const qrs = await call("GET", `/api/v1/menu-qr?branchId=${biz.branchId}`, undefined, T);
  const qr = qrs.data[0];
  assert.match(qr.url, /\/m\/[2-9A-Z]{12}$/);
  await call("POST", "/api/v1/inventory/movements", { branchId: biz.branchId, type: "stock_in", reason: "Restock", items: [{ productId: coffee, quantity: 100 }] }, T);
  const menu = await call("GET", `/api/v1/public/menu/${qr.token}`);
  assert.equal(menu.status, 200);
  assert.ok(menu.data.products.some((p: any) => p.id === coffee));
  const phone = { "cf-connecting-ip": "10.9.9.9" };
  // The phone sends a fake price; the server uses the menu price.
  const ord = await call("POST", `/api/v1/public/menu/${qr.token}/orders`, { items: [{ productId: coffee, quantity: 2, unitPrice: 1 }], name: "Ana" }, undefined, phone);
  assert.equal(ord.status, 201, JSON.stringify(ord.data));
  const price = menu.data.products.find((p: any) => p.id === coffee).price;
  assert.equal(ord.data.total, price * 2);
  assert.match(ord.data.code, /^AP-OR-/);
  assert.equal((await call("GET", `/api/v1/public/menu-orders/${ord.data.code}`)).data.state, "pending");
  // Two more allowed, the fourth from the same phone is refused.
  await call("POST", `/api/v1/public/menu/${qr.token}/orders`, { items: [{ productId: coffee, quantity: 1 }] }, undefined, phone);
  await call("POST", `/api/v1/public/menu/${qr.token}/orders`, { items: [{ productId: coffee, quantity: 1 }] }, undefined, phone);
  assert.equal((await call("POST", `/api/v1/public/menu/${qr.token}/orders`, { items: [{ productId: coffee, quantity: 1 }] }, undefined, phone)).status, 429);
  // Cashier: scan, or type the number.
  const scan = await call("GET", `/api/v1/codes/${ord.data.code}`, undefined, T);
  assert.equal(scan.data.kind, "menu_order");
  assert.equal(scan.data.record.items[0].unitPrice, price);
  const byNum = await call("GET", `/api/v1/menu-orders/by-number/${ord.data.number.replace("OR-", "")}`, undefined, T);
  assert.equal(byNum.data.id, scan.data.id);
  const doc = nextDoc();
  const sale = await call("POST", "/api/v1/sales", { idempotencyKey: `mo-${doc}`, branchId: biz.branchId, deviceId, docNumber: doc, channel: "takeout", localCreatedAt: iso(), lines: [{ lineId: "1", productId: coffee, unitPrice: price, quantity: 2 }], clientTotal: price * 2, payments: [{ method: "cash", amount: price * 2 }] }, T);
  assert.equal(sale.status, 201, JSON.stringify(sale.data));
  assert.equal((await call("POST", `/api/v1/records/menu_order/${scan.data.id}/close`, { saleId: sale.data.saleId ?? sale.data.id }, T)).status, 200);
  assert.equal((await call("GET", `/api/v1/public/menu-orders/${ord.data.code}`)).data.state, "paid");
  assert.equal((await call("POST", `/api/v1/menu-orders/${scan.data.id}/cancel`, {}, T)).status, 409);
  // Replacing the QR stops the old one and cancels its unpaid orders.
  await call("POST", `/api/v1/menu-qr/${qr.id}/replace`, {}, T);
  assert.equal((await call("GET", `/api/v1/public/menu/${qr.token}`)).status, 404);
  const list = await call("GET", `/api/v1/menu-orders?branchId=${biz.branchId}`, undefined, T);
  assert.equal(list.data.filter((o: any) => o.state === "pending").length, 0);
});

test("suki points: earned per peso rule, reversed on void with the palista charge, and used by hand", async () => {
  assert.equal((await call("PATCH", "/api/v1/businesses/me", { loyalty_pesos_per_point: 50 }, T)).status, 200);
  const cid = (await call("POST", "/api/v1/customers", { name: "Mang Tonyo" }, T)).data.id;
  const sale = (doc: string, payments: unknown[]) => ({ idempotencyKey: `pts-${doc}`, branchId: biz.branchId, deviceId, docNumber: doc, channel: "takeout", localCreatedAt: iso(), lines: [{ lineId: "1", productId: milktea, unitPrice: 9500, quantity: 2 }], clientTotal: 19000, payments, customerId: cid });
  const a = await call("POST", "/api/v1/sales", sale(nextDoc(), [{ method: "cash", amount: 19000 }]), T);
  assert.equal(a.status, 201, JSON.stringify(a.data));
  assert.equal((await call("GET", `/api/v1/customers/${cid}/points`, undefined, T)).data.points, 3, "₱190 at ₱50 per point");

  const b = await call("POST", "/api/v1/sales", sale(nextDoc(), [{ method: "credit", amount: 19000 }]), T);
  assert.equal(b.status, 201, JSON.stringify(b.data));
  assert.equal((await call("GET", `/api/v1/customers/${cid}/points`, undefined, T)).data.points, 6);
  const balance = async () => (await call("GET", "/api/v1/palista", undefined, T)).data.customers.find((c: any) => c.id === cid)?.credit_balance ?? 0;
  assert.equal(await balance(), 19000);
  const v = await call("POST", `/api/v1/sales/${b.data.id ?? b.data.saleId}/void`, { reason: "wrong customer" }, T);
  assert.equal(v.status, 200, JSON.stringify(v.data));
  assert.equal(await balance(), 0, "a voided palista sale is not owed");
  assert.equal((await call("GET", `/api/v1/customers/${cid}/points`, undefined, T)).data.points, 3);

  assert.equal((await call("POST", `/api/v1/customers/${cid}/points`, { delta: -5, note: "Free coffee" }, T)).status, 400, "cannot go below zero");
  const use = await call("POST", `/api/v1/customers/${cid}/points`, { delta: -3, note: "Free coffee" }, T);
  assert.equal(use.data.points, 0);
  const hist = (await call("GET", `/api/v1/customers/${cid}/points`, undefined, T)).data.history;
  assert.ok(hist.some((h: any) => h.note === "Free coffee" && h.points_delta === -3));
  await call("PATCH", "/api/v1/businesses/me", { loyalty_pesos_per_point: 0 }, T);
});

test("daily summary: off by default, then one email per owner for yesterday's sales", async () => {
  const { sendDailySummaries, manilaYesterday } = await import("../src/daily-summary.ts");
  const ctx = { env, db: env.DB, ip: "test" } as any;
  const tomorrow = new Date(Date.now() + 86_400_000);
  const log = () => d1.db.prepare("SELECT * FROM email_log WHERE template = 'daily_summary' AND tenant_id = ?").all(biz.tenantId) as any[];
  await sendDailySummaries(ctx, tomorrow);
  assert.equal(log().length, 0, "nothing until the owner turns it on");
  assert.equal((await call("PATCH", "/api/v1/businesses/me", { daily_summary_email: true }, T)).status, 200);
  await sendDailySummaries(ctx, tomorrow);
  await sendDailySummaries(ctx, tomorrow);
  assert.equal(log().length, 1, "one email per day, even if the job runs twice");
  const y = manilaYesterday(new Date("2026-11-13T01:00:00Z"));
  assert.equal(y.from, "2026-11-11T16:00:00.000Z");
  assert.equal(y.to, "2026-11-12T16:00:00.000Z");
  await call("PATCH", "/api/v1/businesses/me", { daily_summary_email: false }, T);
});
