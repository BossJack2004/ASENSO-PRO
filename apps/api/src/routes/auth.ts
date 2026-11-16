/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { SYSTEM_ROLE_PERMISSIONS, PROVIDER_PERMISSIONS, generateLicenseKey, INDUSTRY_BY_ID, MODULE_BY_ID, TOOL_IDS, categoryProfile, isFreelanceIndustry } from "@precodes/core";
import { all, first, stmt, uuid, nowIso, isUniqueViolation } from "../db.js";
import { sendEmail, sendLater } from "../email.js";
import { verifySigned, type GoogleSignup } from "./account.js";
import { badRequest, conflict, forbidden, json, readJson, unauthorized, v, type Router } from "../http.js";
import { hashPassword, verifyPassword, randomToken, sha256Hex, signJwt, encryptSecret, decryptSecret, timingSafeEqual } from "../crypto.js";
import { newTotpSecret, verifyTotp } from "../totp.js";
import { auditStmt, requireAuth, type Ctx } from "../context.js";
import { checkLoginPlace, slugIfFree } from "./business-link.js";
import { notifyAdmin } from "../notify.js";
import { isBootstrapDisabledInDb, logSecurityEvent } from "../security-center.js";
import { addStarterItems } from "./catalog.js";

const ACCESS_TTL_S = 15 * 60;
const REFRESH_TTL_MS = 30 * 86_400_000;
const MAX_FAILED = 5;
const LOCK_MS = 15 * 60_000;

const BUSINESS_TYPES = ["grocery", "cafe", "restaurant", "retail", "fast_food", "salon", "hotel", "pharmacy", "other"] as const;
const DEPLOYMENT_MODES = ["standalone_tablet", "tablet_with_printer", "desktop", "multi_terminal", "multi_branch"] as const;

/** Industry modules turned on by default for each business type (PRD section 15). */
const DEFAULT_MODULES: Record<string, string[]> = {
  grocery: ["barcode", "bulk_pricing", "purchasing"],
  cafe: ["variants", "modifiers", "recipes", "order_queue", "kitchen_tickets"],
  restaurant: ["tables", "kitchen_tickets", "modifiers", "split_bill"],
  retail: ["barcode", "variants", "transfers"],
  fast_food: ["combos", "kitchen_tickets", "pickup_numbers"],
  salon: ["appointments"],
  hotel: ["rooms"],
  pharmacy: ["batches", "expiry"],
  other: [],
};

export async function issueSession(ctx: Ctx, userId: string, tenantId: string | null, deviceId?: string) {
  const sid = uuid();
  const refresh = randomToken();
  const now = nowIso();
  await stmt(
    ctx.db,
    "INSERT INTO sessions (id, user_id, tenant_id, device_id, refresh_hash, expires_at, created_at, last_used_at) VALUES (?,?,?,?,?,?,?,?)",
    sid,
    userId,
    tenantId,
    deviceId ?? null,
    await sha256Hex(refresh),
    new Date(Date.now() + REFRESH_TTL_MS).toISOString(),
    now,
    now,
  ).run();
  const accessToken = await signJwt(
    { sub: userId, tid: tenantId, sid, dev: deviceId, exp: Math.floor(Date.now() / 1000) + ACCESS_TTL_S },
    ctx.env.JWT_SECRET,
  );
  return { accessToken, refreshToken: `${sid}.${refresh}`, expiresIn: ACCESS_TTL_S };
}

/** Creates the three system roles for a new tenant and returns their IDs. */
export function systemRoleStatements(ctx: Ctx, tenantId: string) {
  const now = nowIso();
  const ids = { owner: uuid(), branch_manager: uuid(), cashier: uuid() };
  const names = { owner: "Owner", branch_manager: "Branch Manager", cashier: "Cashier" };
  const stmts = [];
  for (const role of ["owner", "branch_manager", "cashier"] as const) {
    stmts.push(stmt(ctx.db, "INSERT INTO roles (id, tenant_id, name, system_role, created_at) VALUES (?,?,?,?,?)", ids[role], tenantId, names[role], role, now));
    for (const p of SYSTEM_ROLE_PERMISSIONS[role]) {
      stmts.push(stmt(ctx.db, "INSERT INTO role_permissions (role_id, permission_code) VALUES (?,?)", ids[role], p));
    }
  }
  return { ids, stmts };
}

export interface LoginUser {
  id: string;
  tenant_id: string | null;
  status: string;
  totp_secret_enc: string | null;
}

