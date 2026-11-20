/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { INDUSTRIES } from "@precodes/core";
import { makeEnv, client, slugOf } from "./setup.ts";

test("cashier, barista, stock keeper, and branch manager flows work without 403 dead-ends", async () => {
  const { env, d1 } = await makeEnv();
  const call = client(env);

  const reg = await call("POST", "/api/v1/auth/register", {
    email: "owner@kapehan.ph",
    password: "owner-pass-123",
    businessName: "Kapehan Specialty",
    ownerName: "Juan Owner",
    contactNumber: "09171234567",
    address: "Makati",
    industry: "cafe",
  });
  assert.equal(reg.status, 201, JSON.stringify(reg.data));
  const ownerToken = reg.data.accessToken as string;
  const branchId = reg.data.branchId as string;
  const tenantId = reg.data.tenantId as string;

  d1.db.exec(`UPDATE license_keys SET max_users = 20, max_terminals = 5 WHERE tenant_id = '${tenantId}'`);

  // Enable purchasing + batches so stock keeper endpoints can also be verified on this tenant.
  const bizOwner = await call("GET", "/api/v1/businesses/me", undefined, ownerToken);
  const currentModules = JSON.parse((bizOwner.data.enabled_modules as string) || "[]") as string[];
  const nextModules = Array.from(new Set([...currentModules, "purchasing", "batches", "credit"]));
  assert.equal((await call("PATCH", "/api/v1/businesses/me", { enabled_modules: nextModules }, ownerToken)).status, 200);

  // Owner registers Web POS terminal T01 and adds a coffee product + pack + supplier.
  const devRes = await call("POST", "/api/v1/devices", {
    branchId,
    name: "Web POS",
    platform: "web",
    hardwareFingerprint: "web-counter-01",
  }, ownerToken);
  assert.equal(devRes.status, 201, JSON.stringify(devRes.data));
  const deviceId = devRes.data.deviceId as string;

  const prodRes = await call("POST", "/api/v1/products", {
    name: "Spanish Latte",
    selling_price: 16500,
    cost_price: 5500,
    unit: "cup",
    track_stock: true,
  }, ownerToken);
  assert.equal(prodRes.status, 201);
  const productId = prodRes.data.id as string;

  assert.equal((await call("POST", `/api/v1/products/${productId}/packs`, {
    unit: "box",
    factor: 6,
    price: 92000,
  }, ownerToken)).status, 201);

  assert.equal((await call("POST", "/api/v1/suppliers", {
    name: "Benguet Coffee Roasters",
  }, ownerToken)).status, 201);

  // Create built-in and custom staff roles.
  const roles = (await call("GET", "/api/v1/roles", undefined, ownerToken)).data as any[];
  const roleBySystem = (sys: string) => roles.find((r) => r.system_role === sys)!.id as string;

  const baristaRole = await call("POST", "/api/v1/roles", {
    name: "Barista",
    permissions: ["pos.sell", "kitchen.view", "products.view", "inventory.view"],
  }, ownerToken);
  assert.equal(baristaRole.status, 201);

  const stockRole = await call("POST", "/api/v1/roles", {
    name: "Stock Keeper",
    permissions: ["products.view", "inventory.view", "purchases.manage"],
  }, ownerToken);
  assert.equal(stockRole.status, 201);

  const cashierUser = await call("POST", "/api/v1/users", {
    email: "cashier@kapehan.ph",
    fullName: "Bea Cashier",
    password: "StaffPass#2026",
    pin: "222200",
    roleId: roleBySystem("cashier"),
    branchIds: [branchId],
  }, ownerToken);
  assert.equal(cashierUser.status, 201);

  const baristaUser = await call("POST", "/api/v1/users", {
    email: "barista@kapehan.ph",
    fullName: "Carlo Barista",
    password: "StaffPass#2026",
    pin: "333300",
    roleId: baristaRole.data.id,
    branchIds: [branchId],
  }, ownerToken);
  assert.equal(baristaUser.status, 201);

  const stockUser = await call("POST", "/api/v1/users", {
    email: "stock@kapehan.ph",
    fullName: "Sam Stock",
    password: "StaffPass#2026",
    roleId: stockRole.data.id,
    branchIds: [branchId],
  }, ownerToken);
  assert.equal(stockUser.status, 201);

  const managerUser = await call("POST", "/api/v1/users", {
    email: "manager@kapehan.ph",
    fullName: "Marco Manager",
    password: "StaffPass#2026",
    pin: "111100",
    roleId: roleBySystem("branch_manager"),
    branchIds: [branchId],
  }, ownerToken);
  assert.equal(managerUser.status, 201);

  const businessSlug = slugOf(d1, "owner@kapehan.ph");
  const staffLogin = async (email: string) => {
    const res = await call("POST", "/api/v1/auth/login", { email, password: "StaffPass#2026", business: businessSlug });
    assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.data)}`);
    return res.data.accessToken as string;
  };

  const cashierToken = await staffLogin("cashier@kapehan.ph");
  const baristaToken = await staffLogin("barista@kapehan.ph");
  const stockToken = await staffLogin("stock@kapehan.ph");
  const managerToken = await staffLogin("manager@kapehan.ph");

  // Cashier, Barista, and Branch Manager can all list their branch's active Web POS terminal T01.
  for (const [label, tok] of [["cashier", cashierToken], ["barista", baristaToken], ["manager", managerToken]] as const) {
    const devs = await call("GET", "/api/v1/devices", undefined, tok);
    assert.equal(devs.status, 200, `${label} GET /devices failed: ${JSON.stringify(devs.data)}`);
    assert.equal(devs.data.length, 1);
    assert.equal(devs.data[0].id, deviceId);
    assert.equal(devs.data[0].terminal_code, "T01");
  }

  // Stock keeper without pos.sell / shifts.operate / readings.x cannot list POS devices,
  // but CAN view product packs and supplier list needed for purchase orders.
  assert.equal((await call("GET", "/api/v1/devices", undefined, stockToken)).status, 403);
  assert.equal((await call("GET", `/api/v1/products/${productId}/packs`, undefined, stockToken)).status, 200);
  assert.equal((await call("GET", "/api/v1/suppliers", undefined, stockToken)).status, 200);
  assert.equal((await call("POST", "/api/v1/suppliers", { name: "Unauthorized Supplier" }, stockToken)).status, 403);

  // Cashier rings a sale on T01 and runs an X-reading on T01.
  const docRes = await call("POST", "/api/v1/pos/doc-number", { deviceId, docType: "SI" }, cashierToken);
  assert.equal(docRes.status, 200);
  const saleRes = await call("POST", "/api/v1/sales", {
    idempotencyKey: "cashier-sale-001",
    branchId,
    deviceId,
    docNumber: docRes.data.docNumber,
    channel: "dine_in",
    localCreatedAt: new Date().toISOString(),
    lines: [{ lineId: "1", productId, name: "Spanish Latte", unitPrice: 16500, quantity: 2, vatExempt: false }],
    clientTotal: 33000,
    payments: [{ method: "cash", amount: 50000 }],
  }, cashierToken);
  assert.equal(saleRes.status, 201, JSON.stringify(saleRes.data));
  assert.equal((await call("GET", "/api/v1/sales", undefined, cashierToken)).status, 200);
  assert.equal((await call("GET", `/api/v1/sales/${saleRes.data.saleId}`, undefined, cashierToken)).status, 200);

  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  const xReading = await call("POST", "/api/v1/readings/x", { deviceId, businessDate: today }, cashierToken);
  assert.equal(xReading.status, 200, JSON.stringify(xReading.data));

  // Barista (custom role without readings.x or devices.manage) can also sell on T01 and send kitchen tickets.
  const baristaDoc = await call("POST", "/api/v1/pos/doc-number", { deviceId, docType: "SI" }, baristaToken);
  assert.equal(baristaDoc.status, 200);
  const baristaSale = await call("POST", "/api/v1/sales", {
    idempotencyKey: "barista-sale-001",
    branchId,
    deviceId,
    docNumber: baristaDoc.data.docNumber,
    channel: "takeout",
    localCreatedAt: new Date().toISOString(),
    lines: [{ lineId: "1", productId, name: "Spanish Latte", unitPrice: 16500, quantity: 1, vatExempt: false }],
    clientTotal: 16500,
    payments: [{ method: "cash", amount: 16500 }],
  }, baristaToken);
  assert.equal(baristaSale.status, 201, JSON.stringify(baristaSale.data));
  const kt = await call("POST", "/api/v1/kitchen/tickets", {
    branchId,
    sourceType: "sale",
    sourceId: baristaSale.data.saleId,
    channel: "takeout",
    items: [{ name: "Spanish Latte", quantity: 1, modifiers: [] }],
  }, baristaToken);
  assert.equal(kt.status, 201);
  assert.equal((await call("GET", `/api/v1/kitchen/tickets?branchId=${branchId}`, undefined, baristaToken)).status, 200);

  // Owner grants products.manage to Cashier; Branch Manager can still adjust Cashier's POS permissions
  // while preserving Cashier's existing products.manage grant, and still cannot newly grant products.manage to Barista.
  const cashierAcc = await call("GET", `/api/v1/users/${cashierUser.data.id}/access`, undefined, ownerToken);
  assert.equal((await call("PUT", `/api/v1/users/${cashierUser.data.id}/access`, {
    permissions: [...cashierAcc.data.effective, "products.manage"],
  }, ownerToken)).status, 200);

  const mgrAccView = await call("GET", `/api/v1/users/${cashierUser.data.id}/access`, undefined, managerToken);
  const mgrUpdate = await call("PUT", `/api/v1/users/${cashierUser.data.id}/access`, {
    permissions: mgrAccView.data.effective.filter((p: string) => p !== "pos.discount.apply"),
  }, managerToken);
  assert.equal(mgrUpdate.status, 200, JSON.stringify(mgrUpdate.data));
  assert.ok(mgrUpdate.data.effective.includes("products.manage"));
  assert.ok(!mgrUpdate.data.effective.includes("pos.discount.apply"));

  assert.equal((await call("PUT", `/api/v1/users/${baristaUser.data.id}/access`, {
    permissions: ["pos.sell", "products.manage"],
  }, managerToken)).status, 403);
});

test("every one of the 39 business categories registers cleanly and serves its enabled modules without errors", async () => {
  const { env } = await makeEnv();
  const call = client(env);

  const moduleChecks: Record<string, (branchId: string) => string> = {
    tables: (b) => `/api/v1/tables/board?branchId=${b}`,
    kitchen_tickets: (b) => `/api/v1/kitchen/tickets?branchId=${b}`,
    order_queue: (b) => `/api/v1/kitchen/tickets?branchId=${b}`,
    digital_menu: (b) => `/api/v1/menu-orders?branchId=${b}`,
    appointments: (b) => `/api/v1/appointments?branchId=${b}&date=2026-11-12`,
    rooms: (b) => `/api/v1/rooms/board?branchId=${b}`,
    quotations: () => "/api/v1/quotations",
    event_bookings: (b) => `/api/v1/event-bookings?branchId=${b}`,
    job_orders: (b) => `/api/v1/job-orders?branchId=${b}`,
    memberships: () => "/api/v1/membership-plans",
    container_deposits: () => "/api/v1/container-deposits",
    credit: () => "/api/v1/palista",
    daily_prices: () => "/api/v1/products?limit=500",
    batches: (b) => `/api/v1/inventory/batches?branchId=${b}`,
    expiry: (b) => `/api/v1/inventory/batches?branchId=${b}`,
    purchasing: () => "/api/v1/purchases",
    transfers: (b) => `/api/v1/inventory/transfers?branchId=${b}`,
  };

  for (let i = 0; i < INDUSTRIES.length; i++) {
    const ind = INDUSTRIES[i];
    const reg = await call("POST", "/api/v1/auth/register", {
      email: `owner-${i}-${ind.id}@biz.ph`,
      password: "owner-pass-123",
      businessName: `Test ${ind.label}`,
      ownerName: "Test Owner",
      contactNumber: "09170000000",
      address: "Manila",
      industry: ind.id,
      ...(ind.id === "custom" ? { industryLabel: "Pet grooming studio", modules: ["appointments", "credit"] } : {}),
    });
    assert.equal(reg.status, 201, `register failed for ${ind.id}: ${JSON.stringify(reg.data)}`);
    const tok = reg.data.accessToken as string;
    const branchId = reg.data.branchId as string;

    const me = await call("GET", "/api/v1/auth/me", undefined, tok);
    assert.equal(me.status, 200);
    const biz = await call("GET", "/api/v1/businesses/me", undefined, tok);
    assert.equal(biz.status, 200);
    const activeModules = JSON.parse((biz.data.enabled_modules as string) || "[]") as string[];
    const expectedModules = ind.id === "custom" ? [] : ind.modules;
    for (const m of expectedModules) {
      assert.ok(activeModules.includes(m), `${ind.id} missing default module ${m}`);
    }
    if (ind.id === "custom") {
      assert.equal((await call("PATCH", "/api/v1/businesses/me", { enabled_modules: ["appointments", "credit"] }, tok)).status, 200);
    }

    const onb = await call("GET", "/api/v1/onboarding", undefined, tok);
    assert.equal(onb.status, 200, `onboarding failed for ${ind.id}`);

    // Check every enabled module endpoint returns 200 for this category.
    const modulesToVerify = ind.id === "custom" ? ["appointments", "credit"] : expectedModules;
    const checkedPaths = new Set<string>();
    for (const m of modulesToVerify) {
      const makePath = moduleChecks[m];
      if (!makePath) continue;
      const path = makePath(branchId);
      if (checkedPaths.has(path)) continue;
      checkedPaths.add(path);
      const res = await call("GET", path, undefined, tok);
      assert.equal(res.status, 200, `${ind.id} module ${m} (${path}) returned ${res.status}: ${JSON.stringify(res.data)}`);
    }
  }
});
