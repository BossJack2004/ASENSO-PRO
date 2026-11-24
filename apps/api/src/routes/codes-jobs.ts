/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Asenso Codes and job orders.
 *
 * Codes: every printed stub, slip, pass, quotation and booking receipt has a
 * QR with an Asenso Code. GET /codes/:code tells the POS what was scanned and
 * where to open it. The public track page shows a customer the status of
 * their job without signing in, and nothing else.
 *
 * Job orders: received -> in progress -> ready -> claimed (or cancelled).
 * A deposit paid at drop-off goes into the open cash shift as a cash-in, and
 * at pick-up the sale counts it with the "deposit" payment method.
 */
import { JOB_STATUSES, JOB_STATUS_LABEL, PAYMENT_METHODS, canMoveJob, jobBalance, jobTotal, makeCode, codeNumber, parseCode, type JobLine, type JobStatus } from "@precodes/core";
import { all, first, stmt, uuid, nowIso, isUniqueViolation } from "../db.js";
import { HttpError, badRequest, json, notFound, readJson, v, type Router } from "../http.js";
import { assertBranch, auditStmt, changeFeedStmt, requireTenant, type Ctx } from "../context.js";
import { requireModule } from "../modules-gate.js";
import { loadDeposit, loadMembership, memberView } from "./deposits-members.js";
import { bookingView, quoteView } from "./quotes-bookings.js";
import { menuOrderView } from "./menu.js";