/**
 * Checks an email, password and (when the account has 2FA) authenticator
 * code, with the same lockout and security logging for every way of signing
 * in: the website, a tablet or computer app, and QR device connection.
 * `totpRequired` is true when the account has 2FA and no code was sent.
 */
export async function authenticate(ctx: Ctx, b: Record<string, unknown>): Promise<{ user: LoginUser; totpRequired: boolean }> {
  const email = v.email(b, "email");
  const password = v.str(b, "password", { max: 200 });
  const user = await first<{ id: string; tenant_id: string | null; password_hash: string; status: string; failed_logins: number; locked_until: string | null; totp_secret_enc: string | null }>(
    ctx.db,
    "SELECT id, tenant_id, password_hash, status, failed_logins, locked_until, totp_secret_enc FROM users WHERE email = ?",
    email,
  );
  if (!user) {
    await hashPassword(password); // same work as a real check, so timing does not reveal which emails exist
    throw unauthorized("email or password is incorrect");
  }
  if (user.locked_until && Date.parse(user.locked_until) > Date.now()) throw unauthorized("too many failed attempts; try again in 15 minutes");
  if (!(await verifyPassword(password, user.password_hash))) {
    const fails = user.failed_logins + 1;
    await stmt(ctx.db, "UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?", fails >= MAX_FAILED ? 0 : fails, fails >= MAX_FAILED ? new Date(Date.now() + LOCK_MS).toISOString() : null, user.id).run();
    if (fails >= MAX_FAILED) {
      await logSecurityEvent(ctx, {
        kind: "brute_force_lockout",
        severity: user.tenant_id ? "high" : "critical",
        ip: ctx.ip,
        method: "POST",
        path: "/api/v1/auth/login",
        targetEmail: email,
        userId: user.id,
        tenantId: user.tenant_id,
        summary: `Account ${email} locked for 15 minutes after ${MAX_FAILED} wrong password attempts`,
        detail: { attempts: fails, accountType: user.tenant_id ? "tenant" : "provider_admin" },
      });
    }
    throw unauthorized("email or password is incorrect");
  }
  if (user.status !== "active") throw unauthorized("account is disabled");

  if (user.totp_secret_enc) {
    const code = v.str(b, "totpCode", { optional: true });
    if (!code) return { user, totpRequired: true };
    const [ct, iv] = user.totp_secret_enc.split(":");
    if (!(await verifyTotp(await decryptSecret(ct, iv, ctx.env.CREDENTIALS_KEY), code))) {
      const fails = user.failed_logins + 1;
      await stmt(ctx.db, "UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?", fails >= MAX_FAILED ? 0 : fails, fails >= MAX_FAILED ? new Date(Date.now() + LOCK_MS).toISOString() : null, user.id).run();
      await logSecurityEvent(ctx, {
        kind: "totp_brute_force",
        severity: user.tenant_id ? "high" : "critical",
        ip: ctx.ip,
        method: "POST",
        path: "/api/v1/auth/login",
        targetEmail: email,
        userId: user.id,
        tenantId: user.tenant_id,
        summary: fails >= MAX_FAILED
          ? `Account ${email} locked after ${MAX_FAILED} wrong 2FA codes`
          : `Wrong 2FA code submitted for ${email} (attempt ${fails} of ${MAX_FAILED})`,
        detail: { attempts: fails, locked: fails >= MAX_FAILED, accountType: user.tenant_id ? "tenant" : "provider_admin" },
      });
      throw unauthorized("authenticator code is incorrect");
    }
  }
  await stmt(ctx.db, "UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?", user.id).run();
  return { user, totpRequired: false };
}

