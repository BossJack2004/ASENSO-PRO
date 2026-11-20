/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { all, first, stmt, uuid, nowIso } from "../db.js";
import { badRequest, conflict, forbidden, HttpError, json, notFound, readJson, v, type Router } from "../http.js";
import { hashPassword, randomToken, sha256Hex, timingSafeEqual } from "../crypto.js";
import { auditStmt, loadPermissions, requireTenant, type Ctx } from "../context.js";
import { setting } from "../settings.js";
import { authenticate, issueSession } from "./auth.js";
import { PLATFORMS, issueLicenseToken, registerDevice } from "./licensing.js";
import { pinTaken } from "./org.js";

/** No 0/O, 1/I: the code is also read aloud and typed by hand. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;
/** How long a code on the device's screen can be scanned. */
const PENDING_TTL_MS = 10 * 60_000;
/** How long the device has to collect an approved pairing. */
const CLAIM_TTL_MS = 10 * 60_000;
/** The app asks this often whether someone approved it. */
const POLL_SECONDS = 4;

/** What a device needs to know about its business, sent with the registration and on every full pull. */
const BUSINESS_SQL = `SELECT name, address, tin, business_type, industry, industry_label, vat_registered, vat_rate_bps, sc_pwd_discount_bps, sc_pwd_vat_exempt,
       receipt_header, receipt_footer, enabled_modules, tablet_layout, brand
  FROM businesses WHERE tenant_id = ?`;

const PLATFORM_LABEL: Record<string, string> = { android: "Android device", ios: "iPhone or iPad", windows: "Windows computer", macos: "Mac", linux: "Linux computer", web: "Browser" };

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return [...bytes].map((b) => ALPHABET[b & 31]).join("");
}

/** Accepts "abcd-efgh", "ABCD EFGH" or the bare eight characters. */
function cleanCode(raw: string): string {
  const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== CODE_LENGTH) throw badRequest("the code has 8 letters and numbers");
  return code;
}

const expired = () => new HttpError(410, "pairing_expired", "this code has expired; get a new code on the device");

interface PairingRow {
  id: string;
  code: string;
  secret_hash: string;
  platform: (typeof PLATFORMS)[number];
  device_name: string | null;
  hardware_fingerprint: string;
  app_version: string | null;
  terminal_code: string | null;
  status: "pending" | "approved" | "claimed";
  tenant_id: string | null;
  branch_id: string | null;
  device_id: string | null;
  approved_by: string | null;
  expires_at: string;
  created_at: string;
}

async function pendingByCode(ctx: Ctx, rawCode: string): Promise<PairingRow> {
  const row = await first<PairingRow>(ctx.db, "SELECT * FROM device_pairings WHERE code = ?", cleanCode(rawCode));
  if (!row || row.status !== "pending" || Date.parse(row.expires_at) < Date.now()) {
    throw new HttpError(404, "pairing_not_found", "That code is not valid or has expired. Tap New code on the device and try again.");
  }
  return row;
}

/**
 * Connecting a tablet or computer by QR code:
 *   1. The app (not signed in) asks for a code and shows it as a QR.
 *   2. Someone signed in on the website scans it, picks the branch and approves.
 *   3. The app collects its device registration, license and session.
 * Accounts are only created on the website; the app never asks for an email or password.
 */
