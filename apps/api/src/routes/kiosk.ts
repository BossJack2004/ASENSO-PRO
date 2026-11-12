/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * "My work" on a shared tablet or desktop app.
 *
 * The device is signed in as the business, not as one person. A staff member
 * proves who they are with their PIN on every call, and the request then runs
 * through the same /me routes the website uses, as that staff member. Only the
 * self-service /me routes are reachable this way.
 */
import { verifyPassword } from "../crypto.js";
import { all, first, stmt } from "../db.js";
import { badRequest, forbidden, readJson, unauthorized, v, type Router } from "../http.js";
import { requireTenant, type Auth, type Ctx } from "../context.js";
import type { Dispatch } from "./sync.js";
import { logSecurityEvent } from "../security-center.js";

const MAX_PIN_FAILED = 5;
const PIN_LOCK_MS = 15 * 60_000;

const ALLOWED: [string, RegExp][] = [
  ["GET", /^\/api\/v1\/me\/work(\?.*)?$/],
  ["POST", /^\/api\/v1\/me\/leave$/],
  ["POST", /^\/api\/v1\/me\/leave\/[\w-]+\/cancel$/],
  ["POST", /^\/api\/v1\/me\/cash-advance$/],
  ["GET", /^\/api\/v1\/me\/payslips\/[\w-]+$/],
];

async function staffAuth(ctx: Ctx, device: Auth & { tenantId: string }, userId: string, pin: string): Promise<Auth> {
  const u = await first<{ pin_hash: string | null; status: string; failed_logins: number; locked_until: string | null }>(
    ctx.db,
    "SELECT pin_hash, status, failed_logins, locked_until FROM users WHERE id = ? AND tenant_id = ?",
    userId,
    device.tenantId,
  );
  if (!u || u.status !== "active" || !u.pin_hash) throw unauthorized("PIN is incorrect");
  if (u.locked_until && Date.parse(u.locked_until) > Date.now()) throw unauthorized("too many wrong PIN attempts; try again in 15 minutes");
  if (!(await verifyPassword(pin, u.pin_hash))) {
    const fails = u.failed_logins + 1;
    await stmt(ctx.db, "UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?", fails >= MAX_PIN_FAILED ? 0 : fails, fails >= MAX_PIN_FAILED ? new Date(Date.now() + PIN_LOCK_MS).toISOString() : null, userId).run();
    if (fails >= MAX_PIN_FAILED) {
      await logSecurityEvent(ctx, {
        kind: "pin_brute_force",
        severity: "high",
        ip: ctx.ip,
        method: "POST",
        path: "/api/v1/kiosk/me",
        userId,
        tenantId: device.tenantId,
        summary: `Staff member locked for 15 minutes after ${MAX_PIN_FAILED} wrong kiosk PIN attempts`,
        detail: { userId, deviceId: device.deviceId },
      });
    }
    throw unauthorized("PIN is incorrect");
  }
  if (u.failed_logins > 0 || u.locked_until) await stmt(ctx.db, "UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?", userId).run();
  const [roles, overrides, branches] = await Promise.all([
    all<{ code: string | null; system_role: string | null }>(ctx.db, "SELECT rp.permission_code AS code, r.system_role FROM user_roles ur JOIN roles r ON r.id = ur.role_id LEFT JOIN role_permissions rp ON rp.role_id = r.id WHERE ur.user_id = ?", userId),
    all<{ permission_code: string; granted: number }>(ctx.db, "SELECT permission_code, granted FROM user_permissions WHERE user_id = ?", userId),
    all<{ branch_id: string }>(ctx.db, "SELECT branch_id FROM user_branch_assignments WHERE user_id = ?", userId),
  ]);
  const permissions = new Set(roles.map((r) => r.code).filter((c): c is string => !!c));
  for (const o of overrides) o.granted ? permissions.add(o.permission_code) : permissions.delete(o.permission_code);
  const isOwner = roles.some((r) => r.system_role === "owner");
  return { userId, tenantId: device.tenantId, sessionId: device.sessionId, deviceId: device.deviceId, permissions, isOwner, branches: isOwner ? "all" : new Set(branches.map((b) => b.branch_id)), has2fa: false };
}

export function registerKioskRoutes(r: Router<Ctx>, dispatch: Dispatch): void {
  r.post("/api/v1/kiosk/me", async (req, ctx) => {
    const device = requireTenant(ctx);
    if (!device.deviceId) throw forbidden("this is for registered tablets and desktop apps");
    const b = await readJson(req);
    const method = v.oneOf(b, "method", ["GET", "POST"] as const);
    const path = v.str(b, "path", { max: 300 });
    if (!ALLOWED.some(([m, re]) => m === method && re.test(path))) throw badRequest("that screen is not available on a shared device");
    const staff = await staffAuth(ctx, device, v.str(b, "userId", { max: 100 }), v.str(b, "pin", { min: 4, max: 12 }));
    const inner = new Request(new URL(path, req.url), {
      method,
      headers: { "content-type": "application/json" },
      body: method === "POST" ? JSON.stringify(b.body ?? {}) : undefined,
    });
    return dispatch(inner, { ...ctx, auth: staff });
  });
}
