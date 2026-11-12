import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv, client } from "./setup.ts";
import worker from "../src/index.ts";
import { totpAt } from "../src/totp.ts";

const { env, d1 } = await makeEnv();
const call = client(env);

const b64u = (s: string) => Buffer.from(s, "utf8").toString("base64url");

test("API security headers and malformed / alg:none JWT rejection", async () => {
  const health = await worker.fetch(new Request("https://api.test/api/v1/health", { headers: { "cf-connecting-ip": "10.9.0.1" } }), env);
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");
  assert.equal(health.headers.get("x-frame-options"), "DENY");
  assert.match(health.headers.get("strict-transport-security") ?? "", /max-age=31536000/);
  assert.equal(health.headers.get("cache-control"), "no-store");

  for (const badToken of [
    "not-a-jwt",
    "%%%invalid%%%.%%%base64%%%.%%%sig%%%",
    `${b64u('{"alg":"none","typ":"JWT"}')}.${b64u(JSON.stringify({ sub: "u1", sid: "s1", exp: 9999999999 }))}.`,
  ]) {
    const r = await call("GET", "/api/v1/auth/me", undefined, badToken);
    assert.equal(r.status, 401);
  }
});

test("TOTP brute-force attempts lock the account after 5 failures", async () => {
  const reg = await call("POST", "/api/v1/auth/register", {
    email: "totp-lock@sec.ph",
    password: "strong-password-123",
    businessName: "Sec Store",
    ownerName: "Owner Sec",
    contactNumber: "09170001111",
    address: "Makati City",
    businessType: "retail",
  });
  assert.equal(reg.status, 201);

  const setup = await call("POST", "/api/v1/auth/2fa/setup", {}, reg.data.accessToken);
  assert.equal(setup.status, 200);
  const now = Date.now();
  const validCodes = new Set([
    await totpAt(setup.data.secret, now - 30_000),
    await totpAt(setup.data.secret, now),
    await totpAt(setup.data.secret, now + 30_000),
  ]);
  const validCode = await totpAt(setup.data.secret, now);
  const enable = await call("POST", "/api/v1/auth/2fa/enable", { pending: setup.data.pending, code: validCode }, reg.data.accessToken);
  assert.equal(enable.status, 200);

  const wrongCode = ["000000", "111111", "222222", "333333"].find((c) => !validCodes.has(c))!;
  for (let i = 0; i < 5; i++) {
    const r = await call("POST", "/api/v1/auth/login", {
      email: "totp-lock@sec.ph",
      password: "strong-password-123",
      totpCode: wrongCode,
    });
    assert.equal(r.status, 401);
    assert.match(r.data.error.message, /authenticator code is incorrect/i);
  }

  // Even with the right TOTP code now, the account is locked for 15 minutes.
  const lockedAttempt = await call("POST", "/api/v1/auth/login", {
    email: "totp-lock@sec.ph",
    password: "strong-password-123",
    totpCode: await totpAt(setup.data.secret, Date.now()),
  });
  assert.equal(lockedAttempt.status, 401);
  assert.match(lockedAttempt.data.error.message, /too many failed attempts/i);
});

test("kiosk 4-digit PIN brute-force attempts lock the staff member after 5 failures", async () => {
  const reg = await call("POST", "/api/v1/auth/register", {
    email: "kiosk-owner@sec.ph",
    password: "strong-password-123",
    businessName: "Kiosk Cafe",
    ownerName: "Kiosk Owner",
    contactNumber: "09170002222",
    address: "Pasig City",
    businessType: "cafe",
  });
  assert.equal(reg.status, 201);
  const token = reg.data.accessToken as string;

  const dev = await call("POST", "/api/v1/devices", {
    branchId: reg.data.branchId,
    name: "Counter Kiosk",
    platform: "android",
    hardwareFingerprint: "sec-kiosk-fp-1",
  }, token);
  assert.equal(dev.status, 201);

  const devLogin = await call("POST", "/api/v1/auth/login", {
    email: "kiosk-owner@sec.ph",
    password: "strong-password-123",
    deviceId: dev.data.deviceId,
  });
  assert.equal(devLogin.status, 200);
  const devToken = devLogin.data.accessToken as string;

  const roles = await call("GET", "/api/v1/roles", undefined, token);
  const cashierRole = (roles.data as Array<{ id: string; system_role: string | null }>).find((r) => r.system_role === "cashier")!;

  const staff = await call("POST", "/api/v1/users", {
    email: "cashier-pin@sec.ph",
    fullName: "Cashier Pin",
    password: "cashier-password-123",
    roleId: cashierRole.id,
    branchIds: [reg.data.branchId],
    pin: "4826",
  }, token);
  assert.equal(staff.status, 201);

  for (let i = 0; i < 5; i++) {
    const wrong = await call("POST", "/api/v1/kiosk/me", {
      method: "GET",
      path: "/api/v1/me/work",
      userId: staff.data.id,
      pin: "9999",
    }, devToken);
    assert.equal(wrong.status, 401);
  }

  const locked = await call("POST", "/api/v1/kiosk/me", {
    method: "GET",
    path: "/api/v1/me/work",
    userId: staff.data.id,
    pin: "4826",
  }, devToken);
  assert.equal(locked.status, 401);
  assert.match(locked.data.error.message, /too many wrong PIN attempts/i);
});