export function registerPairingRoutes(r: Router<Ctx>) {
  /** Step 1, from the app. No sign-in: the code is worthless until someone approves it. */
  r.post("/api/v1/device-pairings", async (req, ctx) => {
    const b = await readJson(req);
    const platform = v.oneOf(b, "platform", PLATFORMS);
    const fingerprint = v.str(b, "hardwareFingerprint", { max: 200 });
    const name = v.str(b, "name", { optional: true, max: 60 });
    const appVersion = v.str(b, "appVersion", { optional: true, max: 20 });
    const terminalCode = v.str(b, "terminalCode", { optional: true, max: 8 })?.toUpperCase();

    const id = uuid();
    const secret = randomToken();
    const now = nowIso();
    const expiresAt = new Date(Date.now() + PENDING_TTL_MS).toISOString();
    let code = newCode();
    // 32^8 codes; a clash is close to impossible, but never show two devices the same one.
    for (let i = 0; i < 3 && (await first(ctx.db, "SELECT 1 FROM device_pairings WHERE code = ?", code)); i++) code = newCode();
    await ctx.db.batch([
      stmt(ctx.db, "DELETE FROM device_pairings WHERE expires_at < ?", new Date(Date.now() - 86_400_000).toISOString()),
      stmt(
        ctx.db,
        "INSERT INTO device_pairings (id, code, secret_hash, platform, device_name, hardware_fingerprint, app_version, terminal_code, expires_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
        id,
        code,
        await sha256Hex(secret),
        platform,
        name ?? null,
        fingerprint,
        appVersion ?? null,
        terminalCode ?? null,
        expiresAt,
        now,
      ),
    ]);
    const web = ((await setting(ctx, "app.web_url")) ?? new URL(req.url).origin).replace(/\/+$/, "");
    return json({ pairingId: id, code, secret, expiresAt, pollSeconds: POLL_SECONDS, connectUrl: `${web}/connect?code=${code}` }, 201);
  });

  /** Step 3, from the app: "pending" until approved, then the registration, once. */
  r.post("/api/v1/device-pairings/:id/claim", async (req, ctx, p) => {
    const secret = v.str(await readJson(req), "secret", { max: 200 });
    const row = await first<PairingRow>(ctx.db, "SELECT * FROM device_pairings WHERE id = ?", p.id);
    if (!row || !timingSafeEqual(await sha256Hex(secret), row.secret_hash)) throw notFound("pairing");
    if (row.status === "claimed" || Date.parse(row.expires_at) < Date.now()) throw expired();
    if (row.status === "pending") return json({ status: "pending" });

    const dev = await first<{ terminal_code: string; branch_id: string; status: string }>(ctx.db, "SELECT terminal_code, branch_id, status FROM registered_devices WHERE id = ? AND tenant_id = ?", row.device_id, row.tenant_id);
    if (!dev || dev.status !== "active") throw expired();
    // Single use: whoever holds the secret collects the session exactly once.
    const res = await stmt(ctx.db, "UPDATE device_pairings SET status = 'claimed' WHERE id = ? AND status = 'approved'", row.id).run();
    if (!res.meta.changes) throw expired();

    const licenseToken = await issueLicenseToken(ctx, row.tenant_id!, row.device_id!);
    const tokens = await issueSession(ctx, row.approved_by!, row.tenant_id!, row.device_id!);
    const business = await first(ctx.db, BUSINESS_SQL, row.tenant_id);
    return json({ status: "approved", deviceId: row.device_id, branchId: dev.branch_id, terminalCode: dev.terminal_code, licenseToken, ...tokens, business, serverTime: nowIso() });
  });

  /** Step 2a, from the website: what is about to be connected, before the owner confirms. */
  r.get("/api/v1/device-pairings/by-code/:code", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "devices.manage");
    const row = await pendingByCode(ctx, p.code);
    const me = await first<{ has_pin: number }>(ctx.db, "SELECT (pin_hash IS NOT NULL) AS has_pin FROM users WHERE id = ?", a.userId);
    return json({
      code: row.code,
      platform: row.platform,
      deviceLabel: row.device_name ?? PLATFORM_LABEL[row.platform],
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      // Without a PIN the person approving could not sign in on the device afterwards.
      hasPin: !!me?.has_pin,
    });
  });

  /** Step 2b, from the website: register the device in a branch and let the app collect it. */
  r.post("/api/v1/device-pairings/approve", async (req, ctx) => {
    const a = requireTenant(ctx, "devices.manage");
    const b = await readJson(req);
    const row = await pendingByCode(ctx, v.str(b, "code", { max: 40 }));
    const branchId = v.str(b, "branchId");
    const name = v.str(b, "name", { optional: true, max: 60 }) ?? row.device_name ?? PLATFORM_LABEL[row.platform];
    const pin = v.str(b, "pin", { optional: true, max: 6 });
    if (pin !== undefined && !/^\d{6}$/.test(pin)) throw badRequest("PIN must be 6 digits");
    if (pin && (await pinTaken(ctx, a.tenantId, pin, a.userId))) throw conflict("someone else already uses that PIN; choose another");

    const dev = await registerDevice(ctx, a, {
      branchId,
      fingerprint: row.hardware_fingerprint,
      platform: row.platform,
      name,
      appVersion: row.app_version ?? undefined,
      requestedCode: row.terminal_code ?? undefined,
    });
    const now = nowIso();
    const out = await ctx.db.batch([
      stmt(
        ctx.db,
        "UPDATE device_pairings SET status = 'approved', tenant_id = ?, branch_id = ?, device_id = ?, approved_by = ?, approved_at = ?, expires_at = ? WHERE id = ? AND status = 'pending'",
        a.tenantId,
        dev.branchId,
        dev.deviceId,
        a.userId,
        now,
        new Date(Date.now() + CLAIM_TTL_MS).toISOString(),
        row.id,
      ),
      ...(pin ? [stmt(ctx.db, "UPDATE users SET pin_hash = ?, updated_at = ? WHERE id = ?", await hashPassword(pin), now, a.userId)] : []),
      auditStmt(ctx, "device.paired", { type: "device", id: dev.deviceId, after: { branchId: dev.branchId, code: dev.terminalCode, platform: row.platform } }),
    ]);
    if (!out[0].meta.changes) throw conflict("this code was already used; get a new code on the device");
    return json({ deviceId: dev.deviceId, branchId: dev.branchId, terminalCode: dev.terminalCode, name, reused: dev.reused });
  });

  /**
   * The other way to connect: the owner or manager signs in once on the
   * device itself. Registers the device and returns the same registration the
   * QR flow does. Cashiers cannot do this; their owner connects the device.
   * With several branches and none chosen, answers `choose_branch` first.
   */
  r.post("/api/v1/devices/connect", async (req, ctx) => {
    const b = await readJson(req);
    const { user, totpRequired } = await authenticate(ctx, b);
    if (totpRequired) return json({ status: "totp_required" });
    if (!user.tenant_id) throw forbidden("business account required");
    const a = await loadPermissions(ctx, user.id, user.tenant_id);
    if (!a.permissions.has("devices.manage")) throw forbidden("Only the owner or a manager can connect a device. Ask them to sign in here, or to scan the code from the website.");

    const branches = await all<{ id: string; name: string }>(ctx.db, "SELECT id, name FROM branches WHERE tenant_id = ? AND archived_at IS NULL ORDER BY created_at", user.tenant_id);
    const mine = branches.filter((br) => a.branches === "all" || a.branches.has(br.id));
    if (!mine.length) throw forbidden("this account has no branch assigned");
    let branchId = v.str(b, "branchId", { optional: true });
    if (!branchId && mine.length > 1) return json({ status: "choose_branch", branches: mine });
    branchId ??= mine[0].id;

    const platform = v.oneOf(b, "platform", PLATFORMS);
    const dev = await registerDevice(ctx, a, {
      branchId,
      fingerprint: v.str(b, "hardwareFingerprint", { max: 200 }),
      platform,
      name: v.str(b, "name", { optional: true, max: 60 }) ?? PLATFORM_LABEL[platform],
      appVersion: v.str(b, "appVersion", { optional: true, max: 20 }),
      requestedCode: v.str(b, "terminalCode", { optional: true, max: 8 })?.toUpperCase(),
    });
    const pin = v.str(b, "pin", { optional: true, max: 6 });
    if (pin !== undefined && !/^\d{6}$/.test(pin)) throw badRequest("PIN must be 6 digits");
    if (pin && (await pinTaken(ctx, user.tenant_id, pin, user.id))) throw conflict("someone else already uses that PIN; choose another");
    const now = nowIso();
    await ctx.db.batch([
      ...(pin ? [stmt(ctx.db, "UPDATE users SET pin_hash = ?, updated_at = ? WHERE id = ?", await hashPassword(pin), now, user.id)] : []),
      auditStmt(ctx, "device.connected", { tenantId: user.tenant_id, type: "device", id: dev.deviceId, actorType: "user", after: { branchId: dev.branchId, code: dev.terminalCode, platform } }),
    ]);
    const tokens = await issueSession(ctx, user.id, user.tenant_id, dev.deviceId);
    const business = await first(ctx.db, BUSINESS_SQL, user.tenant_id);
    const me = await first<{ has_pin: number }>(ctx.db, "SELECT (pin_hash IS NOT NULL) AS has_pin FROM users WHERE id = ?", user.id);
    return json({ status: "approved", deviceId: dev.deviceId, branchId: dev.branchId, terminalCode: dev.terminalCode, licenseToken: dev.licenseToken, ...tokens, business, hasPin: !!me?.has_pin, serverTime: now });
  });

  /** A person's own terminal PIN: used to sign in on tablets and to approve refunds. */
  r.put("/api/v1/auth/pin", async (req, ctx) => {
    const a = requireTenant(ctx);
    const pin = v.str(await readJson(req), "pin", { max: 6 });
    if (!/^\d{6}$/.test(pin)) throw badRequest("PIN must be 6 digits");
    if (await pinTaken(ctx, a.tenantId, pin, a.userId)) throw conflict("someone else already uses that PIN; choose another");
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE users SET pin_hash = ?, updated_at = ? WHERE id = ?", await hashPassword(pin), nowIso(), a.userId),
      auditStmt(ctx, "user.pin_changed", { type: "user", id: a.userId }),
    ]);
    return json({ ok: true });
  });
}
