/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { signLicense, type LicensePayload, type LicenseStatus } from "@precodes/core";
import { all, first, stmt, uuid, nowIso, isUniqueViolation } from "../db.js";
import { conflict, forbidden, json, notFound, readJson, v, type Router } from "../http.js";
import type { D1PreparedStatement } from "../db.js";
import { sendEmail, sendLater } from "../email.js";
import { planLimit } from "./plans.js";
import { assertBranch, auditStmt, branchFilter, hasAny, requireTenant, type Ctx } from "../context.js";

export interface LicenseRow {
  id: string;
  license_key: string;
  plan_id: string;
  plan_code: string;
  status: LicenseStatus;
  max_branches: number;
  max_terminals: number;
  max_users: number;
  features: string;
  expires_at: string;
  offline_grace_days: number;
  renewal_grace_days: number;
  updated_at: string;
}

export async function currentLicense(ctx: Ctx, tenantId: string): Promise<LicenseRow> {
  const lic = await first<LicenseRow>(
    ctx.db,
    `SELECT l.id, l.license_key, l.plan_id, p.code AS plan_code, l.status, l.max_branches, l.max_terminals, l.max_users, l.features,
            l.expires_at, l.updated_at, p.offline_grace_days, p.renewal_grace_days
       FROM license_keys l JOIN subscription_plans p ON p.id = l.plan_id
      WHERE l.tenant_id = ? ORDER BY (l.status = 'active') DESC, l.updated_at DESC LIMIT 1`,
    tenantId,
  );
  if (!lic) throw forbidden("no license found for this business");
  return lic;
}

/**
 * Makes an unused license key the tenant's active license, closes the old
 * license and subscription, and starts a new subscription period. Used when
 * an owner types a key and when a HitPay payment completes.
 */
export async function activateLicense(ctx: Ctx, tenantId: string, licenseId: string, auditAction: string, extra: D1PreparedStatement[] = []): Promise<LicenseRow> {
  const lic = await first<{ id: string; plan_id: string; status: string; expires_at: string | null }>(ctx.db, "SELECT id, plan_id, status, expires_at FROM license_keys WHERE id = ?", licenseId);
  if (!lic) throw notFound("license key");
  if (lic.status !== "unused") throw conflict("this license key has already been used");
  const plan = await first<{ billing_period: string }>(ctx.db, "SELECT billing_period FROM subscription_plans WHERE id = ?", lic.plan_id);
  const now = nowIso();
  const days = plan?.billing_period === "yearly" ? 365 : 30;
  const expires = lic.expires_at ?? new Date(Date.now() + days * 86_400_000).toISOString();
  const res = await ctx.db.batch([
    stmt(ctx.db, "UPDATE license_keys SET tenant_id = ?, status = 'active', activated_at = ?, expires_at = ?, updated_at = ? WHERE id = ? AND status = 'unused'", tenantId, now, expires, now, lic.id),
    stmt(ctx.db, "UPDATE license_keys SET status = 'expired', updated_at = ? WHERE tenant_id = ? AND id <> ? AND status = 'active'", now, tenantId, lic.id),
    stmt(ctx.db, "UPDATE subscriptions SET status = 'expired' WHERE tenant_id = ? AND status IN ('trial','active')", tenantId),
    stmt(ctx.db, "INSERT INTO subscriptions (id, tenant_id, plan_id, license_id, status, current_period_start, current_period_end, created_at) VALUES (?,?,?,?, 'active', ?,?,?)", uuid(), tenantId, lic.plan_id, lic.id, now, expires, now),
    auditStmt(ctx, auditAction, { tenantId, type: "license", id: lic.id, actorType: ctx.auth ? undefined : "system" }),
    ...extra,
  ]);
  if ((res[0].meta.changes ?? 0) === 0) throw conflict("this license key has already been used");
  return currentLicense(ctx, tenantId);
}

export async function notifyActivated(ctx: Ctx, tenantId: string, lic: LicenseRow) {
  const b = await first<{ name: string; owner_name: string; email: string }>(ctx.db, "SELECT name, owner_name, email FROM businesses WHERE tenant_id = ?", tenantId);
  const plan = await first<{ name: string }>(ctx.db, "SELECT name FROM subscription_plans WHERE id = ?", lic.plan_id);
  if (b) await sendLater(ctx, sendEmail(ctx, { to: b.email, toName: b.owner_name, tenantId, template: "license_activated", data: { name: b.owner_name, business: b.name, plan: plan?.name ?? lic.plan_code, until: lic.expires_at.slice(0, 10) } }));
}

