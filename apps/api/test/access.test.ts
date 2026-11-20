/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv, client, slugOf } from "./setup.ts";

const { env, d1 } = await makeEnv();
const call = client(env);

const reg = await call("POST", "/api/v1/auth/register", { email: "owner@shop.ph", password: "owner-pass-123", businessName: "Shop", ownerName: "Olive", contactNumber: "1", address: "QC", industry: "grocery" });
const T = reg.data.accessToken;
const branchId = reg.data.branchId;
d1.db.exec(`UPDATE license_keys SET max_users = 10 WHERE tenant_id = '${reg.data.tenantId}'`);
const roles = (await call("GET", "/api/v1/roles", undefined, T)).data;
const role = (sys: string) => roles.find((r: any) => r.system_role === sys).id;
const cashier = await call("POST", "/api/v1/users", { email: "cash@shop.ph", fullName: "Carl Cashier", password: "cashier-pass-1", pin: "111100", roleId: role("cashier"), branchIds: [branchId] }, T);
const manager = await call("POST", "/api/v1/users", { email: "mgr@shop.ph", fullName: "Mia Manager", password: "manager-pass-1", roleId: role("branch_manager"), branchIds: [branchId] }, T);
const login = async (email: string, password: string) => (await call("POST", "/api/v1/auth/login", { email, password, business: slugOf(d1, email) })).data.accessToken as string;

test("owner gives a cashier stock access and takes away discounts", async () => {
  const C = await login("cash@shop.ph", "cashier-pass-1");
  assert.equal((await call("GET", `/api/v1/inventory?branchId=${branchId}`, undefined, C)).status, 403, "cashiers cannot see stock by default");

  const before = await call("GET", `/api/v1/users/${cashier.data.id}/access`, undefined, T);
  assert.ok(before.data.effective.includes("pos.discount.apply"));
  const want = before.data.effective.filter((p: string) => p !== "pos.discount.apply").concat(["inventory.view", "products.view", "inventory.adjust"]);
  const put = await call("PUT", `/api/v1/users/${cashier.data.id}/access`, { permissions: want }, T);
  assert.equal(put.status, 200, JSON.stringify(put.data));
  assert.ok(put.data.effective.includes("inventory.adjust"));
  assert.ok(!put.data.effective.includes("pos.discount.apply"));
  assert.ok(put.data.overrides.some((o: any) => o.permission_code === "pos.discount.apply" && o.granted === 0));

  // Takes effect on the next request, no new login needed.
  assert.equal((await call("GET", `/api/v1/inventory?branchId=${branchId}`, undefined, C)).status, 200);

  // Tablets get the exact list for offline PIN sign-in.
  const pull = await call("GET", `/api/v1/sync/pull?since=0&branchId=${branchId}`, undefined, T);
  const s = pull.data.staff.find((x: any) => x.id === cashier.data.id);
  assert.equal(s.exact, true);
  assert.ok(s.permissions.split(",").includes("inventory.adjust"));
  assert.ok(!s.permissions.split(",").includes("pos.discount.apply"));
});

test("nobody can give owner-only access, and a manager cannot give what they lack", async () => {
  assert.equal((await call("PUT", `/api/v1/users/${cashier.data.id}/access`, { permissions: ["pos.sell", "business.manage"] }, T)).status, 403);
  assert.equal((await call("PUT", `/api/v1/users/${cashier.data.id}/access`, { permissions: ["pos.sell", "made.up"] }, T)).status, 400);
  const M = await login("mgr@shop.ph", "manager-pass-1");
  assert.equal((await call("PUT", `/api/v1/users/${cashier.data.id}/access`, { permissions: ["pos.sell", "reports.financial"] }, M)).status, 403);
  assert.equal((await call("PUT", `/api/v1/users/${cashier.data.id}/access`, { permissions: ["pos.sell", "shifts.operate"] }, M)).status, 200);
  assert.equal((await call("PUT", `/api/v1/users/${reg.data.userId}/access`, { permissions: [] }, T)).status, 403, "the owner always keeps full access");
});
