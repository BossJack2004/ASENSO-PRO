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
    pin: "482600",
  }, token);
  assert.equal(staff.status, 201);

  for (let i = 0; i < 5; i++) {
    const wrong = await call("POST", "/api/v1/kiosk/me", {
      method: "GET",
      path: "/api/v1/me/work",
      userId: staff.data.id,
      pin: "999900",
    }, devToken);
    assert.equal(wrong.status, 401);
  }

  const locked = await call("POST", "/api/v1/kiosk/me", {
    method: "GET",
    path: "/api/v1/me/work",
    userId: staff.data.id,
    pin: "482600",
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

test("public demo-requests enforces strict per-IP rate limit and zero-DB hot-block shield", async () => {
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
  // Requests 6..30 simulate a flood from the same IP: request 6 trips D1 and populates hotBlocked,
  // and requests 7..30 are dropped in memory with zero additional D1 writes.
  for (let i = 0; i < 25; i++) {
    const flood = await call("POST", "/api/v1/public/demo-requests", {
      name: "Spam Visitor",
      businessName: "Spam Shop",
      businessType: "retail",
      contact: "09171234567",
    }, undefined, { "cf-connecting-ip": ip });
    assert.equal(flood.status, 429);
  }
  const rlRow = d1.db.prepare("SELECT count FROM rate_limits WHERE bucket LIKE ?").get(`%|${ip}`) as { count: number };
  assert.equal(rlRow.count, 6);
});

test("attack simulation: SQL injection, script polyglot upload, and cross-tenant IDOR", async () => {
  // 1. SQL injection payloads in auth and search parameters
  for (const sqli of ["' OR '1'='1' --", "admin@sec.ph'; DROP TABLE users; --", "' UNION SELECT id, password_hash FROM users --"]) {
    const loginAttempt = await call("POST", "/api/v1/auth/login", { email: sqli, password: sqli });
    assert.ok(loginAttempt.status === 400 || loginAttempt.status === 401);
  }
  const usersStillIntact = d1.db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number };
  assert.ok(usersStillIntact.n > 0);

  // 2. HTML/JS disguised as PNG is rejected by magic-byte sniffing
  const tenantA = await call("POST", "/api/v1/auth/register", {
    email: "tenant-a@sec.ph",
    password: "strong-password-123",
    businessName: "Tenant A Store",
    ownerName: "Owner A",
    contactNumber: "09170005555",
    address: "Manila",
    businessType: "retail",
  });
  assert.equal(tenantA.status, 201);
  const prodA = await call("POST", "/api/v1/products", { name: "Vault Item", selling_price: 9900 }, tenantA.data.accessToken);
  assert.equal(prodA.status, 201);

  const fakePngHtml = new TextEncoder().encode("<script>fetch('/steal')</script>");
  const badUpload = await worker.fetch(new Request(`https://api.test/api/v1/products/${prodA.data.id}/images`, {
    method: "POST",
    headers: { authorization: `Bearer ${tenantA.data.accessToken}`, "content-type": "image/png", "cf-connecting-ip": "10.9.2.1" },
    body: fakePngHtml,
  }), env);
  assert.equal(badUpload.status, 400);

  // 3. Cross-tenant IDOR: Tenant B cannot view, edit, or delete Tenant A's product or branch
  const tenantB = await call("POST", "/api/v1/auth/register", {
    email: "tenant-b@sec.ph",
    password: "strong-password-123",
    businessName: "Tenant B Store",
    ownerName: "Owner B",
    contactNumber: "09170006666",
    address: "Davao",
    businessType: "retail",
  });
  assert.equal(tenantB.status, 201);

  const stealPatch = await call("PATCH", `/api/v1/products/${prodA.data.id}`, { version: 1, selling_price: 100 }, tenantB.data.accessToken);
  assert.equal(stealPatch.status, 404);
  const stealBranch = await call("PATCH", `/api/v1/branches/${tenantA.data.branchId}`, { name: "Hijacked" }, tenantB.data.accessToken);
  assert.equal(stealBranch.status, 404);
});

test("attack simulation: L7 DoS payload bombs, oversized URLs, and Cloudflare Pages edge rate shield", async () => {
  // API Worker rejects >4 KB URLs (414) and >6 MB Content-Length headers (413) before parsing
  const longUrl = `https://api.test/api/v1/health?q=${"a".repeat(4200)}`;
  const api414 = await worker.fetch(new Request(longUrl, { headers: { "cf-connecting-ip": "10.9.3.1" } }), env);
  assert.equal(api414.status, 414);

  const api413 = await worker.fetch(new Request("https://api.test/api/v1/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": String(10 * 1024 * 1024), "cf-connecting-ip": "10.9.3.2" },
    body: "{}",
  }), env);
  assert.equal(api413.status, 413);

  // Cloudflare Pages _worker.js L7 edge shield drops bursts before calling APP or API Workers
  const edgeMod = await import(new URL("../../site/_worker.js", import.meta.url).href) as {
    default: { fetch(req: Request, env: Record<string, { fetch(r: Request): Promise<Response> }>): Promise<Response> };
  };
  let upstreamHits = 0;
  let telemetryHits = 0;
  const mockEnv = {
    ASSETS: { fetch: async () => new Response("asset") },
    API: {
      fetch: async (r: Request) => {
        if (new URL(r.url).hostname === "api.internal") telemetryHits++;
        else upstreamHits++;
        return new Response('{"ok":true}', { headers: { "content-type": "application/json" } });
      },
    },
    APP: { fetch: async () => { upstreamHits++; return new Response('{"ok":true}', { headers: { "content-type": "application/json" } }); } },
  };

  // Oversized auth body (>32 KB) dropped at edge with 0 upstream hits and 1 internal telemetry report
  const edge413 = await edgeMod.default.fetch(new Request("https://asensopro.pages.dev/api/auth/login", {
    method: "POST",
    headers: { "content-length": "65536", "cf-connecting-ip": "198.51.100.10" },
    body: "{}",
  }), mockEnv);
  assert.equal(edge413.status, 413);
  assert.equal(upstreamHits, 0);
  assert.equal(telemetryHits, 1);

  // Public requests to /api/v1/internal/* are blocked with 404 at the edge
  const edgeInternal = await edgeMod.default.fetch(new Request("https://asensopro.pages.dev/api/v1/internal/security-event", {
    method: "POST",
    headers: { "cf-connecting-ip": "198.51.100.11", "content-type": "application/json" },
    body: "{}",
  }), mockEnv);
  assert.equal(edgeInternal.status, 404);
  assert.equal(upstreamHits, 0);

  // Burst of 30 POST /api/auth/login requests from one IP: first 20 pass, remaining 10 blocked at edge (429) without calling APP, reporting only once on threshold
  for (let i = 1; i <= 30; i++) {
    const r = await edgeMod.default.fetch(new Request("https://asensopro.pages.dev/api/auth/login", {
      method: "POST",
      headers: { "cf-connecting-ip": "198.51.100.25", "content-type": "application/json" },
      body: "{}",
    }), mockEnv);
    assert.equal(r.status, i <= 20 ? 200 : 429);
  }
  assert.equal(upstreamHits, 20);
  assert.equal(telemetryHits, 2);
});