test("logout with refreshToken only revokes session and disabled accounts cannot refresh", async () => {
  const reg = await call("POST", "/api/v1/auth/register", {
    email: "session-sec@sec.ph",
    password: "strong-password-123",
    businessName: "Session Sec",
    ownerName: "Owner Session",
    contactNumber: "09170003333",
    address: "Taguig City",
    businessType: "retail",
  });
  assert.equal(reg.status, 201);

  // Logout using only refreshToken (simulating expired 15m access cookie).
  const out = await call("POST", "/api/v1/auth/logout", { refreshToken: reg.data.refreshToken });
  assert.equal(out.status, 200);
  const replay = await call("POST", "/api/v1/auth/refresh", { refreshToken: reg.data.refreshToken });
  assert.equal(replay.status, 401);

  // Sign in fresh, then disable user -> refresh must be rejected and revoked.
  const login = await call("POST", "/api/v1/auth/login", {
    email: "session-sec@sec.ph",
    password: "strong-password-123",
  });
  assert.equal(login.status, 200);
  d1.db.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").run(reg.data.userId);
  const disabledRefresh = await call("POST", "/api/v1/auth/refresh", { refreshToken: login.data.refreshToken });
  assert.equal(disabledRefresh.status, 401);
});

test("product image responses carry sandbox CSP and nosniff headers", async () => {
  const reg = await call("POST", "/api/v1/auth/register", {
    email: "media-sec@sec.ph",
    password: "strong-password-123",
    businessName: "Media Sec",
    ownerName: "Media Owner",
    contactNumber: "09170004444",
    address: "Cebu City",
    businessType: "retail",
  });
  assert.equal(reg.status, 201);
  const token = reg.data.accessToken as string;

  const prod = await call("POST", "/api/v1/products", { name: "Sample Item", selling_price: 5000 }, token);
  assert.equal(prod.status, 201);

  // Minimal valid PNG signature header + bytes
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const up = await worker.fetch(new Request(`https://api.test/api/v1/products/${prod.data.id}/images`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "image/png", "cf-connecting-ip": "10.9.1.1" },
    body: png,
  }), env);
  assert.equal(up.status, 201);
  const upData = await up.json() as { id: string };

  const getImg = await worker.fetch(new Request(`https://api.test/api/v1/products/${prod.data.id}/images/${upData.id}`, {
    headers: { authorization: `Bearer ${token}`, "cf-connecting-ip": "10.9.1.2" },
  }), env);
  assert.equal(getImg.status, 200);
  assert.equal(getImg.headers.get("content-security-policy"), "default-src 'none'; sandbox");
  assert.equal(getImg.headers.get("x-content-type-options"), "nosniff");
});

test("public demo-requests enforces strict per-IP rate limit", async () => {
  const ip = "203.0.113.77";
  for (let i = 0; i < 5; i++) {
    const r = await call("POST", "/api/v1/public/demo-requests", {
      name: "Test Visitor",
      businessName: "Test Shop",
      businessType: "retail",
      contact: "09171234567",
    }, undefined, { "cf-connecting-ip": ip });
    assert.equal(r.status, 201);
  }
  const sixth = await call("POST", "/api/v1/public/demo-requests", {
    name: "Spam Visitor",
    businessName: "Spam Shop",
    businessType: "retail",
    contact: "09171234567",
  }, undefined, { "cf-connecting-ip": ip });
  assert.equal(sixth.status, 429);
});
