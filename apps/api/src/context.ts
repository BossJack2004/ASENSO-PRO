/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { all, first, stmt, uuid, nowIso, type D1Database, type D1PreparedStatement } from "./db.js";
import type { Env } from "./env.js";
import { verifyJwtDetailed, redact } from "./crypto.js";
import { forbidden, unauthorized, notFound } from "./http.js";
import { logSecurityEvent } from "./security-center.js";

export interface Auth {
  userId: string;
  /** null for Precodes provider staff. */
  tenantId: string | null;
  sessionId: string;
  deviceId?: string;
  permissions: Set<string>;
  isOwner: boolean;
  /** "all" for owners; otherwise the branches assigned to the user. */
  branches: "all" | Set<string>;
  has2fa: boolean;
}

export interface Ctx {
  env: Env;
  db: D1Database;
  ip: string;
  auth?: Auth;
  waitUntil?: (p: Promise<unknown>) => void;
}

export async function loadAuth(req: Request, env: Env, ip = "unknown", waitUntil?: (p: Promise<unknown>) => void): Promise<Auth | undefined> {
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return undefined;
  const verified = await verifyJwtDetailed(header.slice(7), env.JWT_SECRET);
  if (!verified.ok) {
    if (verified.reason !== "expired") {
      const url = new URL(req.url);
      await logSecurityEvent(
        { db: env.DB, env, ip, waitUntil },
        {
          kind: "malformed_jwt",
          severity: "high",
          ip,
          method: req.method,
          path: url.pathname,
          summary: `Rejected bearer token (${verified.reason.replace("_", " ")}) on ${url.pathname}`,
          detail: { reason: verified.reason },
        },
      );
    }
    throw unauthorized("access token is invalid or expired");
  }
  const claims = verified.claims;

  // One round trip to D1 for every lookup this request needs.
  const q = [
    env.DB.prepare("SELECT revoked_at, expires_at FROM sessions WHERE id = ? AND user_id = ?").bind(claims.sid, claims.sub),
    env.DB.prepare("SELECT status, tenant_id, (totp_secret_enc IS NOT NULL) AS has_2fa FROM users WHERE id = ?").bind(claims.sub),
    env.DB.prepare(
      `SELECT rp.permission_code AS code, r.system_role
         FROM user_roles ur JOIN roles r ON r.id = ur.role_id
         LEFT JOIN role_permissions rp ON rp.role_id = r.id
        WHERE ur.user_id = ?`,
    ).bind(claims.sub),
    env.DB.prepare("SELECT permission_code, granted FROM user_permissions WHERE user_id = ?").bind(claims.sub),
    env.DB.prepare("SELECT branch_id FROM user_branch_assignments WHERE user_id = ?").bind(claims.sub),
    env.DB.prepare("SELECT status FROM tenants WHERE id = ?").bind(claims.tid ?? ""),
    env.DB.prepare("SELECT status FROM registered_devices WHERE id = ? AND tenant_id = ?").bind(claims.dev ?? "", claims.tid ?? ""),
  ];
  const [sRes, uRes, rRes, oRes, bRes, tRes, dRes] = await env.DB.batch(q);
  const session = (sRes.results?.[0] ?? null) as { revoked_at: string | null; expires_at: string } | null;
  if (!session || session.revoked_at || Date.parse(session.expires_at) < Date.now()) throw unauthorized("session has ended");
  const user = (uRes.results?.[0] ?? null) as { status: string; tenant_id: string | null; has_2fa: number } | null;
  if (!user || user.status !== "active") throw unauthorized("account is disabled");
  if ((user.tenant_id ?? null) !== (claims.tid ?? null)) throw unauthorized();
  if (claims.tid) {
    const tenant = (tRes.results?.[0] ?? null) as { status: string } | null;
    if (!tenant || tenant.status !== "active") throw forbidden("this business account is suspended");
  }
  if (claims.dev) {
    const dev = (dRes.results?.[0] ?? null) as { status: string } | null;
    if (!dev || dev.status !== "active") throw unauthorized("this device has been revoked");
  }

  // Permissions are read fresh on every request, so role changes and
  // revocations take effect immediately.
  const rows = (rRes.results ?? []) as { code: string; system_role: string | null }[];
  const overrides = (oRes.results ?? []) as { permission_code: string; granted: number }[];
  const permissions = new Set(rows.map((r) => r.code).filter(Boolean));
  for (const o of overrides) o.granted ? permissions.add(o.permission_code) : permissions.delete(o.permission_code);
  const isOwner = rows.some((r) => r.system_role === "owner");

  let branches: Auth["branches"] = "all";
  if (!isOwner) branches = new Set(((bRes.results ?? []) as { branch_id: string }[]).map((x) => x.branch_id));
  return { userId: claims.sub, tenantId: claims.tid, sessionId: claims.sid, deviceId: claims.dev, permissions, isOwner, branches, has2fa: !!user.has_2fa };
}

