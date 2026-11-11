import { clearModuleCache } from "../modules-gate.js";
import { isPermission, OWNER_ONLY } from "@precodes/core";
import { all, first, stmt, uuid, nowIso, isUniqueViolation } from "../db.js";
import { badRequest, conflict, forbidden, json, notFound, readJson, v, type Router } from "../http.js";
import { hashPassword } from "../crypto.js";
import { assertBranch, auditStmt, branchFilter, requireTenant, type Ctx, changeFeedStmt, type Auth } from "../context.js";
import { currentLicense } from "./licensing.js";

export function registerOrgRoutes(r: Router<Ctx>) {
  // Business profile and settings ------------------------------------------
  r.get("/api/v1/businesses/me", async (_req, ctx) => {
    const a = requireTenant(ctx);
    return json(await first(ctx.db, "SELECT * FROM businesses WHERE tenant_id = ?", a.tenantId));
  });

  r.patch("/api/v1/businesses/me", async (req, ctx) => {
    const a = requireTenant(ctx, "business.manage");
    const b = await readJson(req);
    const before = await first(ctx.db, "SELECT * FROM businesses WHERE tenant_id = ?", a.tenantId);
    const fields: Record<string, unknown> = {};
    for (const k of ["name", "contact_number", "address", "tin", "receipt_header", "receipt_footer", "timezone", "website", "industry_label"]) if (k in b) fields[k] = v.str(b, k, { optional: true });
    for (const k of ["vat_rate_bps", "sc_pwd_discount_bps", "onboarding_step"]) if (k in b) fields[k] = v.int(b, k, { min: 0, max: 10000 });
    for (const k of ["vat_registered", "sc_pwd_vat_exempt"]) if (k in b) fields[k] = v.bool(b, k) ? 1 : 0;
    if ("deployment_mode" in b) fields.deployment_mode = v.oneOf(b, "deployment_mode", ["standalone_tablet", "tablet_with_printer", "desktop", "multi_terminal", "multi_branch"] as const);
    if ("enabled_modules" in b) {
      if (!Array.isArray(b.enabled_modules)) throw badRequest("enabled_modules must be an array");
      fields.enabled_modules = JSON.stringify(b.enabled_modules);
    }
    const keys = Object.keys(fields);
    if (!keys.length) throw badRequest("no fields to update");
    await ctx.db.batch([
      stmt(ctx.db, `UPDATE businesses SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE tenant_id = ?`, ...keys.map((k) => fields[k]), nowIso(), a.tenantId),
      auditStmt(ctx, "business.updated", { type: "business", before, after: fields }),
      changeFeedStmt(ctx, a.tenantId, "business", a.tenantId),
    ]);
    clearModuleCache(a.tenantId);
    return json(await first(ctx.db, "SELECT * FROM businesses WHERE tenant_id = ?", a.tenantId));
  });

  // Branches --------------------------------------------------------------
  r.get("/api/v1/branches", async (_req, ctx) => {
    const a = requireTenant(ctx);
    const f = branchFilter(a, "id");
    return json(await all(ctx.db, `SELECT * FROM branches WHERE tenant_id = ? AND archived_at IS NULL AND ${f.sql} ORDER BY created_at`, a.tenantId, ...f.params));
  });

  r.post("/api/v1/branches", async (req, ctx) => {
    const a = requireTenant(ctx, "branches.manage");
    const b = await readJson(req);
    const lic = await currentLicense(ctx, a.tenantId);
    const count = await first<{ n: number }>(ctx.db, "SELECT COUNT(*) AS n FROM branches WHERE tenant_id = ? AND archived_at IS NULL", a.tenantId);
    if (count!.n >= lic.max_branches) throw forbidden(`your plan allows ${lic.max_branches} branch(es); upgrade to add more`);
    const id = uuid();
    const row = { id, code: v.str(b, "code", { max: 10 }).toUpperCase(), name: v.str(b, "name", { max: 120 }), address: v.str(b, "address", { optional: true }), contact_number: v.str(b, "contactNumber", { optional: true }) };
    try {
      await ctx.db.batch([
        stmt(ctx.db, "INSERT INTO branches (id, tenant_id, code, name, address, contact_number, created_at) VALUES (?,?,?,?,?,?,?)", id, a.tenantId, row.code, row.name, row.address, row.contact_number, nowIso()),
        auditStmt(ctx, "branch.created", { type: "branch", id, after: row }),
      ]);
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("a branch with this code already exists");
      throw e;
    }
    return json(row, 201);
  });

  r.patch("/api/v1/branches/:id", async (req, ctx, p) => {
    const a = requireTenant(ctx, "branches.manage");
    await assertBranch(ctx, a, p.id);
    const b = await readJson(req);
    const name = v.str(b, "name", { optional: true });
    const address = v.str(b, "address", { optional: true });
    const settings = b.settings === undefined ? undefined : JSON.stringify(b.settings);
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE branches SET name = COALESCE(?, name), address = COALESCE(?, address), settings = COALESCE(?, settings) WHERE id = ? AND tenant_id = ?", name, address, settings, p.id, a.tenantId),
      auditStmt(ctx, "branch.updated", { type: "branch", id: p.id, after: { name, address, settings } }),
    ]);
    return json(await first(ctx.db, "SELECT * FROM branches WHERE id = ?", p.id));
  });

  r.delete("/api/v1/branches/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "branches.manage");
    await assertBranch(ctx, a, p.id);
    // Branches are archived, never deleted, because sales reference them.
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE branches SET archived_at = ? WHERE id = ? AND tenant_id = ?", nowIso(), p.id, a.tenantId),
      auditStmt(ctx, "branch.archived", { type: "branch", id: p.id }),
    ]);
    return json({ ok: true });
  });

  // Roles -----------------------------------------------------------------
  r.get("/api/v1/roles", async (_req, ctx) => {
    const a = requireTenant(ctx, "employees.manage");
    const roles = await all<{ id: string; name: string; system_role: string | null }>(ctx.db, "SELECT id, name, system_role FROM roles WHERE tenant_id = ? ORDER BY name", a.tenantId);
    const perms = await all<{ role_id: string; permission_code: string }>(
      ctx.db,
      "SELECT rp.role_id, rp.permission_code FROM role_permissions rp JOIN roles r ON r.id = rp.role_id WHERE r.tenant_id = ?",
      a.tenantId,
    );
    return json(roles.map((ro) => ({ ...ro, permissions: perms.filter((x) => x.role_id === ro.id).map((x) => x.permission_code) })));
  });

  r.post("/api/v1/roles", async (req, ctx) => {
    const a = requireTenant(ctx, "roles.manage");
    const b = await readJson(req);
    const name = v.str(b, "name", { max: 60 });
    const permissions = (b.permissions ?? []) as string[];
    if (!Array.isArray(permissions)) throw badRequest("permissions must be an array");
    for (const p of permissions) {
      if (!isPermission(p)) throw badRequest(`unknown permission ${p}`);
      if (OWNER_ONLY.has(p) && !a.isOwner) throw forbidden(`only the owner can grant ${p}`);
    }
    const id = uuid();
    try {
      await ctx.db.batch([
        stmt(ctx.db, "INSERT INTO roles (id, tenant_id, name, created_at) VALUES (?,?,?,?)", id, a.tenantId, name, nowIso()),
        ...permissions.map((p) => stmt(ctx.db, "INSERT INTO role_permissions (role_id, permission_code) VALUES (?,?)", id, p)),
        auditStmt(ctx, "role.created", { type: "role", id, after: { name, permissions } }),
      ]);
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("a role with this name already exists");
      throw e;
    }
    return json({ id, name, permissions }, 201);
  });

  r.put("/api/v1/roles/:id/permissions", async (req, ctx, p) => {
    const a = requireTenant(ctx, "roles.manage");
    const role = await first<{ system_role: string | null }>(ctx.db, "SELECT system_role FROM roles WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!role) throw notFound("role");
    if (role.system_role === "owner") throw forbidden("the owner role cannot be changed");
    const b = await readJson(req);
    const permissions = b.permissions as string[];
    if (!Array.isArray(permissions)) throw badRequest("permissions must be an array");
    for (const x of permissions) {
      if (!isPermission(x)) throw badRequest(`unknown permission ${x}`);
      if (OWNER_ONLY.has(x) && !a.isOwner) throw forbidden(`only the owner can grant ${x}`);
    }
    await ctx.db.batch([
      stmt(ctx.db, "DELETE FROM role_permissions WHERE role_id = ?", p.id),
      ...permissions.map((x) => stmt(ctx.db, "INSERT INTO role_permissions (role_id, permission_code) VALUES (?,?)", p.id, x)),
      auditStmt(ctx, "role.permissions_set", { type: "role", id: p.id, after: permissions }),
    ]);
    return json({ id: p.id, permissions });
  });

  // Employees -------------------------------------------------------------
  r.get("/api/v1/users", async (_req, ctx) => {
    const a = requireTenant(ctx, "employees.manage");
    const users = await all<{ id: string }>(ctx.db, "SELECT id, email, full_name, status, created_at FROM users WHERE tenant_id = ? ORDER BY full_name", a.tenantId);
    const roles = await all<{ user_id: string; name: string }>(ctx.db, "SELECT ur.user_id, r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.tenant_id = ?", a.tenantId);
    const br = await all<{ user_id: string; branch_id: string }>(ctx.db, "SELECT user_id, branch_id FROM user_branch_assignments WHERE tenant_id = ?", a.tenantId);
    let list = users.map((u) => ({ ...u, roles: roles.filter((x) => x.user_id === u.id).map((x) => x.name), branchIds: br.filter((x) => x.user_id === u.id).map((x) => x.branch_id) }));
    // Branch managers see only staff in their branches.
    if (a.branches !== "all") {
      const mine = a.branches;
      list = list.filter((u) => u.branchIds.some((b) => mine.has(b)));
    }
    return json(list);
  });

  /** Names only, for picking who did a service or who an appointment is with. */
  r.get("/api/v1/staff/directory", async (req, ctx) => {
    const a = requireTenant(ctx);
    if (!a.permissions.has("appointments.manage") && !a.permissions.has("pos.sell")) throw forbidden();
    const branchId = new URL(req.url).searchParams.get("branchId");
    return json(
      await all(
        ctx.db,
        `SELECT u.id, u.full_name FROM users u WHERE u.tenant_id = ? AND u.status = 'active'
           AND (? IS NULL OR EXISTS (SELECT 1 FROM user_branch_assignments b WHERE b.user_id = u.id AND b.branch_id = ?)
                OR EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.system_role = 'owner'))
          ORDER BY u.full_name`,
        a.tenantId,
        branchId,
        branchId,
      ),
    );
  });

  r.post("/api/v1/users", async (req, ctx) => {
    const a = requireTenant(ctx, "employees.manage");
    const b = await readJson(req);
    const roleId = v.str(b, "roleId");
    const branchIds = (b.branchIds ?? []) as string[];
    if (!Array.isArray(branchIds) || branchIds.length === 0) throw badRequest("assign at least one branch");
    for (const id of branchIds) await assertBranch(ctx, a, id);
    const role = await first<{ system_role: string | null }>(ctx.db, "SELECT system_role FROM roles WHERE id = ? AND tenant_id = ?", roleId, a.tenantId);
    if (!role) throw notFound("role");
    if (role.system_role === "owner") throw forbidden("there is one owner per business");
    if (!a.isOwner && role.system_role !== "cashier" && role.system_role !== null) throw forbidden("branch managers can add cashiers and custom-role staff only");

    const lic = await currentLicense(ctx, a.tenantId);
    const n = await first<{ n: number }>(ctx.db, "SELECT COUNT(*) AS n FROM users WHERE tenant_id = ? AND status = 'active'", a.tenantId);
    if (n!.n >= lic.max_users) throw forbidden(`your plan allows ${lic.max_users} users; upgrade to add more`);

    const pin = v.str(b, "pin", { optional: true });
    if (pin !== undefined && !/^\d{4,6}$/.test(pin)) throw badRequest("pin must be 4 to 6 digits");
    const id = uuid();
    const now = nowIso();
    const email = v.email(b, "email");
    try {
      await ctx.db.batch([
        stmt(ctx.db, "INSERT INTO users (id, tenant_id, email, full_name, password_hash, pin_hash, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)", id, a.tenantId, email, v.str(b, "fullName", { max: 120 }), await hashPassword(v.str(b, "password", { min: 8 })), pin ? await hashPassword(pin) : null, now, now),
        stmt(ctx.db, "INSERT INTO user_roles (user_id, role_id) VALUES (?,?)", id, roleId),
        ...branchIds.map((bid) => stmt(ctx.db, "INSERT INTO user_branch_assignments (user_id, branch_id, tenant_id) VALUES (?,?,?)", id, bid, a.tenantId)),
        auditStmt(ctx, "user.created", { type: "user", id, after: { email, roleId, branchIds } }),
      ]);
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("a user with this email already exists");
      throw e;
    }
    return json({ id, email }, 201);
  });

  /**
   * One staff member's access: what their role gives, the owner's changes on
   * top, and the result. Used by the drag-and-drop access board.
   */
  r.get("/api/v1/users/:id/access", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "employees.manage");
    const t = await accessTarget(ctx, a, p.id);
    return json(t);
  });

  /**
   * Sets exactly what this person may do. The API stores the difference from
   * their role as per-person grants and removals, so changing the role later
   * keeps the owner's choices. Owner-only permissions cannot be given, and a
   * manager cannot give anything they do not have themselves.
   */
  r.put("/api/v1/users/:id/access", async (req, ctx, p) => {
    const a = requireTenant(ctx, "employees.manage");
    const t = await accessTarget(ctx, a, p.id);
    if (t.isOwner) throw forbidden("the owner always has full access");
    const b = await readJson(req);
    if (!Array.isArray(b.permissions)) throw badRequest("permissions must be a list");
    const want = new Set<string>();
    for (const x of b.permissions as unknown[]) {
      if (typeof x !== "string" || !isPermission(x)) throw badRequest(`unknown permission ${String(x)}`);
      if (OWNER_ONLY.has(x)) throw forbidden(`only the owner has ${x}`);
      if (!a.isOwner && !a.permissions.has(x)) throw forbidden(`you cannot give ${x} because you do not have it`);
      want.add(x);
    }
    const role = new Set(t.rolePermissions);
    const stmts = [stmt(ctx.db, "DELETE FROM user_permissions WHERE user_id = ?", p.id)];
    for (const x of want) if (!role.has(x)) stmts.push(stmt(ctx.db, "INSERT INTO user_permissions (user_id, permission_code, granted) VALUES (?,?,1)", p.id, x));
    for (const x of role) if (!want.has(x) && !OWNER_ONLY.has(x as never)) stmts.push(stmt(ctx.db, "INSERT INTO user_permissions (user_id, permission_code, granted) VALUES (?,?,0)", p.id, x));
    stmts.push(auditStmt(ctx, "user.access_set", { type: "user", id: p.id, before: t.effective, after: [...want].sort() }));
    await ctx.db.batch(stmts);
    return json(await accessTarget(ctx, a, p.id));
  });

  r.patch("/api/v1/users/:id", async (req, ctx, p) => {
    const a = requireTenant(ctx, "employees.manage");
    const target = await first<{ id: string }>(ctx.db, "SELECT id FROM users WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!target) throw notFound("user");
    const isTargetOwner = await first(ctx.db, "SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ? AND r.system_role = 'owner'", p.id);
    if (isTargetOwner && p.id !== a.userId) throw forbidden("the owner account can only be changed by the owner");
    if (!a.isOwner) {
      const shared = await first(ctx.db, `SELECT 1 FROM user_branch_assignments WHERE user_id = ? AND ${branchFilter(a).sql}`, p.id, ...branchFilter(a).params);
      if (!shared) throw forbidden("this employee is not in your branch");
    }
    const b = await readJson(req);
    const status = v.oneOf(b, "status", ["active", "disabled"] as const, { optional: true });
    const fullName = v.str(b, "fullName", { optional: true });
    const stmts = [stmt(ctx.db, "UPDATE users SET status = COALESCE(?, status), full_name = COALESCE(?, full_name), updated_at = ? WHERE id = ?", status, fullName, nowIso(), p.id)];
    // Disabling a user ends all their sessions immediately.
    if (status === "disabled") stmts.push(stmt(ctx.db, "UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL", nowIso(), p.id));
    stmts.push(auditStmt(ctx, "user.updated", { type: "user", id: p.id, after: { status, fullName } }));
    await ctx.db.batch(stmts);
    return json({ ok: true });
  });
}

