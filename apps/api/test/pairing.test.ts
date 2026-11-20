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

const reg = await call("POST", "/api/v1/auth/register", { email: "owner@pair.ph", password: "pairing-pass-1", ownerName: "Ana Cruz", contactNumber: "0917", address: "Makati", businessName: "Pair Cafe", industry: "cafe", starterCatalog: true });
assert.equal(reg.status, 201, JSON.stringify(reg.data));
const OWNER = reg.data.accessToken as string;
const BRANCH = reg.data.branchId as string;

const start = (over: Record<string, unknown> = {}) => call("POST", "/api/v1/device-pairings", { platform: "android", hardwareFingerprint: "tablet-1", name: "Android tablet", appVersion: "0.3.0", ...over });

test("a device is connected by scanning its code: no email or password on the device", async () => {
  const p = await start();
  assert.equal(p.status, 201, JSON.stringify(p.data));
  assert.match(p.data.code, /^[A-HJ-NP-Z2-9]{8}$/);
  assert.ok(p.data.connectUrl.endsWith(`/connect?code=${p.data.code}`));

  // Nothing to collect until someone approves.
  const waiting = await call("POST", `/api/v1/device-pairings/${p.data.pairingId}/claim`, { secret: p.data.secret });
  assert.deepEqual(waiting.data, { status: "pending" });

  // The website shows what is about to be connected. Dashes and lower case are fine.
  const typed = `${p.data.code.slice(0, 4)}-${p.data.code.slice(4)}`.toLowerCase();
  const look = await call("GET", `/api/v1/device-pairings/by-code/${typed}`, undefined, OWNER);
  assert.equal(look.status, 200, JSON.stringify(look.data));
  assert.equal(look.data.platform, "android");
  assert.equal(look.data.deviceLabel, "Android tablet");
  assert.equal(look.data.hasPin, false);

  // The owner has no PIN yet, so they choose one while approving.
  const ok = await call("POST", "/api/v1/device-pairings/approve", { code: typed, branchId: BRANCH, name: "Counter 1", pin: "432100" }, OWNER);
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.terminalCode, "T01");

  const got = await call("POST", `/api/v1/device-pairings/${p.data.pairingId}/claim`, { secret: p.data.secret });
  assert.equal(got.status, 200, JSON.stringify(got.data));
  assert.equal(got.data.status, "approved");
  assert.equal(got.data.branchId, BRANCH);
  assert.equal(got.data.terminalCode, "T01");
  assert.equal(got.data.business.name, "Pair Cafe");
  assert.equal(got.data.business.business_type, "cafe");
  assert.equal(typeof got.data.licenseToken, "string");

  // The session works, is bound to the device, and the first pull brings the menu and the owner's PIN.
  const pull = await call("GET", `/api/v1/sync/pull?since=0&branchId=${BRANCH}`, undefined, got.data.accessToken);
  assert.equal(pull.status, 200, JSON.stringify(pull.data));
  assert.ok(pull.data.products.length > 0);
  assert.equal(pull.data.business.business_type, "cafe");
  assert.equal(pull.data.staff.length, 1);
  assert.equal(pull.data.staff[0].full_name, "Ana Cruz");
  const beat = await call("POST", `/api/v1/devices/${got.data.deviceId}/heartbeat`, {}, got.data.accessToken);
  assert.equal(beat.status, 200);

  // The result is handed out once.
  const again = await call("POST", `/api/v1/device-pairings/${p.data.pairingId}/claim`, { secret: p.data.secret });
  assert.equal(again.status, 410);
  assert.equal(again.data.error.code, "pairing_expired");
  // And the code cannot be approved twice.
  assert.equal((await call("POST", "/api/v1/device-pairings/approve", { code: p.data.code, branchId: BRANCH }, OWNER)).status, 404);

  const me = await call("GET", "/api/v1/auth/me", undefined, OWNER);
  assert.equal(me.data.user.has_pin, 1);
});