/**
 * The same permission picture loadAuth builds, for a user who has no session
 * yet (signing in on a device). sessionId is empty.
 */
export async function loadPermissions(ctx: Ctx, userId: string, tenantId: string): Promise<Auth & { tenantId: string }> {
  const [rRes, oRes, bRes] = await ctx.db.batch([
    ctx.db.prepare(`SELECT rp.permission_code AS code, r.system_role FROM user_roles ur JOIN roles r ON r.id = ur.role_id LEFT JOIN role_permissions rp ON rp.role_id = r.id WHERE ur.user_id = ?`).bind(userId),
    ctx.db.prepare("SELECT permission_code, granted FROM user_permissions WHERE user_id = ?").bind(userId),
    ctx.db.prepare("SELECT branch_id FROM user_branch_assignments WHERE user_id = ?").bind(userId),
  ]);
  const rows = (rRes.results ?? []) as { code: string; system_role: string | null }[];
  const permissions = new Set(rows.map((r) => r.code).filter(Boolean));
  for (const o of (oRes.results ?? []) as { permission_code: string; granted: number }[]) o.granted ? permissions.add(o.permission_code) : permissions.delete(o.permission_code);
  const isOwner = rows.some((r) => r.system_role === "owner");
  const branches: Auth["branches"] = isOwner ? "all" : new Set(((bRes.results ?? []) as { branch_id: string }[]).map((x) => x.branch_id));
  return { userId, tenantId, sessionId: "", permissions, isOwner, branches, has2fa: false };
}

export function requireAuth(ctx: Ctx): Auth {
  if (!ctx.auth) throw unauthorized();
  return ctx.auth;
}

/** Tenant routes. Provider staff never pass this check. */
export function requireTenant(ctx: Ctx, ...perms: string[]): Auth & { tenantId: string } {
  const a = requireAuth(ctx);
  if (!a.tenantId) throw forbidden("business account required");
  for (const p of perms) if (!a.permissions.has(p)) throw forbidden(`missing permission ${p}`);
  return a as Auth & { tenantId: string };
}

export function requireProvider(ctx: Ctx, ...perms: string[]): Auth {
  const a = requireAuth(ctx);
  if (a.tenantId) throw forbidden("provider staff only");
  if (!a.has2fa) throw forbidden("set up two-factor authentication before using provider tools");
  for (const p of perms) if (!a.permissions.has(p)) throw forbidden(`missing permission ${p}`);
  return a;
}

export function hasAny(a: Auth, ...perms: string[]): boolean {
  return perms.some((p) => a.permissions.has(p));
}

export function canAccessBranch(a: Auth, branchId: string): boolean {
  return a.branches === "all" || a.branches.has(branchId);
}

/** Confirms the branch belongs to the caller's tenant and the caller is assigned to it. */
export async function assertBranch(ctx: Ctx, a: Auth & { tenantId: string }, branchId: string): Promise<void> {
  const b = await first(ctx.db, "SELECT id FROM branches WHERE id = ? AND tenant_id = ? AND archived_at IS NULL", branchId, a.tenantId);
  if (!b) throw notFound("branch");
  if (!canAccessBranch(a, branchId)) throw forbidden("you are not assigned to this branch");
}

/** SQL fragment limiting rows to the caller's branches. */
export function branchFilter(a: Auth, column = "branch_id"): { sql: string; params: string[] } {
  if (a.branches === "all") return { sql: "1=1", params: [] };
  const ids = [...a.branches];
  if (ids.length === 0) return { sql: "0=1", params: [] };
  return { sql: `${column} IN (${ids.map(() => "?").join(",")})`, params: ids };
}

export function auditStmt(
  ctx: Ctx,
  action: string,
  entity: { type?: string; id?: string; before?: unknown; after?: unknown; tenantId?: string | null; actorType?: string } = {},
): D1PreparedStatement {
  const a = ctx.auth;
  return stmt(
    ctx.db,
    `INSERT INTO audit_logs (id, tenant_id, actor_user_id, actor_type, action, entity_type, entity_id, before_json, after_json, ip, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    uuid(),
    entity.tenantId !== undefined ? entity.tenantId : (a?.tenantId ?? null),
    a?.userId ?? null,
    entity.actorType ?? (a ? (a.tenantId ? "user" : "provider") : "system"),
    action,
    entity.type ?? null,
    entity.id ?? null,
    entity.before === undefined ? null : JSON.stringify(redact(entity.before)),
    entity.after === undefined ? null : JSON.stringify(redact(entity.after)),
    ctx.ip,
    nowIso(),
  );
}

export function changeFeedStmt(ctx: Ctx, tenantId: string, entity: string, entityId: string): D1PreparedStatement {
  return stmt(ctx.db, "INSERT INTO change_feed (tenant_id, entity, entity_id, created_at) VALUES (?,?,?,?)", tenantId, entity, entityId, nowIso());
}