let cachedKey: CryptoKey | undefined;
async function licenseSigningKey(ctx: Ctx): Promise<CryptoKey> {
  if (!cachedKey) cachedKey = await crypto.subtle.importKey("jwk", JSON.parse(ctx.env.LICENSE_PRIVATE_JWK), { name: "Ed25519" }, false, ["sign"]);
  return cachedKey;
}

export async function issueLicenseToken(ctx: Ctx, tenantId: string, deviceId: string): Promise<string> {
  const lic = await currentLicense(ctx, tenantId);
  const payload: LicensePayload = {
    v: 1,
    licenseId: lic.id,
    tenantId,
    deviceId,
    planCode: lic.plan_code,
    features: JSON.parse(lic.features),
    maxBranches: lic.max_branches,
    maxTerminals: lic.max_terminals,
    maxUsers: lic.max_users,
    status: lic.status,
    issuedAt: nowIso(),
    expiresAt: lic.expires_at,
    offlineGraceDays: lic.offline_grace_days,
    renewalGraceDays: lic.renewal_grace_days,
  };
  await stmt(
    ctx.db,
    "INSERT INTO license_devices (license_id, device_id, last_token_issued_at) VALUES (?,?,?) ON CONFLICT (license_id, device_id) DO UPDATE SET last_token_issued_at = excluded.last_token_issued_at",
    lic.id,
    deviceId,
    payload.issuedAt,
  ).run();
  return signLicense(payload, await licenseSigningKey(ctx));
}

const PLATFORMS = ["android", "ios", "windows", "macos", "linux", "web"] as const;