async function accessTarget(ctx: Ctx, a: Auth & { tenantId: string }, userId: string) {
  const u = await first<{ id: string; full_name: string; email: string }>(ctx.db, "SELECT id, full_name, email FROM users WHERE id = ? AND tenant_id = ?", userId, a.tenantId);
  if (!u) throw notFound("user");
  const role = await first<{ id: string; name: string; system_role: string | null }>(ctx.db, "SELECT r.id, r.name, r.system_role FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?", userId);
  if (!a.isOwner) {
    const shared = await first(ctx.db, `SELECT 1 FROM user_branch_assignments WHERE user_id = ? AND ${branchFilter(a).sql}`, userId, ...branchFilter(a).params);
    if (!shared) throw forbidden("this employee is not in your branch");
  }
  const rolePermissions = role ? (await all<{ permission_code: string }>(ctx.db, "SELECT permission_code FROM role_permissions WHERE role_id = ?", role.id)).map((r) => r.permission_code) : [];
  const overrides = await all<{ permission_code: string; granted: number }>(ctx.db, "SELECT permission_code, granted FROM user_permissions WHERE user_id = ?", userId);
  const eff = new Set(rolePermissions);
  for (const o of overrides) o.granted ? eff.add(o.permission_code) : eff.delete(o.permission_code);
  return { user: u, role, isOwner: role?.system_role === "owner", rolePermissions, overrides, effective: [...eff].sort() };
}