const peso = (c: number) => `₱${(c / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A deposit paid in cash goes into the cashier's open shift, so the drawer count stays right. */
export async function depositCashStmt(ctx: Ctx, tenantId: string, branchId: string, userId: string, method: string | null, amount: number, refId: string, reason: string) {
  if (method !== "cash" || amount <= 0) return [];
  const shift = await first<{ id: string }>(ctx.db, "SELECT id FROM cashier_shifts WHERE tenant_id = ? AND branch_id = ? AND cashier_id = ? AND status = 'open' ORDER BY opened_at DESC LIMIT 1", tenantId, branchId, userId);
  if (!shift) return [];
  return [stmt(ctx.db, "INSERT INTO cash_movements (id, tenant_id, shift_id, type, amount, reason, reference_id, user_id, created_at) VALUES (?,?,?, 'cash_in', ?,?,?,?,?)", uuid(), tenantId, shift.id, amount, reason, refId, userId, nowIso())];
}

/** Each line is a product or service from the catalog, so the pick-up sale prints a proper receipt. */
async function readLines(ctx: Ctx, tenantId: string, b: Record<string, unknown>): Promise<JobLine[]> {
  const raw = v.arr(b, "items", { optional: true, max: 50 });
  const out: JobLine[] = [];
  for (const l of raw) {
    const productId = v.str(l, "productId");
    const p = await first<{ name: string; selling_price: number }>(ctx.db, "SELECT name, selling_price FROM products WHERE id = ? AND tenant_id = ? AND archived_at IS NULL", productId, tenantId);
    if (!p) throw notFound("product");
    out.push({ productId, name: v.str(l, "name", { optional: true, max: 120 }) ?? p.name, quantity: v.num(l, "quantity", { positive: true }), unitPrice: v.int(l, "unitPrice", { optional: true, min: 0 }) ?? p.selling_price });
  }
  return out;
}

function shape(j: Record<string, any>) {
  const items = JSON.parse(j.items ?? "[]");
  return { ...j, items, balance: jobBalance(j.total, j.deposit_paid), status_label: JOB_STATUS_LABEL[j.status as JobStatus] };
}

/** The message sent when a job is ready. */
function readyMessage(business: string, j: Record<string, any>, trackUrl: string) {
  const bal = jobBalance(j.total, j.deposit_paid);
  return `Hi ${j.customer_name}! Your ${j.description || "order"} (${j.number}) at ${business} is ready for pick-up.${bal > 0 ? ` Balance: ${peso(bal)}.` : ""} Please bring your claim stub. Status: ${trackUrl}`;
}

export function registerCodesAndJobs(r: Router<Ctx>): void {
  const base = (ctx: Ctx) => (ctx.env.WEB_URL ?? "https://asensopro.online").replace(/\/+$/, "");
  const trackUrl = (ctx: Ctx, code: string) => `${base(ctx)}/t/${code}`;

  // What was scanned -----------------------------------------------------------
  r.get("/api/v1/codes/:code", async (_req, ctx, p) => {
    const a = requireTenant(ctx);
    const c = parseCode(decodeURIComponent(p.code));
    if (!c) throw new HttpError(404, "not_asenso_code", "This is not an AsensoPro code. Try it as a product barcode.");
    if (c.kind === "job_order") {
      const j = await first<Record<string, any>>(ctx.db, "SELECT * FROM job_orders WHERE code = ? AND tenant_id = ?", c.code, a.tenantId);
      if (!j) throw new HttpError(404, "code_not_found", "This code is not from this business, or it was mistyped.");
      return json({ kind: c.kind, id: j.id, number: j.number, status: j.status, title: `${j.number} · ${j.customer_name}`, record: shape(j) });
    }
    if (c.kind === "deposit") {
      const d = await loadDeposit(ctx, a.tenantId, "d.code = ?", c.code);
      if (d) return json({ kind: c.kind, id: d.id, number: d.number, status: d.status, title: `${d.number} · ${d.customer_name} · ${d.quantity - d.returned} ${d.type_name} out`, record: d });
    }
    if (c.kind === "membership") {
      const m = await loadMembership(ctx, a.tenantId, "m.code = ?", c.code);
      if (m) {
        const view = memberView(m);
        return json({ kind: c.kind, id: m.id, number: m.number, status: view.state, title: `${m.member_name} · ${view.state_label}`, record: view });
      }
    }
    if (c.kind === "quotation") {
      const q = await first<Record<string, any>>(ctx.db, "SELECT * FROM quotations WHERE code = ? AND tenant_id = ?", c.code, a.tenantId);
      if (q) { const view = quoteView(q); return json({ kind: c.kind, id: q.id, number: q.number, status: view.shown_status, title: `${q.number} · ${q.customer_name} · ${view.status_label}`, record: view }); }
    }
    if (c.kind === "booking") {
      const bk = await first<Record<string, any>>(ctx.db, "SELECT * FROM event_bookings WHERE code = ? AND tenant_id = ?", c.code, a.tenantId);
      if (bk) return json({ kind: c.kind, id: bk.id, number: bk.number, status: bk.status, title: `${bk.number} · ${bk.title} · ${bk.event_date}`, record: bookingView(bk) });
    }
    if (c.kind === "menu_order") {
      const o = await first<Record<string, any>>(ctx.db, "SELECT * FROM menu_orders WHERE code = ? AND tenant_id = ?", c.code, a.tenantId);
      if (o) {
        const view = menuOrderView(o);
        const label = ({ pending: "waiting for payment", paid: "already paid", cancelled: "cancelled", expired: "expired" } as Record<string, string>)[view.state];
        return json({ kind: c.kind, id: o.id, number: o.number, status: view.state, title: `${o.number}${o.table_label ? ` · ${o.table_label}` : ""} · ${label}`, record: view });
      }
    }
    throw new HttpError(404, "code_not_found", "This code is not from this business, or it was mistyped.");
  });

  // Public: a customer checks their job. Shows only what is on their stub.
  r.get("/api/v1/public/track/:code", async (_req, ctx, p) => {
    const c = parseCode(decodeURIComponent(p.code));
    if (c?.kind === "membership") {
      const m = await first<Record<string, any>>(ctx.db, "SELECT m.number, m.member_name, m.status, m.starts_on, m.ends_on, m.visits_left, p.name AS plan_name, b.name AS business FROM memberships m JOIN membership_plans p ON p.id = m.plan_id JOIN businesses b ON b.tenant_id = m.tenant_id WHERE m.code = ?", c.code);
      if (!m) throw notFound("code");
      const view = memberView(m);
      return json({ kind: "membership", number: m.number, firstName: String(m.member_name).split(" ")[0], plan: m.plan_name, statusLabel: view.state_label, state: view.state, endsOn: m.ends_on, visitsLeft: m.visits_left, business: m.business });
    }
    if (c?.kind === "quotation") {
      const q = await first<Record<string, any>>(ctx.db, "SELECT q.number, q.customer_name, q.items, q.subtotal, q.discount, q.total, q.valid_until, q.notes, q.terms, q.status, q.accepted_at, q.created_at, b.name AS business, b.address, b.contact_number AS business_contact FROM quotations q JOIN businesses b ON b.tenant_id = q.tenant_id WHERE q.code = ?", c.code);
      if (!q) throw notFound("code");
      const view = quoteView(q);
      return json({ kind: "quotation", number: q.number, customerName: q.customer_name, items: view.items, subtotal: q.subtotal, discount: q.discount, total: q.total, validUntil: q.valid_until, notes: q.notes, terms: q.terms, status: view.shown_status, statusLabel: view.shown_status === "sent" || view.shown_status === "draft" ? "Waiting for your answer" : view.status_label, createdAt: q.created_at, business: q.business, address: q.address, businessContact: q.business_contact });
    }
    if (c?.kind === "booking") {
      const bk = await first<Record<string, any>>(ctx.db, "SELECT e.number, e.title, e.event_date, e.event_time, e.venue, e.pax, e.status, e.total, e.deposit_paid, b.name AS business FROM event_bookings e JOIN businesses b ON b.tenant_id = e.tenant_id WHERE e.code = ?", c.code);
      if (!bk) throw notFound("code");
      return json({ kind: "booking", number: bk.number, title: bk.title, eventDate: bk.event_date, eventTime: bk.event_time, venue: bk.venue, pax: bk.pax, status: bk.status, statusLabel: { reserved: "Reserved", confirmed: "Confirmed", completed: "Done", cancelled: "Cancelled" }[bk.status as string], balance: Math.max(0, bk.total - bk.deposit_paid), business: bk.business });
    }
    if (!c || c.kind !== "job_order") throw notFound("code");
    const j = await first<Record<string, any>>(
      ctx.db,
      "SELECT j.number, j.status, j.description, j.promised_at, j.ready_at, j.claimed_at, j.total, j.deposit_paid, b.name AS business, br.name AS branch, br.address AS branch_address FROM job_orders j JOIN businesses b ON b.tenant_id = j.tenant_id JOIN branches br ON br.id = j.branch_id WHERE j.code = ?",
      c.code,
    );
    if (!j) throw notFound("code");
    return json({ kind: "job_order", number: j.number, status: j.status, statusLabel: JOB_STATUS_LABEL[j.status as JobStatus], description: j.description, promisedAt: j.promised_at, readyAt: j.ready_at, claimedAt: j.claimed_at, balance: jobBalance(j.total, j.deposit_paid), business: j.business, branch: j.branch, branchAddress: j.branch_address });
  });

  // Job orders -------------------------------------------------------------------
  r.get("/api/v1/job-orders", async (req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "job_orders");
    const u = new URL(req.url).searchParams;
    const branchId = u.get("branchId");
    if (!branchId) throw badRequest("branchId is required");
    await assertBranch(ctx, a, branchId);
    const status = u.get("status");
    const q = u.get("q")?.trim();
    const rows = await all<Record<string, any>>(
      ctx.db,
      `SELECT * FROM job_orders WHERE tenant_id = ? AND branch_id = ?
         AND (? IS NULL OR status = ? OR (? = 'open' AND status IN ('received','in_progress','ready')))
         AND (? IS NULL OR number LIKE ? OR customer_name LIKE ? OR contact_number LIKE ?)
       ORDER BY CASE status WHEN 'ready' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'received' THEN 2 ELSE 3 END, COALESCE(promised_at, created_at) LIMIT 300`,
      a.tenantId, branchId, status, status, status, q ?? null, `%${q}%`, `%${q}%`, `%${q}%`,
    );
    const counts = await all<{ status: string; n: number }>(ctx.db, "SELECT status, COUNT(*) AS n FROM job_orders WHERE tenant_id = ? AND branch_id = ? AND status IN ('received','in_progress','ready') GROUP BY status", a.tenantId, branchId);
    return json({ jobs: rows.map(shape), counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) });
  });

  r.post("/api/v1/job-orders", async (req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "job_orders");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const items = await readLines(ctx, a.tenantId, b);
    const total = jobTotal(items);
    const customerId = v.str(b, "customerId", { optional: true }) ?? null;
    let name = v.str(b, "customerName", { optional: true, max: 120 });
    let contact: string | null = v.str(b, "contactNumber", { optional: true, max: 40 }) ?? null;
    if (customerId) {
      const c = await first<{ name: string; contact_number: string | null }>(ctx.db, "SELECT name, contact_number FROM customers WHERE id = ? AND tenant_id = ?", customerId, a.tenantId);
      if (!c) throw notFound("customer");
      name ??= c.name;
      contact ??= c.contact_number;
    }
    if (!name || name.trim().length < 1) throw badRequest("customerName is required");
    const deposit = v.int(b, "deposit", { optional: true, min: 0 }) ?? 0;
    const depositMethod = deposit ? v.oneOf(b, "depositMethod", PAYMENT_METHODS.filter((m) => m !== "credit" && m !== "deposit")) : null;
    const promisedAt = v.str(b, "promisedAt", { optional: true }) ?? null;
    if (promisedAt && Number.isNaN(Date.parse(promisedAt))) throw badRequest("promisedAt must be a date");
    const id = v.str(b, "id", { optional: true, max: 64 }) ?? uuid();
    const now = nowIso();
    for (let attempt = 0; attempt < 3; attempt++) {
      const seq = ((await first<{ m: number }>(ctx.db, "SELECT COALESCE(MAX(seq), 0) AS m FROM job_orders WHERE tenant_id = ?", a.tenantId))?.m ?? 0) + 1;
      const number = codeNumber("JO", seq);
      const code = makeCode("JO", seq);
      try {
        await ctx.db.batch([
          stmt(ctx.db, "INSERT INTO job_orders (id, tenant_id, branch_id, seq, number, code, customer_id, customer_name, contact_number, description, items, total, deposit_paid, deposit_method, deposit_reference, promised_at, notes, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            id, a.tenantId, branchId, seq, number, code, customerId, name.trim(), contact, v.str(b, "description", { optional: true, max: 300 }) ?? null, JSON.stringify(items), total, deposit, depositMethod, v.str(b, "depositReference", { optional: true, max: 80 }) ?? null, promisedAt, v.str(b, "notes", { optional: true, max: 500 }) ?? null, a.userId, now, now),
          stmt(ctx.db, "INSERT INTO job_order_events (id, tenant_id, job_order_id, status, note, user_id, created_at) VALUES (?,?,?, 'received', ?,?,?)", uuid(), a.tenantId, id, deposit ? `Deposit ${peso(deposit)} (${depositMethod})` : null, a.userId, now),
          ...(await depositCashStmt(ctx, a.tenantId, branchId, a.userId, depositMethod, deposit, id, `Deposit ${number}`)),
          auditStmt(ctx, "job_order.created", { type: "job_order", id, after: { number, total, deposit } }),
          changeFeedStmt(ctx, a.tenantId, "job_order", id),
        ]);
        const j = await first<Record<string, any>>(ctx.db, "SELECT * FROM job_orders WHERE id = ?", id);
        return json({ ...shape(j!), trackUrl: trackUrl(ctx, code) }, 201);
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
        const same = await first<Record<string, any>>(ctx.db, "SELECT * FROM job_orders WHERE id = ? AND tenant_id = ?", id, a.tenantId);
        if (same) return json({ ...shape(same), trackUrl: trackUrl(ctx, same.code) }); // retried from a device
      }
    }
    throw new HttpError(409, "busy", "Many job orders at once. Try again.");
  });

  r.get("/api/v1/job-orders/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const j = await first<Record<string, any>>(ctx.db, "SELECT * FROM job_orders WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!j) throw notFound("job order");
    const events = await all(ctx.db, "SELECT e.status, e.note, e.created_at, u.full_name AS by_user FROM job_order_events e LEFT JOIN users u ON u.id = e.user_id WHERE e.job_order_id = ? ORDER BY e.created_at", p.id);
    const biz = await first<{ name: string; address: string; contact_number: string }>(ctx.db, "SELECT name, address, contact_number FROM businesses WHERE tenant_id = ?", a.tenantId);
    return json({ ...shape(j), events, trackUrl: trackUrl(ctx, j.code), business: biz, readyMessage: readyMessage(biz?.name ?? "our shop", j, trackUrl(ctx, j.code)) });
  });

  r.post("/api/v1/job-orders/:id/status", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const to = v.oneOf(b, "status", JOB_STATUSES.filter((s) => s !== "claimed"));
    const j = await first<Record<string, any>>(ctx.db, "SELECT * FROM job_orders WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!j) throw notFound("job order");
    if (j.status === to) return json(shape(j));
    if (!canMoveJob(j.status, to)) throw new HttpError(409, "bad_status", `A job that is ${JOB_STATUS_LABEL[j.status as JobStatus].toLowerCase()} cannot be marked ${JOB_STATUS_LABEL[to].toLowerCase()}.`);
    const now = nowIso();
    await ctx.db.batch([
      stmt(ctx.db, `UPDATE job_orders SET status = ?, ready_at = CASE WHEN ? = 'ready' THEN ? ELSE ready_at END, updated_at = ? WHERE id = ?`, to, to, now, now, p.id),
      stmt(ctx.db, "INSERT INTO job_order_events (id, tenant_id, job_order_id, status, note, user_id, created_at) VALUES (?,?,?,?,?,?,?)", uuid(), a.tenantId, p.id, to, v.str(b, "note", { optional: true, max: 300 }) ?? null, a.userId, now),
      auditStmt(ctx, "job_order.status", { type: "job_order", id: p.id, before: { status: j.status }, after: { status: to } }),
      changeFeedStmt(ctx, a.tenantId, "job_order", p.id),
    ]);
    const biz = await first<{ name: string }>(ctx.db, "SELECT name FROM businesses WHERE tenant_id = ?", a.tenantId);
    const after = { ...j, status: to };
    return json({ ...shape(after), readyMessage: to === "ready" ? readyMessage(biz?.name ?? "our shop", after, trackUrl(ctx, j.code)) : undefined });
  });

  /** Edit what is on the job before it is claimed (more kilos, added parts). */
  r.patch("/api/v1/job-orders/:id", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const j = await first<Record<string, any>>(ctx.db, "SELECT * FROM job_orders WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!j) throw notFound("job order");
    if (j.status === "claimed" || j.status === "cancelled") throw new HttpError(409, "job_closed", "This job is closed.");
    const items = b.items ? await readLines(ctx, a.tenantId, b) : JSON.parse(j.items);
    const extra = v.int(b, "addDeposit", { optional: true, min: 1 }) ?? 0;
    const method = extra ? v.oneOf(b, "depositMethod", PAYMENT_METHODS.filter((m) => m !== "credit" && m !== "deposit")) : null;
    const now = nowIso();
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE job_orders SET items = ?, total = ?, description = COALESCE(?, description), promised_at = COALESCE(?, promised_at), notes = COALESCE(?, notes), deposit_paid = deposit_paid + ?, deposit_method = COALESCE(?, deposit_method), updated_at = ? WHERE id = ?",
        JSON.stringify(items), jobTotal(items), v.str(b, "description", { optional: true, max: 300 }) ?? null, v.str(b, "promisedAt", { optional: true }) ?? null, v.str(b, "notes", { optional: true, max: 500 }) ?? null, extra, method, now, p.id),
      ...(extra ? [stmt(ctx.db, "INSERT INTO job_order_events (id, tenant_id, job_order_id, status, note, user_id, created_at) VALUES (?,?,?,?,?,?,?)", uuid(), a.tenantId, p.id, j.status, `Added deposit ${peso(extra)} (${method})`, a.userId, now)] : []),
      ...(await depositCashStmt(ctx, a.tenantId, j.branch_id, a.userId, method, extra, p.id, `Deposit ${j.number}`)),
      auditStmt(ctx, "job_order.updated", { type: "job_order", id: p.id, before: { total: j.total }, after: { total: jobTotal(items), addDeposit: extra } }),
      changeFeedStmt(ctx, a.tenantId, "job_order", p.id),
    ]);
    return json(shape((await first<Record<string, any>>(ctx.db, "SELECT * FROM job_orders WHERE id = ?", p.id))!));
  });

  /**
   * Marks a job claimed after its sale is recorded. The tablet sends this
   * through the offline queue right after the sale, so it may arrive late.
   */
  r.post("/api/v1/job-orders/:id/claim", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const saleId = v.str(b, "saleId", { optional: true }) ?? null;
    const j = await first<Record<string, any>>(ctx.db, "SELECT * FROM job_orders WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!j) throw notFound("job order");
    if (j.status === "claimed") return json(shape(j));
    if (j.status === "cancelled") throw new HttpError(409, "job_closed", "This job was cancelled.");
    if (saleId && !(await first(ctx.db, "SELECT 1 FROM sales WHERE id = ? AND tenant_id = ?", saleId, a.tenantId))) throw notFound("sale");
    const now = nowIso();
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE job_orders SET status = 'claimed', claimed_at = ?, sale_id = COALESCE(?, sale_id), updated_at = ? WHERE id = ?", now, saleId, now, p.id),
      stmt(ctx.db, "INSERT INTO job_order_events (id, tenant_id, job_order_id, status, note, user_id, created_at) VALUES (?,?,?, 'claimed', ?,?,?)", uuid(), a.tenantId, p.id, saleId ? "Paid and released" : "Released", a.userId, now),
      auditStmt(ctx, "job_order.claimed", { type: "job_order", id: p.id, after: { saleId } }),
      changeFeedStmt(ctx, a.tenantId, "job_order", p.id),
    ]);
    return json(shape({ ...j, status: "claimed", claimed_at: now, sale_id: saleId ?? j.sale_id }));
  });
}

/**
 * Uses up the deposit on the job order or event booking a sale came from. Like palista, this
 * never rejects a sale (it may have been made offline hours ago); anything
 * that does not add up is written to the audit log for the owner to see.
 */
export async function depositPaymentStmts(ctx: Ctx, tenantId: string, depositFrom: { type?: string; id?: string } | undefined, amount: number, saleId: string) {
  if (amount <= 0) return [];
  const table = depositFrom?.type === "job_order" ? "job_orders" : depositFrom?.type === "booking" ? "event_bookings" : null;
  const j = table && depositFrom?.id
    ? await first<{ deposit_paid: number; deposit_applied: number }>(ctx.db, `SELECT deposit_paid, deposit_applied FROM ${table} WHERE id = ? AND tenant_id = ?`, depositFrom.id, tenantId)
    : null;
  if (!j || amount > j.deposit_paid - j.deposit_applied) {
    return [auditStmt(ctx, "sale.deposit_mismatch", { type: "sale", id: saleId, after: { depositFrom, amount, available: j ? j.deposit_paid - j.deposit_applied : 0 } })];
  }
  return [stmt(ctx.db, `UPDATE ${table} SET deposit_applied = deposit_applied + ?, sale_id = ?, updated_at = ? WHERE id = ?`, amount, saleId, nowIso(), depositFrom!.id)];
}