export function registerLicensingRoutes(r: Router<Ctx>) {
  r.get("/api/v1/licenses/current", async (_req, ctx) => {
    const a = requireTenant(ctx);
    const lic = await currentLicense(ctx, a.tenantId);
    const used = await first<{ branches: number; terminals: number; users: number }>(
      ctx.db,
      `SELECT (SELECT COUNT(*) FROM branches WHERE tenant_id = ?1 AND archived_at IS NULL) AS branches,
              (SELECT COUNT(*) FROM registered_devices WHERE tenant_id = ?1 AND status = 'active') AS terminals,
              (SELECT COUNT(*) FROM users WHERE tenant_id = ?1 AND status = 'active') AS users`,
      a.tenantId,
    );
    return json({ ...lic, features: JSON.parse(lic.features), usage: used });
  });

  /**
   * Owner enters a license key bought from Precodes IT Solutions, usually when
   * the 14-day trial ends. The new key becomes the active license and the old
   * one is closed, in one batch.
   */
  r.post("/api/v1/licenses/activate", async (req, ctx) => {
    const a = requireTenant(ctx, "subscriptions.manage");
    const key = v.str(await readJson(req), "licenseKey", { max: 60 }).trim().toUpperCase();
    const lic = await first<{ id: string }>(ctx.db, "SELECT id FROM license_keys WHERE license_key = ?", key);
    if (!lic) throw notFound("license key");
    const out = await activateLicense(ctx, a.tenantId, lic.id, "license.activated");
    await notifyActivated(ctx, a.tenantId, out);
    return json(out);
  });

  /** Trial countdown and the setup checklist shown on the owner's first screen. */
  r.get("/api/v1/onboarding", async (_req, ctx) => {
    const a = requireTenant(ctx);
    const lic = await currentLicense(ctx, a.tenantId);
    const c = await first<Record<string, number>>(
      ctx.db,
      `SELECT (SELECT COUNT(*) FROM products WHERE tenant_id = ?1 AND archived_at IS NULL) AS products,
              (SELECT COUNT(*) FROM users WHERE tenant_id = ?1 AND status = 'active') AS users,
              (SELECT COUNT(*) FROM tables WHERE tenant_id = ?1 AND archived_at IS NULL) AS tables,
              (SELECT COUNT(*) FROM rooms WHERE tenant_id = ?1) AS rooms,
              (SELECT COUNT(*) FROM registered_devices WHERE tenant_id = ?1 AND status = 'active') AS devices,
              (SELECT COUNT(*) FROM sales WHERE tenant_id = ?1) AS sales`,
      a.tenantId,
    );
    const trial = lic.plan_code === "trial";
    const endsAt = Date.parse(lic.expires_at) + lic.renewal_grace_days * 86_400_000;
    return json({
      plan: lic.plan_code,
      trial,
      status: lic.status,
      expiresAt: lic.expires_at,
      daysLeft: Math.max(0, Math.ceil((endsAt - Date.now()) / 86_400_000)),
      locked: lic.status !== "active" || endsAt < Date.now(),
      counts: c,
    });
  });

  r.get("/api/v1/subscriptions/current", async (_req, ctx) => {
    const a = requireTenant(ctx, "subscriptions.manage");
    return json(
      await first(
        ctx.db,
        "SELECT s.*, p.code AS plan_code, p.name AS plan_name, p.price FROM subscriptions s JOIN subscription_plans p ON p.id = s.plan_id WHERE s.tenant_id = ? ORDER BY s.created_at DESC LIMIT 1",
        a.tenantId,
      ),
    );
  });

  /**
   * Register a POS terminal. Enforces the plan's terminal limit and returns a
   * signed license token the device stores for offline validation.
   */
  r.post("/api/v1/devices", async (req, ctx) => {
    const a = requireTenant(ctx, "devices.manage");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const fingerprint = v.str(b, "hardwareFingerprint", { max: 200 });

    const existing = await first<{ id: string; status: string }>(ctx.db, "SELECT id, status FROM registered_devices WHERE tenant_id = ? AND hardware_fingerprint = ?", a.tenantId, fingerprint);
    if (existing?.status === "active") {
      return json({ deviceId: existing.id, licenseToken: await issueLicenseToken(ctx, a.tenantId, existing.id), reused: true });
    }

    const lic = await currentLicense(ctx, a.tenantId);
    if (lic.status !== "active") throw forbidden(`license is ${lic.status}`);
    const n = await first<{ n: number }>(ctx.db, "SELECT COUNT(*) AS n FROM registered_devices WHERE tenant_id = ? AND status = 'active'", a.tenantId);
    if (n!.n >= lic.max_terminals) await planLimit(ctx, a.tenantId, "devices", lic.max_terminals);

    const id = uuid();
    const code = v.str(b, "terminalCode", { optional: true, max: 8 })?.toUpperCase() ?? `T${String(n!.n + 1).padStart(2, "0")}`;
    try {
      await ctx.db.batch([
        stmt(
          ctx.db,
          "INSERT INTO registered_devices (id, tenant_id, branch_id, terminal_code, name, platform, hardware_fingerprint, app_version, last_seen_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
          id,
          a.tenantId,
          branchId,
          code,
          v.str(b, "name", { max: 60 }),
          v.oneOf(b, "platform", PLATFORMS),
          fingerprint,
          v.str(b, "appVersion", { optional: true }),
          nowIso(),
          nowIso(),
        ),
        auditStmt(ctx, "device.registered", { type: "device", id, after: { branchId, code } }),
      ]);
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("terminal code already in use");
      throw e;
    }
    return json({ deviceId: id, terminalCode: code, licenseToken: await issueLicenseToken(ctx, a.tenantId, id) }, 201);
  });

  /** Owners see every terminal. Staff who run readings see their branches' terminals. */
  r.get("/api/v1/devices", async (_req, ctx) => {
    const a = requireTenant(ctx);
    if (!hasAny(a, "devices.manage", "readings.x")) throw forbidden();
    const f = a.permissions.has("devices.manage") ? { sql: "1=1", params: [] as string[] } : branchFilter(a);
    return json(await all(ctx.db, `SELECT id, branch_id, terminal_code, name, platform, app_version, status, last_seen_at, created_at FROM registered_devices WHERE tenant_id = ? AND ${f.sql} ORDER BY created_at`, a.tenantId, ...f.params));
  });

  /** Called by each device when online: refreshes its offline authorization. */
  r.post("/api/v1/devices/:id/heartbeat", async (req, ctx, p) => {
    const a = requireTenant(ctx);
    if (a.deviceId && a.deviceId !== p.id) throw forbidden("token belongs to another device");
    const dev = await first<{ status: string }>(ctx.db, "SELECT status FROM registered_devices WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!dev) throw notFound("device");
    if (dev.status !== "active") throw forbidden("this device has been revoked");
    const b = await readJson(req);
    await stmt(ctx.db, "UPDATE registered_devices SET last_seen_at = ?, app_version = COALESCE(?, app_version) WHERE id = ?", nowIso(), v.str(b, "appVersion", { optional: true }), p.id).run();
    return json({ licenseToken: await issueLicenseToken(ctx, a.tenantId, p.id), serverTime: nowIso() });
  });

  r.post("/api/v1/devices/:id/revoke", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "devices.manage");
    const res = await ctx.db.batch([
      stmt(ctx.db, "UPDATE registered_devices SET status = 'revoked' WHERE id = ? AND tenant_id = ?", p.id, a.tenantId),
      stmt(ctx.db, "UPDATE sessions SET revoked_at = ? WHERE device_id = ? AND revoked_at IS NULL", nowIso(), p.id),
      auditStmt(ctx, "device.revoked", { type: "device", id: p.id }),
    ]);
    if (!res[0].meta.changes) throw notFound("device");
    return json({ ok: true });
  });
}