test("Provider Security Center surfaces live attacks, posture findings, and one-click fixes", async () => {
  const secEnvInfo = await makeEnv();
  const secEnv = secEnvInfo.env;
  const baseCall = client(secEnv);
  const callAs = (ip: string) => (method: string, path: string, body?: unknown, token?: string) =>
    baseCall(method, path, body, token, { "cf-connecting-ip": ip });

  // 1. Bootstrap provider admin and enroll 2FA
  const boot = await callAs("10.50.0.1")("POST", "/api/v1/auth/provider-bootstrap", {
    email: "secadmin@precodes.ph",
    fullName: "Security Admin",
    password: "admin-strong-password-123",
  });
  assert.equal(boot.status, 201);

  const login1 = await callAs("10.50.0.1")("POST", "/api/v1/auth/login", {
    email: "secadmin@precodes.ph",
    password: "admin-strong-password-123",
  });
  assert.equal(login1.status, 200);
  assert.equal(login1.data.mustEnroll2fa, true);

  const setup2fa = await callAs("10.50.0.1")("POST", "/api/v1/auth/2fa/setup", {}, login1.data.accessToken);
  const code2fa = await totpAt(setup2fa.data.secret, Date.now());
  const en2fa = await callAs("10.50.0.1")("POST", "/api/v1/auth/2fa/enable", { pending: setup2fa.data.pending, code: code2fa }, login1.data.accessToken);
  assert.equal(en2fa.status, 200);

  const adminLogin = await callAs("10.50.0.1")("POST", "/api/v1/auth/login", {
    email: "secadmin@precodes.ph",
    password: "admin-strong-password-123",
    totpCode: code2fa,
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.accessToken as string;

  // 2. Register a merchant account and simulate attacks from attacker IP 203.0.113.99
  const merchantReg = await callAs("10.50.0.2")("POST", "/api/v1/auth/register", {
    email: "victim@store.ph",
    password: "merchant-password-123",
    businessName: "Victim Store",
    ownerName: "Juan Victim",
    contactNumber: "09171234567",
    address: "Quezon City",
    businessType: "retail",
  });
  assert.equal(merchantReg.status, 201);

  // Simulate 5 wrong passwords -> brute_force_lockout
  for (let i = 0; i < 5; i++) {
    const r = await callAs("203.0.113.99")("POST", "/api/v1/auth/login", {
      email: "victim@store.ph",
      password: "wrong-password-guess",
    });
    assert.equal(r.status, 401);
  }

  // Simulate forged JWT -> malformed_jwt
  const forgedJwt = `${b64u('{"alg":"none","typ":"JWT"}')}.${b64u(JSON.stringify({ sub: merchantReg.data.userId, sid: "s1", exp: 9999999999 }))}.`;
  const badJwtRes = await callAs("203.0.113.99")("GET", "/api/v1/auth/me", undefined, forgedJwt);
  assert.equal(badJwtRes.status, 401);

  // Simulate forged HitPay webhook -> webhook_bad_signature
  const badHook = await callAs("203.0.113.88")("POST", "/api/v1/billing/webhooks/hitpay", { id: "fake" });
  assert.equal(badHook.status, 401);

  // Public caller cannot spoof /api/v1/internal/security-event on api.test host
  const spoof = await callAs("203.0.113.77")("POST", "/api/v1/internal/security-event", {
    kind: "csrf_blocked",
    ip: "1.2.3.4",
    summary: "spoofed",
  });
  assert.equal(spoof.status, 404);

  // Internal BFF caller (api.internal) CAN report CSRF block
  const internalCsrf = await worker.fetch(new Request("https://api.internal/api/v1/internal/security-event", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.66" },
    body: JSON.stringify({
      kind: "csrf_blocked",
      severity: "high",
      ip: "203.0.113.66",
      method: "POST",
      path: "/api/proxy/sales",
      summary: "Blocked cross-origin POST request from evil.example to /api/proxy/sales",
    }),
  }), secEnv);
  assert.equal(internalCsrf.status, 200);

  // 3. Query Provider Security Center & Overview
  const overview = await callAs("10.50.0.1")("GET", "/api/v1/provider/overview", undefined, adminToken);
  assert.equal(overview.status, 200);
  assert.ok(overview.data.security_open_events >= 4);

  const dash = await callAs("10.50.0.1")("GET", "/api/v1/provider/security?status=open", undefined, adminToken);
  assert.equal(dash.status, 200);
  const kinds = new Set(dash.data.events.map((e: any) => e.kind));
  assert.ok(kinds.has("brute_force_lockout"));
  assert.ok(kinds.has("malformed_jwt"));
  assert.ok(kinds.has("webhook_bad_signature"));
  assert.ok(kinds.has("csrf_blocked"));
  assert.equal(dash.data.lockedUsers.length, 1);
  assert.equal(dash.data.lockedUsers[0].email, "victim@store.ph");

  // Posture check flags bootstrap_flag as open because ALLOW_PROVIDER_BOOTSTRAP="1"
  const bootFinding = dash.data.findings.find((f: any) => f.id === "bootstrap_flag");
  assert.equal(bootFinding?.status, "open");

  // 4. Test One-Click Fixes!
  // 4a. Self-block guard prevents locking out admin's own IP
  const selfBlock = await callAs("10.50.0.1")("POST", "/api/v1/provider/security/fix", {
    action: "block_ip",
    ip: "10.50.0.1",
    durationHours: 24,
  }, adminToken);
  assert.equal(selfBlock.status, 400);

  // 4b. Block attacker IP 203.0.113.99 -> immediate 403 ip_blocked on any API route
  const blockRes = await callAs("10.50.0.1")("POST", "/api/v1/provider/security/fix", {
    action: "block_ip",
    ip: "203.0.113.99",
    durationHours: 24,
    reason: "Brute force & JWT tampering",
  }, adminToken);
  assert.equal(blockRes.status, 200);

  const blockedAttempt = await callAs("203.0.113.99")("GET", "/api/v1/health");
  assert.equal(blockedAttempt.status, 403);
  assert.equal(blockedAttempt.data.error.code, "ip_blocked");

  // 4c. Unlock legitimate victim account -> victim can sign in immediately from their normal IP
  const lockedLogin = await callAs("10.50.0.2")("POST", "/api/v1/auth/login", {
    email: "victim@store.ph",
    password: "merchant-password-123",
  });
  assert.equal(lockedLogin.status, 401);

  const unlockRes = await callAs("10.50.0.1")("POST", "/api/v1/provider/security/fix", {
    action: "unlock_user",
    userId: merchantReg.data.userId,
  }, adminToken);
  assert.equal(unlockRes.status, 200);

  const okLogin = await callAs("10.50.0.2")("POST", "/api/v1/auth/login", {
    email: "victim@store.ph",
    password: "merchant-password-123",
  });
  assert.equal(okLogin.status, 200);

  // 4d. Disable bootstrap flag in 1 click -> posture turns "pass" and /provider-bootstrap returns 403
  const lockBoot = await callAs("10.50.0.1")("POST", "/api/v1/provider/security/fix", {
    action: "disable_bootstrap",
  }, adminToken);
  assert.equal(lockBoot.status, 200);

  const bootTry = await callAs("10.50.0.5")("POST", "/api/v1/auth/provider-bootstrap", {
    email: "another@precodes.ph",
    fullName: "Another",
    password: "another-password-1234",
  });
  assert.equal(bootTry.status, 403);

  // 4e. Unblock IP 203.0.113.99 -> /api/v1/health returns 200 again
  const unblockRes = await callAs("10.50.0.1")("POST", "/api/v1/provider/security/fix", {
    action: "unblock_ip",
    ip: "203.0.113.99",
  }, adminToken);
  assert.equal(unblockRes.status, 200);

  const unblockedAttempt = await callAs("203.0.113.99")("GET", "/api/v1/health");
  assert.equal(unblockedAttempt.status, 200);
});
