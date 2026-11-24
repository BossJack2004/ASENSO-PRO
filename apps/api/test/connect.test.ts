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

// Two-step sign-up: kind of business and account. Address and contact number come later in Settings.
const reg = await call("POST", "/api/v1/auth/register", { email: "owner@connect.ph", password: "connect-pass-1", ownerName: "Mia Reyes", businessName: "Mia Bakeshop", industry: "bakery", starterCatalog: true });
assert.equal(reg.status, 201, JSON.stringify(reg.data));
const OWNER = reg.data.accessToken as string;
const BRANCH = reg.data.branchId as string;

const device = { platform: "windows", hardwareFingerprint: "pc-front", name: "Front counter PC", appVersion: "0.4.0" };

test("sign-up without an address still makes a business and a branch", async () => {
  const me = await call("GET", "/api/v1/businesses/me", undefined, OWNER);
  assert.equal(me.data.name, "Mia Bakeshop");
  assert.equal(me.data.address, "");
  const branches = await call("GET", "/api/v1/branches", undefined, OWNER);
  assert.equal(branches.data.length, 1);
});

test("the owner signs in once on the device and it is registered, with a PIN chosen on the spot", async () => {
  const wrong = await call("POST", "/api/v1/devices/connect", { ...device, email: "owner@connect.ph", password: "nope-nope-1" });
  assert.equal(wrong.status, 401);

  const r = await call("POST", "/api/v1/devices/connect", { ...device, email: "owner@connect.ph", password: "connect-pass-1", pin: "246800" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.status, "approved");
  assert.equal(r.data.branchId, BRANCH);
  assert.equal(r.data.terminalCode, "T01");
  assert.equal(r.data.hasPin, true);
  assert.equal(r.data.business.name, "Mia Bakeshop");
  assert.equal(typeof r.data.licenseToken, "string");

  // The session is bound to the device and the first pull has the owner's PIN.
  const pull = await call("GET", `/api/v1/sync/pull?since=0&branchId=${BRANCH}`, undefined, r.data.accessToken);
  assert.equal(pull.status, 200);
  assert.ok(pull.data.products.length > 0);
  assert.equal(pull.data.staff[0].full_name, "Mia Reyes");
  assert.equal((await call("POST", `/api/v1/devices/${r.data.deviceId}/heartbeat`, {}, r.data.accessToken)).status, 200);

  // Signing in again on the same device reuses the registration.
  const again = await call("POST", "/api/v1/devices/connect", { ...device, email: "owner@connect.ph", password: "connect-pass-1" });
  assert.equal(again.data.deviceId, r.data.deviceId);
  assert.equal(again.data.terminalCode, "T01");
  assert.equal((await call("GET", "/api/v1/devices", undefined, OWNER)).data.filter((d: any) => d.status === "active").length, 1);
});

test("with two branches the device asks which one, and a cashier cannot connect a device", async () => {
  assert.equal((await call("POST", "/api/v1/branches", { code: "QC", name: "QC branch", address: "Quezon City" }, OWNER)).status, 201);
  const ask = await call("POST", "/api/v1/devices/connect", { ...device, hardwareFingerprint: "tablet-qc", email: "owner@connect.ph", password: "connect-pass-1" });
  assert.equal(ask.status, 200, JSON.stringify(ask.data));
  assert.equal(ask.data.status, "choose_branch");
  assert.equal(ask.data.branches.length, 2);
  const qc = ask.data.branches.find((b: any) => b.name === "QC branch").id;
  const done = await call("POST", "/api/v1/devices/connect", { ...device, hardwareFingerprint: "tablet-qc", branchId: qc, email: "owner@connect.ph", password: "connect-pass-1" });
  assert.equal(done.data.status, "approved");
  assert.equal(done.data.branchId, qc);
  assert.equal(done.data.terminalCode, "T02");

  const roles = await call("GET", "/api/v1/roles", undefined, OWNER);
  const cashierRole = roles.data.find((r: any) => r.system_role === "cashier").id;
  const joy = await call("POST", "/api/v1/users", { fullName: "Joy", email: "joy@connect.ph", password: "cashier-pass-1", pin: "111100", roleId: cashierRole, branchIds: [BRANCH], sendEmail: false }, OWNER);
  assert.equal(joy.status, 201, JSON.stringify(joy.data));
  const no = await call("POST", "/api/v1/devices/connect", { ...device, hardwareFingerprint: "tablet-joy", email: "joy@connect.ph", password: "cashier-pass-1" });
  assert.equal(no.status, 403);
  assert.match(no.data.error.message, /owner or a manager/);
});

test("staff can be made with a name and PIN only, with a preset, and branches default to all", async () => {
  const roles = await call("GET", "/api/v1/roles", undefined, OWNER);
  const cashierRole = roles.data.find((r: any) => r.system_role === "cashier").id;
  const noPin = await call("POST", "/api/v1/users", { fullName: "Ben", roleId: cashierRole }, OWNER);
  assert.equal(noPin.status, 400);

  const ben = await call("POST", "/api/v1/users", { fullName: "Ben", pin: "333300", roleId: cashierRole, preset: "kitchen_only" }, OWNER);
  assert.equal(ben.status, 201, JSON.stringify(ben.data));
  assert.equal(ben.data.pinOnly, true);
  assert.equal(ben.data.email, null);
  assert.equal(ben.data.tempPassword, undefined);

  const list = await call("GET", "/api/v1/users", undefined, OWNER);
  const row = list.data.find((u: any) => u.full_name === "Ben");
  assert.equal(row.email, null);
  assert.equal(row.has_pin, 1);
  assert.equal(row.branchIds.length, 2);

  // Kitchen staff: the kitchen screen only; selling and shifts are taken away from the cashier role.
  const access = await call("GET", `/api/v1/users/${ben.data.id}/access`, undefined, OWNER);
  assert.ok(access.data.effective.includes("kitchen.view"));
  assert.ok(!access.data.effective.includes("pos.sell"));
  assert.ok(!access.data.effective.includes("shifts.operate"));

  // Ben signs in on the device by PIN only; the device gets his exact access.
  const pull = await call("GET", `/api/v1/sync/pull?since=0&branchId=${BRANCH}`, undefined, OWNER);
  const benRow = pull.data.staff.find((s: any) => s.full_name === "Ben");
  assert.ok(benRow.permissions.split(",").includes("kitchen.view"));
  assert.ok(!benRow.permissions.split(",").includes("pos.sell"));

  // The placeholder address cannot sign in anywhere.
  const email = (d1.db.prepare("SELECT email FROM users WHERE id = ?").get(ben.data.id) as { email: string }).email;
  assert.match(email, /@pin-only\.asensopro\.invalid$/);
  assert.equal((await call("POST", "/api/v1/auth/login", { email, password: "anything-at-all" })).status, 401);
});

test("the owner sets or changes a staff member's PIN, and two people cannot share one", async () => {
  const roles = await call("GET", "/api/v1/roles", undefined, OWNER);
  const cashierRole = roles.data.find((r: any) => r.system_role === "cashier").id;
  // 2468 is the owner's PIN from the device sign-in above.
  assert.equal((await call("POST", "/api/v1/users", { fullName: "Copy", pin: "246800", roleId: cashierRole }, OWNER)).status, 409);

  const ana = await call("POST", "/api/v1/users", { fullName: "Ana", email: "ana@connect.ph", roleId: cashierRole, sendEmail: false }, OWNER);
  assert.equal(ana.status, 201, JSON.stringify(ana.data));
  let row = (await call("GET", "/api/v1/users", undefined, OWNER)).data.find((u: any) => u.full_name === "Ana");
  assert.equal(row.has_pin, 0);

  assert.equal((await call("PATCH", `/api/v1/users/${ana.data.id}`, { pin: "12" }, OWNER)).status, 400);
  assert.equal((await call("PATCH", `/api/v1/users/${ana.data.id}`, { pin: "333300" }, OWNER)).status, 409); // Ben's
  assert.equal((await call("PATCH", `/api/v1/users/${ana.data.id}`, { pin: "555500" }, OWNER)).status, 200);
  row = (await call("GET", "/api/v1/users", undefined, OWNER)).data.find((u: any) => u.full_name === "Ana");
  assert.equal(row.has_pin, 1);
  // Keeping your own PIN is not a clash.
  assert.equal((await call("PATCH", `/api/v1/users/${ana.data.id}`, { pin: "555500" }, OWNER)).status, 200);
  assert.equal((await call("PUT", "/api/v1/auth/pin", { pin: "555500" }, OWNER)).status, 409);

  const pull = await call("GET", `/api/v1/sync/pull?since=0&branchId=${BRANCH}`, undefined, OWNER);
  assert.ok(pull.data.staff.some((s: any) => s.full_name === "Ana"));
});

test("wholesale prices are saved on a product, checked, and sent to devices", async () => {
  const bad = await call("POST", "/api/v1/products", { name: "Sinandomeng", selling_price: 5200, unit: "kg", price_tiers: [{ min: 0, price: 5000 }] }, OWNER);
  assert.equal(bad.status, 400);
  const p = await call("POST", "/api/v1/products", { name: "Sinandomeng", selling_price: 5200, unit: "kg", price_tiers: [{ min: 50, price: 4800 }, { min: 25, price: 5000 }] }, OWNER);
  assert.equal(p.status, 201, JSON.stringify(p.data));
  const pull = await call("GET", `/api/v1/sync/pull?since=0&branchId=${BRANCH}`, undefined, OWNER);
  const row = pull.data.products.find((x: any) => x.id === p.data.id);
  assert.deepEqual(JSON.parse(row.price_tiers), [{ min: 25, price: 5000 }, { min: 50, price: 4800 }]);
  const cleared = await call("PATCH", `/api/v1/products/${p.data.id}`, { price_tiers: [], version: row.version }, OWNER);
  assert.equal(cleared.status, 200, JSON.stringify(cleared.data));
});

test("a combo's items can be changed after it was made, and a product cannot contain itself", async () => {
  const a = await call("POST", "/api/v1/products", { name: "Fried chicken", selling_price: 7000 }, OWNER);
  const b = await call("POST", "/api/v1/products", { name: "Rice cup", selling_price: 2000 }, OWNER);
  const combo = await call("POST", "/api/v1/products", { name: "Chicken meal", selling_price: 8500, track_stock: false, recipe: [{ ingredient_id: a.data.id, quantity: 1 }] }, OWNER);
  assert.equal(combo.status, 201, JSON.stringify(combo.data));
  const self = await call("PATCH", `/api/v1/products/${combo.data.id}`, { version: 1, recipe: [{ ingredient_id: combo.data.id, quantity: 1 }] }, OWNER);
  assert.equal(self.status, 400);
  const upd = await call("PATCH", `/api/v1/products/${combo.data.id}`, { version: 1, recipe: [{ ingredient_id: a.data.id, quantity: 1 }, { ingredient_id: b.data.id, quantity: 2 }] }, OWNER);
  assert.equal(upd.status, 200, JSON.stringify(upd.data));
  const d = await call("GET", `/api/v1/products/${combo.data.id}`, undefined, OWNER);
  assert.deepEqual(d.data.recipe.map((r: any) => [r.ingredient_id, r.quantity]).sort(), [[a.data.id, 1], [b.data.id, 2]].sort());
});

test("a self-order kiosk takes many unpaid orders from one screen, each dine-in or takeout", async () => {
  d1.db.exec(`UPDATE businesses SET enabled_modules = '["digital_menu"]' WHERE name = 'Mia Bakeshop'`);
  const made = await call("POST", "/api/v1/menu-qr", { branchId: BRANCH, kiosk: true }, OWNER);
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const list = await call("GET", `/api/v1/menu-qr?branchId=${BRANCH}`, undefined, OWNER);
  const k = list.data.find((q: any) => q.kiosk === 1);
  assert.match(k.url, /\/k\/[A-Za-z0-9_-]+$/);
  const token = k.url.split("/k/")[1];
  const menu = await call("GET", `/api/v1/public/menu/${token}`);
  assert.equal(menu.data.kiosk, true);
  const item = menu.data.products[0];
  const codes: string[] = [];
  for (let i = 0; i < 6; i++) {
    const o = await call("POST", `/api/v1/public/menu/${token}/orders`, { orderType: i % 2 ? "takeout" : "dine_in", items: [{ productId: item.id, quantity: 1 }] }, undefined, { "cf-connecting-ip": "203.0.113.9" });
    assert.equal(o.status, 201, JSON.stringify(o.data));
    codes.push(o.data.code);
  }
  assert.equal(new Set(codes).size, 6);
  const byNumber = await call("GET", "/api/v1/menu-orders?status=pending&branchId=" + BRANCH, undefined, OWNER);
  assert.ok(byNumber.status === 200);
  const one = (await call("GET", `/api/v1/codes/${encodeURIComponent(codes[1])}`, undefined, OWNER)).data;
  const full = await call("GET", `/api/v1/menu-orders/${one.id}`, undefined, OWNER);
  assert.equal(full.data.order_type, "takeout");
  assert.equal((await call("POST", `/api/v1/public/menu/${token}/orders`, { orderType: "delivery", items: [{ productId: item.id, quantity: 1 }] })).status, 400);
});

test("a business logo is served as an image for emails, and only a real image", async () => {
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  assert.equal((await call("PUT", "/api/v1/business/brand", { brand: { logo: png, primary: "#5B3A29" } }, OWNER)).status, 200);
  const slug = (d1.db.prepare("SELECT slug FROM businesses WHERE name = 'Mia Bakeshop'").get() as { slug: string }).slug;
  const img = await call("GET", `/api/v1/public/business/${slug}/logo`);
  assert.equal(img.status, 200);
  assert.ok((img.data as Uint8Array).length > 50);
  assert.equal((await call("GET", "/api/v1/public/business/no-such-shop/logo")).status, 404);
});