test("only the device that asked can collect, and only people who manage devices can approve", async () => {
  const p = await start({ hardwareFingerprint: "tablet-2" });
  assert.equal((await call("POST", `/api/v1/device-pairings/${p.data.pairingId}/claim`, { secret: "someone-else" })).status, 404);
  assert.equal((await call("GET", `/api/v1/device-pairings/by-code/${p.data.code}`)).status, 401);

  const roles = await call("GET", "/api/v1/roles", undefined, OWNER);
  const cashierRole = roles.data.find((r: any) => r.system_role === "cashier").id;
  const made = await call("POST", "/api/v1/users", { fullName: "Joy", email: "joy@pair.ph", password: "cashier-pass-1", pin: "111100", roleId: cashierRole, branchIds: [BRANCH], sendEmail: false }, OWNER);
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const slug = (d1.db.prepare("SELECT slug FROM businesses WHERE name = 'Pair Cafe'").get() as { slug: string }).slug;
  const joy = await call("POST", "/api/v1/auth/login", { email: "joy@pair.ph", password: "cashier-pass-1", business: slug });
  assert.equal(joy.status, 200, JSON.stringify(joy.data));
  assert.equal((await call("POST", "/api/v1/device-pairings/approve", { code: p.data.code, branchId: BRANCH }, joy.data.accessToken)).status, 403);

  // A branch of another business is refused.
  const other = await call("POST", "/api/v1/auth/register", { email: "other@pair.ph", password: "pairing-pass-2", ownerName: "Ben", contactNumber: "0918", address: "Pasig", businessName: "Other Store", industry: "retail" });
  assert.equal((await call("POST", "/api/v1/device-pairings/approve", { code: p.data.code, branchId: other.data.branchId }, OWNER)).status, 404);
  assert.equal((await call("POST", "/api/v1/device-pairings/approve", { code: p.data.code, branchId: BRANCH, pin: "12" }, OWNER)).status, 400);
});

test("an expired code cannot be approved or collected", async () => {
  const p = await start({ hardwareFingerprint: "tablet-3" });
  d1.db.prepare("UPDATE device_pairings SET expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), p.data.pairingId);
  assert.equal((await call("GET", `/api/v1/device-pairings/by-code/${p.data.code}`, undefined, OWNER)).status, 404);
  assert.equal((await call("POST", "/api/v1/device-pairings/approve", { code: p.data.code, branchId: BRANCH }, OWNER)).status, 404);
  assert.equal((await call("POST", `/api/v1/device-pairings/${p.data.pairingId}/claim`, { secret: p.data.secret })).status, 410);
});

test("connecting the same device again keeps its terminal code, and a revoked code is not reused", async () => {
  // tablet-1 is T01 from the first test.
  const p = await start();
  const ok = await call("POST", "/api/v1/device-pairings/approve", { code: p.data.code, branchId: BRANCH }, OWNER);
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.terminalCode, "T01");
  assert.equal(ok.data.reused, true);

  // A second device is T02. Revoke it; the next new device must not collide with T02.
  const second = await call("POST", "/api/v1/devices", { branchId: BRANCH, name: "Second", platform: "windows", hardwareFingerprint: "pc-2" }, OWNER);
  assert.equal(second.data.terminalCode, "T02");
  assert.equal((await call("POST", `/api/v1/devices/${second.data.deviceId}/revoke`, {}, OWNER)).status, 200);
  const third = await call("POST", "/api/v1/devices", { branchId: BRANCH, name: "Third", platform: "windows", hardwareFingerprint: "pc-3" }, OWNER);
  assert.equal(third.status, 201, JSON.stringify(third.data));
  assert.equal(third.data.terminalCode, "T03");
});

test("a person can set their own terminal PIN", async () => {
  assert.equal((await call("PUT", "/api/v1/auth/pin", { pin: "abc" }, OWNER)).status, 400);
  assert.equal((await call("PUT", "/api/v1/auth/pin", { pin: "246810" }, OWNER)).status, 200);
});
