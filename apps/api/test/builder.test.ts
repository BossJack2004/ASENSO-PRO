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
import { totpAt } from "../src/totp.ts";

const { env } = await makeEnv();
const call = client(env);

await call("POST", "/api/v1/auth/provider-bootstrap", { email: "admin@asensopro.com", fullName: "JP Admin", password: "provider-password-123" });
const l1 = await call("POST", "/api/v1/auth/login", { email: "admin@asensopro.com", password: "provider-password-123" });
const setup = await call("POST", "/api/v1/auth/2fa/setup", {}, l1.data.accessToken);
await call("POST", "/api/v1/auth/2fa/enable", { pending: setup.data.pending, code: await totpAt(setup.data.secret, Date.now()) }, l1.data.accessToken);
const P = (await call("POST", "/api/v1/auth/login", { email: "admin@asensopro.com", password: "provider-password-123", totpCode: await totpAt(setup.data.secret, Date.now()) })).data.accessToken;

const reg = await call("POST", "/api/v1/auth/register", { email: "owner@buildmart.ph", password: "buildmart-pass-1", businessName: "BuildMart", ownerName: "Rey", contactNumber: "1", address: "Laguna", industry: "construction_supply" });
const T = reg.data.accessToken;
const tenant = reg.data.tenantId;
const branchId = reg.data.branchId;

test("a module that is off is refused by the API, and switching it on in the builder opens it", async () => {
  const off = await call("GET", `/api/v1/appointments?branchId=${branchId}`, undefined, T);
  assert.equal(off.status, 403);
  assert.match(off.data.error.message, /Bookings is not switched on/);

  const cfg = await call("GET", `/api/v1/provider/businesses/${tenant}/config`, undefined, P);
  assert.equal(cfg.status, 200);
  assert.ok(cfg.data.modules.includes("delivery"));
  assert.deepEqual(cfg.data.tabs, ["sell", "quotes", "sales", "shift", "products", "stock", "reports", "settings"]);

  const put = await call("PUT", `/api/v1/provider/businesses/${tenant}/config`, { modules: [...cfg.data.modules, "appointments"], tabletLayout: ["bookings", "sell", "sales", "settings"] }, P);
  assert.equal(put.status, 200, JSON.stringify(put.data));
  assert.deepEqual(put.data.tabs, ["bookings", "sell", "sales", "settings"]);
  assert.equal((await call("GET", `/api/v1/appointments?branchId=${branchId}`, undefined, T)).status, 200);

  // Tablets learn about it on their next pull.
  const pull = await call("GET", `/api/v1/sync/pull?since=0&branchId=${branchId}`, undefined, T);
  assert.deepEqual(JSON.parse(pull.data.business.tablet_layout), ["bookings", "sell", "sales", "settings"]);
});

test("builder validates modules, tabs and brand; owners cannot use it", async () => {
  assert.equal((await call("PUT", `/api/v1/provider/businesses/${tenant}/config`, { modules: ["teleport"] }, P)).status, 400);
  assert.equal((await call("PUT", `/api/v1/provider/businesses/${tenant}/config`, { tabletLayout: ["casino"] }, P)).status, 400);
  assert.equal((await call("PUT", `/api/v1/provider/businesses/${tenant}/config`, { brand: { logo: "javascript:alert(1)" } }, P)).status, 400);
  const ok = await call("PUT", `/api/v1/provider/businesses/${tenant}/config`, { brand: { displayName: "BuildMart POS", primary: "#123456", accent: "#ff8800", logo: "data:image/png;base64,iVBORw0KGgo=" } }, P);
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.data.brand, { displayName: "BuildMart POS", primary: "#123456", accent: "#ff8800", logo: "data:image/png;base64,iVBORw0KGgo=" });
  const me = await call("GET", "/api/v1/businesses/me", undefined, T);
  assert.equal(JSON.parse(me.data.brand).displayName, "BuildMart POS");
  assert.equal((await call("GET", `/api/v1/provider/businesses/${tenant}/config`, undefined, T)).status, 403);
});

test("templates: save, list, reject duplicates, delete", async () => {
  const t = await call("POST", "/api/v1/provider/templates", { name: "Hardware store", industry: "construction_supply", modules: ["barcode", "bulk_pricing", "delivery"], tabletLayout: ["sell", "stock", "settings"] }, P);
  assert.equal(t.status, 201);
  assert.equal((await call("POST", "/api/v1/provider/templates", { name: "Hardware store", modules: [] }, P)).status, 409);
  const list = await call("GET", "/api/v1/provider/templates", undefined, P);
  assert.deepEqual(list.data[0].modules, ["barcode", "bulk_pricing", "delivery"]);
  assert.equal((await call("DELETE", `/api/v1/provider/templates/${t.data.id}`, undefined, P)).status, 200);
});

test("an incremental pull carries the business only after it changed", async () => {
  const first = await call("GET", `/api/v1/sync/pull?since=0&branchId=${branchId}`, undefined, T);
  const quiet = await call("GET", `/api/v1/sync/pull?since=${first.data.cursor}&branchId=${branchId}`, undefined, T);
  assert.equal(quiet.data.business, undefined);
  await call("PUT", `/api/v1/provider/businesses/${tenant}/config`, { tabletLayout: ["sell", "stock", "settings"] }, P);
  const after = await call("GET", `/api/v1/sync/pull?since=${first.data.cursor}&branchId=${branchId}`, undefined, T);
  assert.deepEqual(JSON.parse(after.data.business.tablet_layout), ["sell", "stock", "settings"]);
});
