/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { importLicenseKeys, signLicense, type LicensePayload, type LicenseStatus } from "@precodes/core";
import { all, first, stmt, uuid, nowIso, isUniqueViolation } from "../db.js";
import { conflict, forbidden, HttpError, json, notFound, readJson, v, type Router } from "../http.js";
import type { D1PreparedStatement } from "../db.js";
import { sendEmail, sendLater } from "../email.js";
import { planLimit } from "./plans.js";
import { assertBranch, auditStmt, branchFilter, hasAny, requireTenant, type Auth, type Ctx } from "../context.js";

/** businesses.onboarding_step at or above this means the owner hid the setup checklist. */
const ONBOARDING_DISMISSED_STEP = 99;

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

let cachedKey: { raw: string; key: CryptoKey } | undefined;
async function licenseSigningKey(ctx: Ctx): Promise<CryptoKey> {
  const raw = ctx.env.LICENSE_PRIVATE_JWK?.trim();
  if (!raw) throw new HttpError(500, "license_key_config", "server license signing key is not configured");
  if (cachedKey?.raw === raw) return cachedKey.key;
  let parsed: JsonWebKey;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, "")) as JsonWebKey;
  } catch {
    throw new HttpError(500, "license_key_config", "server license signing key is malformed JSON");
  }
  const { privateKey } = await importLicenseKeys(parsed);
  if (!privateKey) throw new HttpError(500, "license_key_config", "server license signing key could not be imported");
  cachedKey = { raw, key: privateKey };
  return privateKey;
}

async function buildSignedLicense(ctx: Ctx, lic: LicenseRow, tenantId: string, deviceId: string): Promise<{ token: string; issuedAt: string }> {
  const issuedAt = nowIso();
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
    issuedAt,
    expiresAt: lic.expires_at,
    offlineGraceDays: lic.offline_grace_days,
    renewalGraceDays: lic.renewal_grace_days,
  };
  const token = await signLicense(payload, await licenseSigningKey(ctx));
  return { token, issuedAt };
}

function upsertLicenseDeviceStmt(ctx: Ctx, licenseId: string, deviceId: string, issuedAt: string): D1PreparedStatement {
  return stmt(
    ctx.db,
    "INSERT INTO license_devices (license_id, device_id, last_token_issued_at) VALUES (?,?,?) ON CONFLICT (license_id, device_id) DO UPDATE SET last_token_issued_at = excluded.last_token_issued_at",
    licenseId,
    deviceId,
    issuedAt,
  );
}

export async function issueLicenseToken(ctx: Ctx, tenantId: string, deviceId: string): Promise<string> {
  const lic = await currentLicense(ctx, tenantId);
  const { token, issuedAt } = await buildSignedLicense(ctx, lic, tenantId, deviceId);
  await upsertLicenseDeviceStmt(ctx, lic.id, deviceId, issuedAt).run();
  return token;
}

export const PLATFORMS = ["android", "ios", "windows", "macos", "linux", "web"] as const;

export interface DeviceRequest {
  branchId: string;
  fingerprint: string;
  platform: (typeof PLATFORMS)[number];
  name: string;
  appVersion?: string;
  /** A device that issued receipts offline asks to keep its receipt prefix. */
  requestedCode?: string;
}

export interface DeviceResult {
  deviceId: string;
  /** The branch the terminal belongs to. A device registered before keeps its branch. */
  branchId: string;
  terminalCode: string;
  licenseToken: string;
  reused: boolean;
}

/**
 * Registers a POS terminal for the caller's business, or returns the existing
 * registration when this device (same fingerprint) is already active. Used by
 * POST /devices and by QR pairing.
 */
