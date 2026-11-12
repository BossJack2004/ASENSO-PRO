/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Container deposits (water gallons, LPG tanks) and memberships (gym, studio).
 *
 * Container deposits are money held for the customer, not a sale: a cash
 * deposit goes into the open shift as cash-in and a cash refund comes out as
 * cash-out. Each deposit slip has an Asenso Code (DP) so a returned gallon is
 * matched to its slip by scanning.
 *
 * Memberships are sold through the POS so the customer gets an official
 * receipt. A new member or a renewal waits as "pending" until its sale is
 * recorded; the POS (or the app's offline queue) then calls /activate.
 * Each pass has an Asenso Code (MB) for check-in by scanning.
 */
import { codeNumber, containerRefund, makeCode, manilaDay, membershipPeriod, membershipState, PAYMENT_METHODS, type CodePrefix } from "@precodes/core";
import { all, first, stmt, uuid, nowIso, isUniqueViolation } from "../db.js";
import { HttpError, badRequest, json, notFound, readJson, v, type Router } from "../http.js";
import { assertBranch, auditStmt, changeFeedStmt, requireTenant, type Ctx } from "../context.js";
import { requireModule } from "../modules-gate.js";
import { depositCashStmt } from "./codes-jobs.js";

const peso = (c: number) => `₱${(c / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const CASH_METHODS = PAYMENT_METHODS.filter((m) => m !== "credit" && m !== "deposit");

/** Next number and a fresh code for a table that numbers per business. */
async function nextCode(ctx: Ctx, table: string, tenantId: string, prefix: CodePrefix) {
  const seq = ((await first<{ m: number }>(ctx.db, `SELECT COALESCE(MAX(seq), 0) AS m FROM ${table} WHERE tenant_id = ?`, tenantId))?.m ?? 0) + 1;
  return { seq, number: codeNumber(prefix, seq), code: makeCode(prefix, seq) };
}

/** Retries a numbered insert when two devices take the same number at once. */
async function withNumber<T>(f: () => Promise<T>): Promise<T> {
  for (let i = 0; i < 3; i++) {
    try {
      return await f();
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  throw new HttpError(409, "busy", "Many at once. Try again.");
}

async function bizInfo(ctx: Ctx, tenantId: string) {
  return first<{ name: string; address: string; contact_number: string }>(ctx.db, "SELECT name, address, contact_number FROM businesses WHERE tenant_id = ?", tenantId);
}

export function memberView(m: Record<string, any>, today = manilaDay()) {
  const s = membershipState(m as any, today);
  return { ...m, state: s.state, state_label: s.label, days_left: s.daysLeft, can_check_in: s.canCheckIn };
}

export async function loadMembership(ctx: Ctx, tenantId: string, where: string, arg: string) {
  return first<Record<string, any>>(ctx.db, `SELECT m.*, p.name AS plan_name, p.days AS plan_days, p.visits AS plan_visits, p.product_id, pr.selling_price AS plan_price FROM memberships m JOIN membership_plans p ON p.id = m.plan_id JOIN products pr ON pr.id = p.product_id WHERE ${where} AND m.tenant_id = ?`, arg, tenantId);
}

export async function loadDeposit(ctx: Ctx, tenantId: string, where: string, arg: string) {
  return first<Record<string, any>>(ctx.db, `SELECT d.*, t.name AS type_name FROM container_deposits d JOIN container_types t ON t.id = d.type_id WHERE ${where} AND d.tenant_id = ?`, arg, tenantId);
}

async function cashOutStmt(ctx: Ctx, tenantId: string, branchId: string, userId: string, method: string, amount: number, refId: string, reason: string) {
  if (method !== "cash" || amount <= 0) return [];
  const shift = await first<{ id: string }>(ctx.db, "SELECT id FROM cashier_shifts WHERE tenant_id = ? AND branch_id = ? AND cashier_id = ? AND status = 'open' ORDER BY opened_at DESC LIMIT 1", tenantId, branchId, userId);
  if (!shift) return [];
  return [stmt(ctx.db, "INSERT INTO cash_movements (id, tenant_id, shift_id, type, amount, reason, reference_id, user_id, created_at) VALUES (?,?,?, 'cash_out', ?,?,?,?,?)", uuid(), tenantId, shift.id, amount, reason, refId, userId, nowIso())];
}

export function registerDepositsAndMembers(r: Router<Ctx>): void {
  // Container types ---------------------------------------------------------------
  r.get("/api/v1/container-types", async (_req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "container_deposits");
    return json(await all(ctx.db, "SELECT t.*, (SELECT COALESCE(SUM(quantity - returned), 0) FROM container_deposits d WHERE d.type_id = t.id AND d.status = 'out') AS out_count FROM container_types t WHERE t.tenant_id = ? ORDER BY t.active DESC, t.name", a.tenantId));
  });

  r.post("/api/v1/container-types", async (req, ctx) => {
    const a = requireTenant(ctx, "products.manage");
    await requireModule(ctx, a.tenantId, "container_deposits");
    const b = await readJson(req);
    const id = uuid();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO container_types (id, tenant_id, name, deposit_amount, created_at) VALUES (?,?,?,?,?)", id, a.tenantId, v.str(b, "name", { max: 60 }), v.int(b, "depositAmount", { min: 0 }), nowIso()),
      auditStmt(ctx, "container_type.created", { type: "container_type", id }),
    ]);
    return json({ id }, 201);
  });

  r.patch("/api/v1/container-types/:id", async (req, ctx, p) => {
    const a = requireTenant(ctx, "products.manage");
    const b = await readJson(req);
    const t = await first(ctx.db, "SELECT id FROM container_types WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!t) throw notFound("container type");
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE container_types SET name = COALESCE(?, name), deposit_amount = COALESCE(?, deposit_amount), active = COALESCE(?, active) WHERE id = ?", v.str(b, "name", { optional: true, max: 60 }) ?? null, v.int(b, "depositAmount", { optional: true, min: 0 }) ?? null, b.active === undefined ? null : b.active ? 1 : 0, p.id),
      auditStmt(ctx, "container_type.updated", { type: "container_type", id: p.id, after: b }),
    ]);
    return json({ ok: true });
  });

  // Deposit slips ------------------------------------------------------------------
  r.get("/api/v1/container-deposits", async (req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "container_deposits");
    const u = new URL(req.url).searchParams;
    const q = u.get("q")?.trim() || null;
    const status = u.get("status") ?? "out";
    const rows = await all<Record<string, any>>(
      ctx.db,
      `SELECT d.*, t.name AS type_name FROM container_deposits d JOIN container_types t ON t.id = d.type_id
        WHERE d.tenant_id = ? AND (? = 'all' OR d.status = ?) AND (? IS NULL OR d.number LIKE ? OR d.customer_name LIKE ? OR d.contact_number LIKE ?)
        ORDER BY d.created_at DESC LIMIT 300`,
      a.tenantId, status, status, q, `%${q}%`, `%${q}%`, `%${q}%`,
    );
    // Who holds how many, for the "suki holding 3 gallons" view.
    const holders = await all(ctx.db, `SELECT d.customer_name, d.contact_number, t.name AS type_name, SUM(d.quantity - d.returned) AS holding, SUM((d.quantity - d.returned) * d.per_container) AS deposit_held
      FROM container_deposits d JOIN container_types t ON t.id = d.type_id WHERE d.tenant_id = ? AND d.status = 'out' GROUP BY COALESCE(d.customer_id, d.customer_name), d.type_id ORDER BY holding DESC LIMIT 300`, a.tenantId);
    const totals = await first<{ containers: number; held: number }>(ctx.db, "SELECT COALESCE(SUM(quantity - returned), 0) AS containers, COALESCE(SUM((quantity - returned) * per_container), 0) AS held FROM container_deposits WHERE tenant_id = ? AND status = 'out'", a.tenantId);
    return json({ deposits: rows, holders, totals });
  });

  r.post("/api/v1/container-deposits", async (req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "container_deposits");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const t = await first<{ deposit_amount: number; name: string }>(ctx.db, "SELECT deposit_amount, name FROM container_types WHERE id = ? AND tenant_id = ? AND active = 1", v.str(b, "typeId"), a.tenantId);
    if (!t) throw notFound("container type");
    const quantity = v.int(b, "quantity", { min: 1, max: 500 });
    const method = v.oneOf(b, "method", CASH_METHODS);
    const customerId = v.str(b, "customerId", { optional: true }) ?? null;
    let name = v.str(b, "customerName", { optional: true, max: 120 });
    let contact: string | null = v.str(b, "contactNumber", { optional: true, max: 40 }) ?? null;
    if (customerId) {
      const c = await first<{ name: string; contact_number: string | null }>(ctx.db, "SELECT name, contact_number FROM customers WHERE id = ? AND tenant_id = ?", customerId, a.tenantId);
      if (!c) throw notFound("customer");
      name ??= c.name;
      contact ??= c.contact_number;
    }
    if (!name?.trim()) throw badRequest("customerName is required");
    const paid = t.deposit_amount * quantity;
    const id = uuid();
    const now = nowIso();
    await withNumber(async () => {
      const n = await nextCode(ctx, "container_deposits", a.tenantId, "DP");
      await ctx.db.batch([
        stmt(ctx.db, "INSERT INTO container_deposits (id, tenant_id, branch_id, seq, number, code, type_id, customer_id, customer_name, contact_number, quantity, per_container, paid, method, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          id, a.tenantId, branchId, n.seq, n.number, n.code, v.str(b, "typeId"), customerId, name!.trim(), contact, quantity, t.deposit_amount, paid, method, a.userId, now, now),
        ...(await depositCashStmt(ctx, a.tenantId, branchId, a.userId, method, paid, id, `Container deposit ${n.number}`)),
        auditStmt(ctx, "container_deposit.created", { type: "container_deposit", id, after: { number: n.number, quantity, paid } }),
      ]);
    });
    const d = await loadDeposit(ctx, a.tenantId, "d.id = ?", id);
    return json({ ...d, business: await bizInfo(ctx, a.tenantId) }, 201);
  });

  r.get("/api/v1/container-deposits/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const d = await loadDeposit(ctx, a.tenantId, "d.id = ?", p.id);
    if (!d) throw notFound("deposit");
    const returns = await all(ctx.db, "SELECT r.quantity, r.refund, r.deduction, r.method, r.note, r.created_at, u.full_name AS by_user FROM container_returns r LEFT JOIN users u ON u.id = r.user_id WHERE r.deposit_id = ? ORDER BY r.created_at", p.id);
    return json({ ...d, returns, business: await bizInfo(ctx, a.tenantId) });
  });

  r.post("/api/v1/container-deposits/:id/return", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const d = await loadDeposit(ctx, a.tenantId, "d.id = ?", p.id);
    if (!d) throw notFound("deposit");
    const out = d.quantity - d.returned;
    const qty = v.int(b, "quantity", { min: 1 });
    if (qty > out) throw new HttpError(409, "too_many", `Only ${out} container(s) are still out on ${d.number}.`);
    const deduction = v.int(b, "deduction", { optional: true, min: 0 }) ?? 0;
    const method = v.oneOf(b, "method", CASH_METHODS);
    const refund = containerRefund(d.per_container, qty, deduction);
    const now = nowIso();
    const rid = uuid();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO container_returns (id, tenant_id, deposit_id, quantity, refund, deduction, method, note, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)", rid, a.tenantId, p.id, qty, refund, deduction, method, v.str(b, "note", { optional: true, max: 200 }) ?? null, a.userId, now),
      stmt(ctx.db, "UPDATE container_deposits SET returned = returned + ?, refunded = refunded + ?, status = CASE WHEN returned + ? >= quantity THEN 'returned' ELSE 'out' END, updated_at = ? WHERE id = ?", qty, refund, qty, now, p.id),
      ...(await cashOutStmt(ctx, a.tenantId, d.branch_id, a.userId, method, refund, rid, `Deposit refund ${d.number}`)),
      auditStmt(ctx, "container_deposit.returned", { type: "container_deposit", id: p.id, after: { quantity: qty, refund, deduction } }),
    ]);
    return json({ refund, stillOut: out - qty });
  });

  // Membership plans -----------------------------------------------------------------
  r.get("/api/v1/membership-plans", async (_req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "memberships");
    return json(await all(ctx.db, "SELECT p.*, pr.selling_price AS price, (SELECT COUNT(*) FROM memberships m WHERE m.plan_id = p.id AND m.status = 'active' AND m.ends_on >= ?) AS active_members FROM membership_plans p JOIN products pr ON pr.id = p.product_id WHERE p.tenant_id = ? ORDER BY p.active DESC, p.days", manilaDay(), a.tenantId));
  });

  /** A plan comes with its own service product, so it sells and prints like anything else. */
  r.post("/api/v1/membership-plans", async (req, ctx) => {
    const a = requireTenant(ctx, "products.manage");
    await requireModule(ctx, a.tenantId, "memberships");
    const b = await readJson(req);
    const name = v.str(b, "name", { max: 60 });
    const id = uuid(), productId = uuid(), now = nowIso();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO products (id, tenant_id, name, unit, selling_price, track_stock, is_service, created_at, updated_at) VALUES (?,?,?, 'pass', ?, 0, 1, ?, ?)", productId, a.tenantId, name, v.int(b, "price", { min: 0 }), now, now),
      stmt(ctx.db, "INSERT INTO membership_plans (id, tenant_id, name, days, visits, product_id, created_at) VALUES (?,?,?,?,?,?,?)", id, a.tenantId, name, v.int(b, "days", { min: 1, max: 3660 }), v.int(b, "visits", { optional: true, min: 1 }) ?? null, productId, now),
      changeFeedStmt(ctx, a.tenantId, "product", productId),
      auditStmt(ctx, "membership_plan.created", { type: "membership_plan", id }),
    ]);
    return json({ id, productId }, 201);
  });

  r.patch("/api/v1/membership-plans/:id", async (req, ctx, p) => {
    const a = requireTenant(ctx, "products.manage");
    const b = await readJson(req);
    const plan = await first<{ product_id: string }>(ctx.db, "SELECT product_id FROM membership_plans WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!plan) throw notFound("plan");
    const price = v.int(b, "price", { optional: true, min: 0 });
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE membership_plans SET name = COALESCE(?, name), days = COALESCE(?, days), active = COALESCE(?, active) WHERE id = ?", v.str(b, "name", { optional: true, max: 60 }) ?? null, v.int(b, "days", { optional: true, min: 1 }) ?? null, b.active === undefined ? null : b.active ? 1 : 0, p.id),
      ...(price !== undefined ? [stmt(ctx.db, "UPDATE products SET selling_price = ?, version = version + 1, updated_at = ? WHERE id = ?", price, nowIso(), plan.product_id), changeFeedStmt(ctx, a.tenantId, "product", plan.product_id)] : []),
      auditStmt(ctx, "membership_plan.updated", { type: "membership_plan", id: p.id, after: b }),
    ]);
    return json({ ok: true });
  });

  // Members -------------------------------------------------------------------------
  r.get("/api/v1/memberships", async (req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "memberships");
    const u = new URL(req.url).searchParams;
    const q = u.get("q")?.trim() || null;
    const today = manilaDay();
    const soon = new Date(Date.parse(`${today}T00:00:00Z`) + 3 * 86_400_000).toISOString().slice(0, 10);
    const filter = u.get("filter") ?? "active";
    const where = filter === "active" ? "m.status = 'active' AND m.ends_on >= ?" : filter === "expiring" ? "m.status = 'active' AND m.ends_on >= ? AND m.ends_on <= ?" : filter === "expired" ? "m.status = 'active' AND m.ends_on < ?" : filter === "pending" ? "m.status = 'pending_payment' AND ? IS NOT NULL" : "? IS NOT NULL";
    const args = filter === "expiring" ? [today, soon] : [today];
    const rows = await all<Record<string, any>>(
      ctx.db,
      `SELECT m.*, p.name AS plan_name, (SELECT MAX(created_at) FROM membership_checkins c WHERE c.membership_id = m.id) AS last_checkin
         FROM memberships m JOIN membership_plans p ON p.id = m.plan_id
        WHERE m.tenant_id = ? AND ${where} AND (? IS NULL OR m.number LIKE ? OR m.member_name LIKE ? OR m.contact_number LIKE ?)
        ORDER BY m.ends_on LIMIT 500`,
      a.tenantId, ...args, q, `%${q}%`, `%${q}%`, `%${q}%`,
    );
    const counts = await first<Record<string, number>>(ctx.db, `SELECT SUM(status = 'active' AND ends_on >= ?) AS active, SUM(status = 'active' AND ends_on >= ? AND ends_on <= ?) AS expiring, SUM(status = 'active' AND ends_on < ?) AS expired, SUM(status = 'pending_payment') AS pending FROM memberships WHERE tenant_id = ?`, today, today, soon, today, a.tenantId);
    const checkinsToday = await first<{ n: number }>(ctx.db, "SELECT COUNT(*) AS n FROM membership_checkins WHERE tenant_id = ? AND date(created_at, '+8 hours') = ?", a.tenantId, today);
    return json({ members: rows.map((m) => memberView(m, today)), counts: { ...counts, checkinsToday: checkinsToday?.n ?? 0 } });
  });

  /** New member: waits as pending until the POS sale for the plan is recorded. */
  r.post("/api/v1/memberships", async (req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "memberships");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const plan = await first<{ days: number }>(ctx.db, "SELECT days FROM membership_plans WHERE id = ? AND tenant_id = ? AND active = 1", v.str(b, "planId"), a.tenantId);
    if (!plan) throw notFound("plan");
    const customerId = v.str(b, "customerId", { optional: true }) ?? null;
    const name = v.str(b, "memberName", { max: 120 });
    const id = uuid(), now = nowIso();
    await withNumber(async () => {
      const n = await nextCode(ctx, "memberships", a.tenantId, "MB");
      await ctx.db.batch([
        stmt(ctx.db, "INSERT INTO memberships (id, tenant_id, branch_id, seq, number, code, plan_id, customer_id, member_name, contact_number, pending_days, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          id, a.tenantId, branchId, n.seq, n.number, n.code, v.str(b, "planId"), customerId, name.trim(), v.str(b, "contactNumber", { optional: true, max: 40 }) ?? null, plan.days, a.userId, now, now),
        auditStmt(ctx, "membership.created", { type: "membership", id }),
      ]);
    });
    return json(memberView((await loadMembership(ctx, a.tenantId, "m.id = ?", id))!), 201);
  });

  /** Active passes for the app, so the front desk can check members in during a brownout. */
  r.get("/api/v1/memberships/offline-list", async (_req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "memberships");
    return json(await all(ctx.db, "SELECT m.id, m.code, m.number, m.member_name, m.status, m.starts_on, m.ends_on, m.visits_left, p.name AS plan_name FROM memberships m JOIN membership_plans p ON p.id = m.plan_id WHERE m.tenant_id = ? AND m.status = 'active' AND m.ends_on >= ?", a.tenantId, manilaDay(new Date(Date.now() - 86_400_000))));
  });

  r.get("/api/v1/memberships/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const m = await loadMembership(ctx, a.tenantId, "m.id = ?", p.id);
    if (!m) throw notFound("membership");
    const checkins = await all(ctx.db, "SELECT c.created_at, u.full_name AS by_user, b.name AS branch FROM membership_checkins c LEFT JOIN users u ON u.id = c.user_id LEFT JOIN branches b ON b.id = c.branch_id WHERE c.membership_id = ? ORDER BY c.created_at DESC LIMIT 60", p.id);
    const periods = await all(ctx.db, "SELECT starts_on, ends_on, sale_id, created_at FROM membership_periods WHERE membership_id = ? ORDER BY starts_on DESC", p.id);
    return json({ ...memberView(m), checkins, periods, business: await bizInfo(ctx, a.tenantId), reminder: `Hi ${m.member_name}! Your ${m.plan_name} at ${(await bizInfo(ctx, a.tenantId))?.name ?? "our gym"} ${m.ends_on && m.ends_on >= manilaDay() ? `ends on ${m.ends_on}` : "has ended"}. Renew at the front desk to keep training. See you!` });
  });

  /** Renew, or switch plan: the next sale for this member pays for it. */
  r.post("/api/v1/memberships/:id/renew", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const m = await loadMembership(ctx, a.tenantId, "m.id = ?", p.id);
    if (!m) throw notFound("membership");
    if (m.status === "cancelled") throw new HttpError(409, "cancelled", "This membership was cancelled.");
    const planId = v.str(b, "planId", { optional: true }) ?? m.plan_id;
    const plan = await first<{ days: number }>(ctx.db, "SELECT days FROM membership_plans WHERE id = ? AND tenant_id = ? AND active = 1", planId, a.tenantId);
    if (!plan) throw notFound("plan");
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE memberships SET plan_id = ?, pending_days = ?, updated_at = ? WHERE id = ?", planId, plan.days, nowIso(), p.id),
      auditStmt(ctx, "membership.renew_started", { type: "membership", id: p.id, after: { planId } }),
    ]);
    return json(memberView((await loadMembership(ctx, a.tenantId, "m.id = ?", p.id))!));
  });

  /**
   * Called after the sale for a new member or renewal is recorded. Safe to
   * repeat: the same sale never adds days twice.
   */
  r.post("/api/v1/memberships/:id/activate", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const saleId = v.str(b, "saleId");
    const m = await loadMembership(ctx, a.tenantId, "m.id = ?", p.id);
    if (!m) throw notFound("membership");
    if (await first(ctx.db, "SELECT 1 FROM membership_periods WHERE membership_id = ? AND sale_id = ?", p.id, saleId)) return json(memberView(m));
    if (!(await first(ctx.db, "SELECT 1 FROM sales WHERE id = ? AND tenant_id = ?", saleId, a.tenantId))) throw notFound("sale");
    const days = m.pending_days ?? m.plan_days;
    const period = membershipPeriod(days, manilaDay(), m.status === "active" ? m.ends_on : null);
    const now = nowIso();
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE memberships SET status = 'active', starts_on = CASE WHEN status = 'active' THEN starts_on ELSE ? END, ends_on = ?, visits_left = ?, pending_days = NULL, last_sale_id = ?, updated_at = ? WHERE id = ?", period.startsOn, period.endsOn, m.plan_visits, saleId, now, p.id),
      stmt(ctx.db, "INSERT INTO membership_periods (id, tenant_id, membership_id, sale_id, starts_on, ends_on, created_at) VALUES (?,?,?,?,?,?,?)", uuid(), a.tenantId, p.id, saleId, period.startsOn, period.endsOn, now),
      auditStmt(ctx, "membership.activated", { type: "membership", id: p.id, after: { ...period, saleId } }),
    ]);
    return json(memberView((await loadMembership(ctx, a.tenantId, "m.id = ?", p.id))!));
  });

  r.post("/api/v1/memberships/:id/checkin", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const m = await loadMembership(ctx, a.tenantId, "m.id = ?", p.id);
    if (!m) throw notFound("membership");
    const view = memberView(m);
    if (!view.can_check_in) throw new HttpError(409, "cannot_check_in", `${m.member_name}: ${view.state_label}.`, { state: view.state });
    const today = manilaDay();
    const already = await first<{ created_at: string }>(ctx.db, "SELECT created_at FROM membership_checkins WHERE membership_id = ? AND date(created_at, '+8 hours') = ? ORDER BY created_at DESC LIMIT 1", p.id, today);
    if (already && !v.bool(b, "again")) throw new HttpError(409, "already_checked_in", `${m.member_name} already checked in today.`, { at: already.created_at });
    const branchId = v.str(b, "branchId", { optional: true }) ?? null;
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO membership_checkins (id, tenant_id, membership_id, branch_id, user_id, created_at) VALUES (?,?,?,?,?,?)", uuid(), a.tenantId, p.id, branchId, a.userId, nowIso()),
      ...(m.visits_left !== null ? [stmt(ctx.db, "UPDATE memberships SET visits_left = visits_left - 1, updated_at = ? WHERE id = ?", nowIso(), p.id)] : []),
    ]);
    return json(memberView({ ...m, visits_left: m.visits_left !== null ? m.visits_left - 1 : null }));
  });

  r.post("/api/v1/memberships/:id/cancel", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const m = await loadMembership(ctx, a.tenantId, "m.id = ?", p.id);
    if (!m) throw notFound("membership");
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE memberships SET status = 'cancelled', updated_at = ? WHERE id = ?", nowIso(), p.id),
      auditStmt(ctx, "membership.cancelled", { type: "membership", id: p.id }),
    ]);
    return json({ ok: true });
  });

}
