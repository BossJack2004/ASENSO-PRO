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