export function registerAuthRoutes(r: Router<Ctx>) {
  /**
   * Onboarding steps 1-7 in one call: business, tenant, owner, first branch,
   * license (or trial), business type and deployment preset. Products,
   * payment methods and receipt settings are configured afterwards.
   */
  r.post("/api/v1/auth/register", async (req, ctx) => {
    const b = await readJson(req);
    // Sign-up after "Continue with Google" carries a signed token instead of a password.
    const google = typeof b.googleToken === "string" ? await verifySigned<GoogleSignup>(ctx, b.googleToken) : null;
    if (b.googleToken && !google) throw badRequest("Google sign-up expired; choose Continue with Google again");
    const email = google ? google.email : v.email(b, "email");
    const password = google ? (v.str(b, "password", { optional: true, min: 8, max: 200 }) ?? randomToken(24)) : v.str(b, "password", { min: 8, max: 200 });
    // New sign-ups send industry (one of INDUSTRIES); older clients send businessType only.
    const industryId = v.str(b, "industry", { optional: true, max: 40 });
    const industry = industryId ? INDUSTRY_BY_ID[industryId] : undefined;
    if (industryId && !industry) throw badRequest("industry is not one of the listed kinds of business");
    const industryLabel = industry?.id === "custom" ? v.str(b, "industryLabel", { min: 2, max: 60 }) : null;
    const businessType = industry ? industry.base : v.oneOf(b, "businessType", BUSINESS_TYPES);
    const isFreelance = isFreelanceIndustry(industry?.id);
    const profile = categoryProfile(industry?.id, businessType);
    const deploymentMode = v.oneOf(b, "deploymentMode", DEPLOYMENT_MODES, { optional: true }) ?? "standalone_tablet";
    const licenseKey = v.str(b, "licenseKey", { optional: true });
    const vatRegistered = "vatRegistered" in b ? v.bool(b, "vatRegistered", true) : !isFreelance;
    const explicitRegime = v.oneOf(b, "taxRegime", ["graduated", "eight_percent", "corporate"] as const, { optional: true });
    const taxRegime = explicitRegime ?? (!vatRegistered ? profile.defaultTaxRegime : "graduated");
    const website = v.str(b, "website", { optional: true, max: 200 });
    if (website && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(website)) throw badRequest("website must start with http:// or https://");

    if (await first(ctx.db, "SELECT id FROM users WHERE email = ?", email)) throw conflict("an account with this email already exists");

    let license: { id: string; plan_id: string; status: string; max_branches: number; max_terminals: number; max_users: number } | null;
    let plan: { id: string; billing_period: string; trial_days: number } | null;
    if (licenseKey) {
      license = await first(ctx.db, "SELECT id, plan_id, status, max_branches, max_terminals, max_users FROM license_keys WHERE license_key = ?", licenseKey);
      if (!license) throw badRequest("license key not found");
      if (license.status !== "unused") throw conflict("this license key has already been used");
      plan = await first(ctx.db, "SELECT id, billing_period, trial_days FROM subscription_plans WHERE id = ?", license.plan_id);
    } else {
      plan = await first(ctx.db, "SELECT id, billing_period, trial_days FROM subscription_plans WHERE code = 'trial' AND active = 1");
      if (!plan) throw badRequest("a license key is required");
      license = null;
    }

    const now = nowIso();
    const tenantId = uuid();
    const userId = uuid();
    const branchId = uuid();
    const periodDays = plan!.billing_period === "trial" ? plan!.trial_days : plan!.billing_period === "yearly" ? 365 : 30;
    const expires = new Date(Date.now() + periodDays * 86_400_000).toISOString();
    const roles = systemRoleStatements(ctx, tenantId);

    // The staff login link: the owner's pick from sign-up, or one made from the business name.
    const slug = await slugIfFree(ctx, v.str(b, "slug", { optional: true, max: 40 }), v.str(b, "businessName", { max: 120 }));
    const stmts = [
      stmt(ctx.db, "INSERT INTO tenants (id, status, created_at) VALUES (?, 'active', ?)", tenantId, now),
      stmt(
        ctx.db,
        `INSERT INTO businesses (id, tenant_id, name, owner_name, email, contact_number, address, business_type, timezone, tin,
           vat_registered, receipt_header, receipt_footer, deployment_mode, enabled_modules, onboarding_step, website, industry, industry_label, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        uuid(),
        tenantId,
        v.str(b, "businessName", { max: 120 }),
        v.str(b, "ownerName", { max: 120 }),
        email,
        v.str(b, "contactNumber", { optional: true, max: 30 }) ?? "",
        v.str(b, "address", { optional: true, max: 300 }) ?? "",
        businessType,
        v.str(b, "timezone", { optional: true }) ?? "Asia/Manila",
        v.str(b, "tin", { optional: true, max: 20 }),
        vatRegistered,
        v.str(b, "receiptHeader", { optional: true }),
        v.str(b, "receiptFooter", { optional: true }),
        deploymentMode,
        JSON.stringify(industry?.modules ?? DEFAULT_MODULES[businessType] ?? []),
        8,
        website ?? null,
        industry?.id ?? (businessType === "other" ? null : businessType),
        industryLabel,
        now,
        now,
      ),
      stmt(ctx.db, "INSERT INTO users (id, tenant_id, email, full_name, password_hash, google_sub, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)", userId, tenantId, email, v.str(b, "ownerName"), await hashPassword(password), google?.sub ?? null, now, now),
      ...roles.stmts,
      stmt(ctx.db, "INSERT INTO user_roles (user_id, role_id) VALUES (?,?)", userId, roles.ids.owner),
      stmt(ctx.db, "INSERT INTO branches (id, tenant_id, code, name, address, created_at) VALUES (?,?,?,?,?,?)", branchId, tenantId, "MAIN", v.str(b, "branchName", { optional: true }) ?? (isFreelance ? "Main Workspace" : "Main Branch"), v.str(b, "address", { optional: true, max: 300 }) ?? "", now),
    ];

    let licenseId: string;
    if (license) {
      licenseId = license.id;
      // status = 'unused' in WHERE makes a concurrent second activation change 0 rows.
      stmts.push(stmt(ctx.db, "UPDATE license_keys SET tenant_id = ?, status = 'active', activated_at = ?, expires_at = COALESCE(expires_at, ?), updated_at = ? WHERE id = ? AND status = 'unused'", tenantId, now, expires, now, license.id));
    } else {
      licenseId = uuid();
      const p = await first<{ max_branches: number; max_terminals: number; max_users: number }>(ctx.db, "SELECT max_branches, max_terminals, max_users FROM subscription_plans WHERE id = ?", plan!.id);
      const features = (await all<{ feature: string }>(ctx.db, "SELECT feature FROM subscription_features WHERE plan_id = ?", plan!.id)).map((f) => f.feature);
      stmts.push(
        stmt(ctx.db, `INSERT INTO license_keys (id, license_key, tenant_id, plan_id, status, max_branches, max_terminals, max_users, features, activated_at, expires_at, created_at, updated_at)
                      VALUES (?,?,?,?, 'active', ?,?,?,?,?,?,?,?)`, licenseId, generateLicenseKey(), tenantId, plan!.id, p!.max_branches, p!.max_terminals, p!.max_users, JSON.stringify(features), now, expires, now, now),
      );
    }
    stmts.push(
      stmt(ctx.db, "INSERT INTO subscriptions (id, tenant_id, plan_id, license_id, status, current_period_start, current_period_end, created_at) VALUES (?,?,?,?,?,?,?,?)", uuid(), tenantId, plan!.id, licenseId, plan!.billing_period === "trial" ? "trial" : "active", now, expires, now),
      auditStmt(ctx, "business.registered", { tenantId, type: "tenant", id: tenantId, actorType: "system" }),
    );

    try {
      stmts.push(stmt(ctx.db, "UPDATE businesses SET slug = ? WHERE tenant_id = ?", slug, tenantId));
      // "Build my own" and the setup questions. Chosen features replace the business type's defaults.
      const chosen = Array.isArray(b.modules) ? (b.modules as unknown[]).filter((m): m is string => typeof m === "string" && !!MODULE_BY_ID[m]) : null;
      const tools = Array.isArray(b.tools) ? (b.tools as unknown[]).filter((m): m is string => typeof m === "string") : (isFreelance ? profile.defaultTools : null);
      const tabs = Array.isArray(b.tabs) ? (b.tabs as unknown[]).filter((t): t is string => typeof t === "string").slice(0, 12) : null;
      const setup = b.setup && typeof b.setup === "object" ? JSON.stringify(b.setup).slice(0, 4000) : null;
      stmts.push(stmt(ctx.db, "UPDATE businesses SET setup_answers = ?, enabled_modules = COALESCE(?, enabled_modules), hidden_tools = ?, tablet_layout = COALESCE(?, tablet_layout), tax_regime = ? WHERE tenant_id = ?", setup, chosen ? JSON.stringify(chosen) : null, tools ? JSON.stringify(TOOL_IDS.filter((t) => !tools.includes(t))) : null, tabs?.length ? JSON.stringify(tabs) : null, taxRegime, tenantId));
      const results = await ctx.db.batch(stmts);
      if (license) {
        const upd = results[results.length - 3];
        if ((upd.meta.changes ?? 0) === 0) throw conflict("this license key has already been used");
      }
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("an account with this email already exists");
      throw e;
    }
    // Optional sample items for the chosen kind of business. A failure here never blocks sign-up.
    if (b.starterCatalog === true) await addStarterItems(ctx, tenantId).catch(() => undefined);
    const tokens = await issueSession(ctx, userId, tenantId);
    if (plan!.billing_period === "trial") {
      await sendLater(ctx, sendEmail(ctx, { to: email, toName: v.str(b, "ownerName"), tenantId, template: "welcome", data: { name: v.str(b, "ownerName").split(" ")[0], business: v.str(b, "businessName"), trialEnds: expires.slice(0, 10) } }));
    }
    await sendLater(ctx, notifyAdmin(ctx, "new sign-up", `New business: ${v.str(b, "businessName", { max: 120 })}, ${b.ownerName ?? ""} (${b.email ?? "Google"}). Trial started.`));
    return json({ tenantId, userId, branchId, slug, ...tokens }, 201);
  });

  r.post("/api/v1/auth/login", async (req, ctx) => {
    const b = await readJson(req);
    const deviceId = v.str(b, "deviceId", { optional: true });
    const { user, totpRequired } = await authenticate(ctx, b);
    if (totpRequired) return json({ error: { code: "totp_required", message: "enter the 6-digit code from your authenticator app" } }, 401);
    // Staff use their business's link. Tablets and desktop apps sign in with a device instead.
    if (!deviceId) await checkLoginPlace(ctx, user, v.str(b, "business", { optional: true, max: 60 })?.toLowerCase() ?? null);
    if (!user.totp_secret_enc && !user.tenant_id) {
      // Provider staff must have 2FA. They may sign in only to set it up.
      const tokens = await issueSession(ctx, user.id, null);
      return json({ ...tokens, mustEnroll2fa: true });
    }
    if (deviceId) {
      const dev = await first(ctx.db, "SELECT id FROM registered_devices WHERE id = ? AND tenant_id = ? AND status = 'active'", deviceId, user.tenant_id);
      if (!dev) throw forbidden("this device is not registered or has been revoked");
    }
    return json(await issueSession(ctx, user.id, user.tenant_id, deviceId));
  });

  // Refresh tokens rotate: each one works once. Reusing an old one ends the session.
  r.post("/api/v1/auth/refresh", async (req, ctx) => {
    const b = await readJson(req);
    const [sid, secret] = v.str(b, "refreshToken", { max: 200 }).split(".");
    const s = await first<{ user_id: string; tenant_id: string | null; device_id: string | null; refresh_hash: string; expires_at: string; revoked_at: string | null }>(
      ctx.db,
      "SELECT user_id, tenant_id, device_id, refresh_hash, expires_at, revoked_at FROM sessions WHERE id = ?",
      sid,
    );
    if (!s || s.revoked_at || Date.parse(s.expires_at) < Date.now()) throw unauthorized("session has ended");
    if (!timingSafeEqual(await sha256Hex(secret ?? ""), s.refresh_hash)) {
      await stmt(ctx.db, "UPDATE sessions SET revoked_at = ? WHERE id = ?", nowIso(), sid).run();
      await logSecurityEvent(ctx, {
        kind: "token_reuse_attempt",
        severity: "critical",
        ip: ctx.ip,
        method: "POST",
        path: "/api/v1/auth/refresh",
        userId: s.user_id,
        tenantId: s.tenant_id,
        summary: "Single-use refresh token was replayed; session immediately revoked",
        detail: { sessionId: sid },
      });
      throw unauthorized("refresh token was already used; please sign in again");
    }
    const u = await first<{ status: string }>(ctx.db, "SELECT status FROM users WHERE id = ?", s.user_id);
    if (!u || u.status !== "active") {
      await stmt(ctx.db, "UPDATE sessions SET revoked_at = ? WHERE id = ?", nowIso(), sid).run();
      throw unauthorized("account is disabled");
    }
    await stmt(ctx.db, "UPDATE sessions SET revoked_at = ? WHERE id = ?", nowIso(), sid).run();
    return json(await issueSession(ctx, s.user_id, s.tenant_id, s.device_id ?? undefined));
  });

  r.post("/api/v1/auth/logout", async (req, ctx) => {
    if (ctx.auth) {
      await stmt(ctx.db, "UPDATE sessions SET revoked_at = ? WHERE id = ?", nowIso(), ctx.auth.sessionId).run();
      return json({ ok: true });
    }
    const b = await readJson(req);
    const rt = v.str(b, "refreshToken", { optional: true, max: 200 });
    if (rt) {
      const [sid, secret] = rt.split(".");
      const s = sid ? await first<{ refresh_hash: string }>(ctx.db, "SELECT refresh_hash FROM sessions WHERE id = ? AND revoked_at IS NULL", sid) : null;
      if (s && secret && timingSafeEqual(await sha256Hex(secret), s.refresh_hash)) {
        await stmt(ctx.db, "UPDATE sessions SET revoked_at = ? WHERE id = ?", nowIso(), sid).run();
      }
      return json({ ok: true });
    }
    const a = requireAuth(ctx);
    await stmt(ctx.db, "UPDATE sessions SET revoked_at = ? WHERE id = ?", nowIso(), a.sessionId).run();
    return json({ ok: true });
  });

  r.get("/api/v1/auth/me", async (_req, ctx) => {
    const a = requireAuth(ctx);
    const user = await first(ctx.db, "SELECT id, tenant_id, email, full_name, (totp_secret_enc IS NOT NULL) AS has_2fa, (pin_hash IS NOT NULL) AS has_pin, must_change_password FROM users WHERE id = ?", a.userId);
    return json({ user, mustChangePassword: !!(user as any)?.must_change_password, permissions: [...a.permissions].sort(), isOwner: a.isOwner, branches: a.branches === "all" ? "all" : [...a.branches] });
  });

  r.post("/api/v1/auth/2fa/setup", async (_req, ctx) => {
    const a = requireAuth(ctx);
    const secret = newTotpSecret();
    const { ciphertext, iv } = await encryptSecret(secret, ctx.env.CREDENTIALS_KEY);
    // The encrypted secret goes back to the client as `pending` and is saved
    // only after /2fa/enable proves the user's app produces matching codes.
    const user = await first<{ email: string }>(ctx.db, "SELECT email FROM users WHERE id = ?", a.userId);
    return json({ secret, pending: `${ciphertext}:${iv}`, otpauth: `otpauth://totp/AsensoPro:${encodeURIComponent(user!.email)}?secret=${secret}&issuer=AsensoPro` });
  });

  r.post("/api/v1/auth/2fa/enable", async (req, ctx) => {
    const a = requireAuth(ctx);
    const b = await readJson(req);
    const pending = v.str(b, "pending", { max: 500 });
    const [ct, iv] = pending.split(":");
    let secret: string;
    try {
      secret = await decryptSecret(ct, iv, ctx.env.CREDENTIALS_KEY);
    } catch {
      throw badRequest("pending secret is invalid");
    }
    if (!(await verifyTotp(secret, v.str(b, "code")))) throw badRequest("code does not match; check your phone's clock");
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE users SET totp_secret_enc = ?, updated_at = ? WHERE id = ?", pending, nowIso(), a.userId),
      auditStmt(ctx, "user.2fa_enabled", { type: "user", id: a.userId }),
    ]);
    return json({ ok: true });
  });

  /** One-time creation of the first Precodes provider admin. Disabled unless ALLOW_PROVIDER_BOOTSTRAP=1. */
  r.post("/api/v1/auth/provider-bootstrap", async (req, ctx) => {
    if (ctx.env.ALLOW_PROVIDER_BOOTSTRAP !== "1" || (await isBootstrapDisabledInDb(ctx.db))) {
      throw forbidden("bootstrap is disabled");
    }
    if (await first(ctx.db, "SELECT id FROM users WHERE tenant_id IS NULL")) throw conflict("a provider admin already exists");
    const b = await readJson(req);
    const now = nowIso();
    const userId = uuid();
    const roleId = uuid();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO users (id, tenant_id, email, full_name, password_hash, created_at, updated_at) VALUES (?,NULL,?,?,?,?,?)", userId, v.email(b, "email"), v.str(b, "fullName"), await hashPassword(v.str(b, "password", { min: 12 })), now, now),
      stmt(ctx.db, "INSERT INTO roles (id, tenant_id, name, system_role, created_at) VALUES (?,NULL,'Provider Admin','provider_admin',?)", roleId, now),
      ...PROVIDER_PERMISSIONS.map((p) => stmt(ctx.db, "INSERT INTO role_permissions (role_id, permission_code) VALUES (?,?)", roleId, p)),
      stmt(ctx.db, "INSERT INTO user_roles (user_id, role_id) VALUES (?,?)", userId, roleId),
      auditStmt(ctx, "provider.bootstrap", { tenantId: null, type: "user", id: userId, actorType: "system" }),
    ]);
    return json({ userId }, 201);
  });
}