export async function registerDevice(ctx: Ctx, a: Auth & { tenantId: string }, d: DeviceRequest): Promise<DeviceResult> {
  const { branchId, fingerprint, platform, name, appVersion, requestedCode } = d;
  await assertBranch(ctx, a, branchId);

  const existing = await first<{ id: string; branch_id: string; terminal_code: string }>(
    ctx.db,
    "SELECT id, branch_id, terminal_code FROM registered_devices WHERE tenant_id = ? AND hardware_fingerprint = ? AND status = 'active'",
    a.tenantId,
    fingerprint,
  );
  if (existing) {
    return { deviceId: existing.id, branchId: existing.branch_id, terminalCode: existing.terminal_code, licenseToken: await issueLicenseToken(ctx, a.tenantId, existing.id), reused: true };
  }

  // Reclaim an unused web terminal in the same branch when browser localStorage was cleared or never saved.
  if (platform === "web" && !requestedCode) {
    const unusedWeb = await first<{ id: string; terminal_code: string }>(
      ctx.db,
      `SELECT d.id, d.terminal_code FROM registered_devices d
        WHERE d.tenant_id = ? AND d.branch_id = ? AND d.platform = 'web' AND d.status = 'active'
          AND NOT EXISTS (SELECT 1 FROM sales s WHERE s.device_id = d.id)
        ORDER BY d.created_at ASC LIMIT 1`,
      a.tenantId,
      branchId,
    );
    if (unusedWeb) {
      const lic = await currentLicense(ctx, a.tenantId);
      if (lic.status !== "active") throw forbidden(`license is ${lic.status}`);
      const { token, issuedAt } = await buildSignedLicense(ctx, lic, a.tenantId, unusedWeb.id);
      await ctx.db.batch([
        stmt(ctx.db, "UPDATE registered_devices SET hardware_fingerprint = ?, name = ?, last_seen_at = ? WHERE id = ?", fingerprint, name, issuedAt, unusedWeb.id),
        upsertLicenseDeviceStmt(ctx, lic.id, unusedWeb.id, issuedAt),
      ]);
      return { deviceId: unusedWeb.id, branchId, terminalCode: unusedWeb.terminal_code, licenseToken: token, reused: true };
    }
  }

  const lic = await currentLicense(ctx, a.tenantId);
  if (lic.status !== "active") throw forbidden(`license is ${lic.status}`);
  const n = await first<{ n: number }>(ctx.db, "SELECT COUNT(*) AS n FROM registered_devices WHERE tenant_id = ? AND status = 'active'", a.tenantId);
  if (n!.n >= lic.max_terminals) await planLimit(ctx, a.tenantId, "devices", lic.max_terminals);

  const id = uuid();
  let code = requestedCode;
  if (!code) {
    // Revoked terminals keep their code (their receipts carry it), so take the first free number.
    const taken = new Set((await all<{ terminal_code: string }>(ctx.db, "SELECT terminal_code FROM registered_devices WHERE tenant_id = ?", a.tenantId)).map((x) => x.terminal_code));
    let i = n!.n + 1;
    while (taken.has(`T${String(i).padStart(2, "0")}`)) i++;
    code = `T${String(i).padStart(2, "0")}`;
  }
  // Sign before writing to D1 so a key error can never leave an orphaned device row.
  const { token, issuedAt } = await buildSignedLicense(ctx, lic, a.tenantId, id);
  try {
    await ctx.db.batch([
      stmt(
        ctx.db,
        "INSERT INTO registered_devices (id, tenant_id, branch_id, terminal_code, name, platform, hardware_fingerprint, app_version, last_seen_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
        id,
        a.tenantId,
        branchId,
        code,
        name,
        platform,
        fingerprint,
        appVersion,
        issuedAt,
        issuedAt,
      ),
      upsertLicenseDeviceStmt(ctx, lic.id, id, issuedAt),
      auditStmt(ctx, "device.registered", { type: "device", id, after: { branchId, code } }),
    ]);
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("terminal code already in use");
    throw e;
  }
  return { deviceId: id, branchId, terminalCode: code, licenseToken: token, reused: false };
}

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
              (SELECT COUNT(*) FROM users WHERE tenant_id = ?1 AND status = 'active' AND pin_hash IS NOT NULL) AS pins,
              (SELECT COUNT(*) FROM sales WHERE tenant_id = ?1) AS sales,
              (SELECT COUNT(*) FROM price_history WHERE tenant_id = ?1) AS prices,
              (SELECT COUNT(*) FROM product_batches WHERE tenant_id = ?1) AS batches,
              (SELECT COUNT(*) FROM quotations WHERE tenant_id = ?1) AS quotes,
              (SELECT COUNT(*) FROM job_orders WHERE tenant_id = ?1) AS jobs,
              (SELECT COUNT(*) FROM membership_plans WHERE tenant_id = ?1) AS plans,
              (SELECT COUNT(*) FROM container_types WHERE tenant_id = ?1) AS deposits,
              (SELECT COUNT(*) FROM kitchen_tickets WHERE tenant_id = ?1) AS kitchen,
              (SELECT COUNT(*) FROM appointments WHERE tenant_id = ?1) AS appointments,
              (SELECT COUNT(*) FROM businesses WHERE tenant_id = ?1 AND COALESCE(TRIM(tin), '') <> '') AS tin,
              (SELECT COUNT(*) FROM businesses WHERE tenant_id = ?1 AND COALESCE(TRIM(receipt_header), '') <> '') AS receipt,
              (SELECT onboarding_step FROM businesses WHERE tenant_id = ?1) AS step`,
      a.tenantId,
    );
    const trial = lic.plan_code === "trial";
    const endsAt = Date.parse(lic.expires_at) + lic.renewal_grace_days * 86_400_000;
    return json({
      plan: lic.plan_code,
      maxTerminals: lic.max_terminals,
      trial,
      status: lic.status,
      expiresAt: lic.expires_at,
      daysLeft: Math.max(0, Math.ceil((endsAt - Date.now()) / 86_400_000)),
      locked: lic.status !== "active" || endsAt < Date.now(),
      counts: c,
      /** The owner hid the setup checklist (stored as onboarding_step >= 99). */
      checklistDismissed: Number(c?.step ?? 0) >= ONBOARDING_DISMISSED_STEP,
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
    const out = await registerDevice(ctx, a, {
      branchId: v.str(b, "branchId"),
      fingerprint: v.str(b, "hardwareFingerprint", { max: 200 }),
      platform: v.oneOf(b, "platform", PLATFORMS),
      name: v.str(b, "name", { max: 60 }),
      appVersion: v.str(b, "appVersion", { optional: true }),
      requestedCode: v.str(b, "terminalCode", { optional: true, max: 8 })?.toUpperCase(),
    });
    const body = { deviceId: out.deviceId, terminalCode: out.terminalCode, licenseToken: out.licenseToken };
    return out.reused ? json({ ...body, reused: true }) : json(body, 201);
  });

  /** Owners see every terminal. Staff who sell, operate shifts, or run readings see their branches' terminals. */
  r.get("/api/v1/devices", async (_req, ctx) => {
    const a = requireTenant(ctx);
    if (!hasAny(a, "devices.manage", "readings.x", "pos.sell", "shifts.operate")) throw forbidden();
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
