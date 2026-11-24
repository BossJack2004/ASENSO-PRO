/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Quotations and event bookings.
 *
 * Quotation: products at quoted prices, a discount, a valid-until date and
 * terms. Sent to the customer as a PDF or a link (/t/<code>) where they can
 * accept it. Then it becomes a sale at the POS, a job order, or a booking.
 *
 * Event booking: a date (catering, function hall, cottage), lines and a
 * deposit. Cash deposits go into the open shift. On the day, the balance is
 * paid at the POS with the deposit counted, and the booking is completed.
 */
import { BOOKING_STATUSES, QUOTE_STATUS_LABEL, PAYMENT_METHODS, codeNumber, jobTotal, makeCode, manilaDay, quoteStatus, quoteTotals, type CodePrefix, type JobLine } from "@precodes/core";
import { all, first, stmt, uuid, nowIso, isUniqueViolation } from "../db.js";
import { HttpError, badRequest, json, notFound, readJson, v, type Router } from "../http.js";
import { assertBranch, auditStmt, changeFeedStmt, requireTenant, type Ctx } from "../context.js";
import { requireModule } from "../modules-gate.js";
import { depositCashStmt } from "./codes-jobs.js";

const peso = (c: number) => `₱${(c / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const CASH_METHODS = PAYMENT_METHODS.filter((m) => m !== "credit" && m !== "deposit");

async function readLines(ctx: Ctx, tenantId: string, raw: Record<string, unknown>[]): Promise<JobLine[]> {
  const out: JobLine[] = [];
  for (const l of raw) {
    const productId = v.str(l, "productId");
    const p = await first<{ name: string; selling_price: number }>(ctx.db, "SELECT name, selling_price FROM products WHERE id = ? AND tenant_id = ? AND archived_at IS NULL", productId, tenantId);
    if (!p) throw notFound("product");
    out.push({ productId, name: v.str(l, "name", { optional: true, max: 160 }) ?? p.name, quantity: v.num(l, "quantity", { positive: true }), unitPrice: v.int(l, "unitPrice", { optional: true, min: 0 }) ?? p.selling_price });
  }
  return out;
}

async function numbered<T>(ctx: Ctx, table: string, tenantId: string, prefix: CodePrefix, insert: (n: { seq: number; number: string; code: string }) => Promise<T>): Promise<T> {
  for (let i = 0; i < 3; i++) {
    const seq = ((await first<{ m: number }>(ctx.db, `SELECT COALESCE(MAX(seq), 0) AS m FROM ${table} WHERE tenant_id = ?`, tenantId))?.m ?? 0) + 1;
    try {
      return await insert({ seq, number: codeNumber(prefix, seq), code: makeCode(prefix, seq) });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  throw new HttpError(409, "busy", "Many at once. Try again.");
}

async function customerFields(ctx: Ctx, tenantId: string, b: Record<string, unknown>) {
  const customerId = v.str(b, "customerId", { optional: true }) ?? null;
  let name = v.str(b, "customerName", { optional: true, max: 120 });
  let contact: string | null = v.str(b, "contactNumber", { optional: true, max: 40 }) ?? null;
  if (customerId) {
    const c = await first<{ name: string; contact_number: string | null }>(ctx.db, "SELECT name, contact_number FROM customers WHERE id = ? AND tenant_id = ?", customerId, tenantId);
    if (!c) throw notFound("customer");
    name ??= c.name;
    contact ??= c.contact_number;
  }
  if (!name?.trim()) throw badRequest("customerName is required");
  return { customerId, name: name.trim(), contact };
}

const biz = (ctx: Ctx, tenantId: string) => first<{ name: string; address: string; contact_number: string; email: string }>(ctx.db, "SELECT name, address, contact_number, email FROM businesses WHERE tenant_id = ?", tenantId);

export function quoteView(q: Record<string, any>, today = manilaDay()) {
  const shown = quoteStatus(q.status, q.valid_until, today);
  return { ...q, items: typeof q.items === "string" ? JSON.parse(q.items) : q.items, shown_status: shown, status_label: QUOTE_STATUS_LABEL[shown] };
}

export function bookingView(b: Record<string, any>) {
  return { ...b, items: typeof b.items === "string" ? JSON.parse(b.items) : b.items, balance: Math.max(0, b.total - b.deposit_paid) };
}

export function registerQuotesAndBookings(r: Router<Ctx>): void {
  const link = (ctx: Ctx, code: string) => `${(ctx.env.WEB_URL ?? "https://asensopro.online").replace(/\/+$/, "")}/t/${code}`;

  // Quotations ---------------------------------------------------------------------
  r.get("/api/v1/quotations", async (req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "quotations");
    const u = new URL(req.url).searchParams;
    const status = u.get("status") ?? "open";
    const q = u.get("q")?.trim() || null;
    const rows = await all<Record<string, any>>(
      ctx.db,
      `SELECT * FROM quotations WHERE tenant_id = ?
         AND (? = 'all' OR status = ? OR (? = 'open' AND status IN ('draft','sent','accepted')))
         AND (? IS NULL OR number LIKE ? OR customer_name LIKE ? OR contact_number LIKE ?)
       ORDER BY created_at DESC LIMIT 300`,
      a.tenantId, status, status, status, q, `%${q}%`, `%${q}%`, `%${q}%`,
    );
    const sums = await first<Record<string, number>>(ctx.db, "SELECT COALESCE(SUM(CASE WHEN status IN ('draft','sent') THEN total END), 0) AS pending, COALESCE(SUM(CASE WHEN status = 'accepted' THEN total END), 0) AS accepted, SUM(status = 'accepted') AS accepted_count FROM quotations WHERE tenant_id = ?", a.tenantId);
    return json({ quotations: rows.map((x) => quoteView(x)), totals: sums });
  });

  r.post("/api/v1/quotations", async (req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "quotations");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const c = await customerFields(ctx, a.tenantId, b);
    const items = await readLines(ctx, a.tenantId, v.arr(b, "items", { max: 200 }));
    if (!items.length) throw badRequest("add at least one item");
    const t = quoteTotals(items, v.int(b, "discount", { optional: true, min: 0 }) ?? 0);
    const validUntil = v.str(b, "validUntil", { optional: true }) ?? null;
    if (validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) throw badRequest("validUntil must be YYYY-MM-DD");
    const id = uuid(), now = nowIso();
    await numbered(ctx, "quotations", a.tenantId, "QT", (n) => ctx.db.batch([
      stmt(ctx.db, "INSERT INTO quotations (id, tenant_id, branch_id, seq, number, code, customer_id, customer_name, contact_number, email, items, subtotal, discount, total, valid_until, notes, terms, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        id, a.tenantId, branchId, n.seq, n.number, n.code, c.customerId, c.name, c.contact, v.str(b, "email", { optional: true, max: 120 }) ?? null, JSON.stringify(items), t.subtotal, t.discount, t.total, validUntil, v.str(b, "notes", { optional: true, max: 1000 }) ?? null, v.str(b, "terms", { optional: true, max: 2000 }) ?? null, a.userId, now, now),
      auditStmt(ctx, "quotation.created", { type: "quotation", id, after: { number: n.number, total: t.total } }),
    ]));
    return json(quoteView((await first<Record<string, any>>(ctx.db, "SELECT * FROM quotations WHERE id = ?", id))!), 201);
  });

  r.get("/api/v1/quotations/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const q = await first<Record<string, any>>(ctx.db, "SELECT * FROM quotations WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!q) throw notFound("quotation");
    const b = await biz(ctx, a.tenantId);
    const url = link(ctx, q.code);
    return json({ ...quoteView(q), business: b, link: url, message: `Hi ${q.customer_name}! Here is our quotation ${q.number} for ${peso(q.total)}${q.valid_until ? `, valid until ${q.valid_until}` : ""}. View and accept it here: ${url}. ${b?.name ?? ""}`.trim() });
  });

  r.patch("/api/v1/quotations/:id", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const q = await first<Record<string, any>>(ctx.db, "SELECT * FROM quotations WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!q) throw notFound("quotation");
    if (!["draft", "sent"].includes(q.status)) throw new HttpError(409, "quote_locked", "Only a draft or sent quotation can be changed. Make a new one.");
    const items = b.items ? await readLines(ctx, a.tenantId, v.arr(b, "items", { max: 200 })) : JSON.parse(q.items);
    const t = quoteTotals(items, v.int(b, "discount", { optional: true, min: 0 }) ?? q.discount);
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE quotations SET items = ?, subtotal = ?, discount = ?, total = ?, valid_until = COALESCE(?, valid_until), notes = COALESCE(?, notes), terms = COALESCE(?, terms), updated_at = ? WHERE id = ?",
        JSON.stringify(items), t.subtotal, t.discount, t.total, v.str(b, "validUntil", { optional: true }) ?? null, v.str(b, "notes", { optional: true, max: 1000 }) ?? null, v.str(b, "terms", { optional: true, max: 2000 }) ?? null, nowIso(), p.id),
      auditStmt(ctx, "quotation.updated", { type: "quotation", id: p.id, before: { total: q.total }, after: { total: t.total } }),
    ]);
    return json(quoteView((await first<Record<string, any>>(ctx.db, "SELECT * FROM quotations WHERE id = ?", p.id))!));
  });

  r.post("/api/v1/quotations/:id/status", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const to = v.oneOf(b, "status", ["sent", "accepted", "declined", "cancelled"] as const);
    const q = await first<Record<string, any>>(ctx.db, "SELECT * FROM quotations WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!q) throw notFound("quotation");
    if (q.status === "converted" || q.status === "cancelled") throw new HttpError(409, "quote_closed", "This quotation is closed.");
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE quotations SET status = ?, accepted_at = CASE WHEN ? = 'accepted' THEN ? ELSE accepted_at END, updated_at = ? WHERE id = ?", to, to, nowIso(), nowIso(), p.id),
      auditStmt(ctx, "quotation.status", { type: "quotation", id: p.id, before: { status: q.status }, after: { status: to } }),
    ]);
    return json(quoteView({ ...q, status: to }));
  });

  /** Printing, repairs: an accepted quote becomes a job order with the same lines. */
  r.post("/api/v1/quotations/:id/to-job-order", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "job_orders");
    const b = await readJson(req);
    const q = await first<Record<string, any>>(ctx.db, "SELECT * FROM quotations WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!q) throw notFound("quotation");
    if (q.status === "converted" || q.status === "cancelled") throw new HttpError(409, "quote_closed", "This quotation is closed.");
    const items: JobLine[] = JSON.parse(q.items);
    if (q.discount) throw new HttpError(409, "quote_has_discount", "Job orders do not carry a discount. Sell it at the POS instead, or remove the discount.");
    const deposit = v.int(b, "deposit", { optional: true, min: 0 }) ?? 0;
    const method = deposit ? v.oneOf(b, "depositMethod", CASH_METHODS) : null;
    const id = uuid(), now = nowIso();
    const n = await numbered(ctx, "job_orders", a.tenantId, "JO", async (n) => {
      await ctx.db.batch([
        stmt(ctx.db, "INSERT INTO job_orders (id, tenant_id, branch_id, seq, number, code, customer_id, customer_name, contact_number, description, items, total, deposit_paid, deposit_method, promised_at, notes, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          id, a.tenantId, q.branch_id, n.seq, n.number, n.code, q.customer_id, q.customer_name, q.contact_number, v.str(b, "description", { optional: true, max: 300 }) ?? `From ${q.number}`, q.items, jobTotal(items), deposit, method, v.str(b, "promisedAt", { optional: true }) ?? null, q.notes, a.userId, now, now),
        stmt(ctx.db, "INSERT INTO job_order_events (id, tenant_id, job_order_id, status, note, user_id, created_at) VALUES (?,?,?, 'received', ?,?,?)", uuid(), a.tenantId, id, `From quotation ${q.number}`, a.userId, now),
        stmt(ctx.db, "UPDATE quotations SET status = 'converted', converted_type = 'job_order', converted_id = ?, updated_at = ? WHERE id = ?", id, now, p.id),
        ...(await depositCashStmt(ctx, a.tenantId, q.branch_id, a.userId, method, deposit, id, `Deposit ${n.number}`)),
        auditStmt(ctx, "quotation.converted", { type: "quotation", id: p.id, after: { jobOrderId: id } }),
        changeFeedStmt(ctx, a.tenantId, "job_order", id),
      ]);
      return n;
    });
    return json({ jobOrderId: id, number: n.number }, 201);
  });

  /** Catering: an accepted quote becomes an event booking. */
  r.post("/api/v1/quotations/:id/to-booking", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "event_bookings");
    const b = await readJson(req);
    const q = await first<Record<string, any>>(ctx.db, "SELECT * FROM quotations WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!q) throw notFound("quotation");
    if (q.status === "converted" || q.status === "cancelled") throw new HttpError(409, "quote_closed", "This quotation is closed.");
    if (q.discount) throw new HttpError(409, "quote_has_discount", "Bookings do not carry a discount yet. Adjust the line prices on the quotation instead.");
    const id = await createBooking(ctx, a, { ...b, branchId: q.branch_id, customerId: q.customer_id ?? undefined, customerName: q.customer_name, contactNumber: q.contact_number ?? undefined, items: JSON.parse(q.items), notes: b.notes ?? q.notes }, p.id);
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE quotations SET status = 'converted', converted_type = 'booking', converted_id = ?, updated_at = ? WHERE id = ?", id, nowIso(), p.id),
      auditStmt(ctx, "quotation.converted", { type: "quotation", id: p.id, after: { bookingId: id } }),
    ]);
    return json(bookingView((await first<Record<string, any>>(ctx.db, "SELECT * FROM event_bookings WHERE id = ?", id))!), 201);
  });

  // Public: the customer views and accepts a quotation from its link.
  r.post("/api/v1/public/quotes/:code/accept", async (req, ctx, p) => {
    const b = await readJson(req);
    const q = await first<Record<string, any>>(ctx.db, "SELECT * FROM quotations WHERE code = ?", decodeURIComponent(p.code).toUpperCase());
    if (!q) throw notFound("quotation");
    const shown = quoteStatus(q.status, q.valid_until, manilaDay());
    if (shown === "accepted") return json({ ok: true, already: true });
    if (shown !== "sent" && shown !== "draft") throw new HttpError(409, "quote_closed", shown === "expired" ? "This quotation has expired. Ask the shop for a new one." : "This quotation can no longer be accepted.");
    const name = v.str(b, "name", { max: 120 });
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE quotations SET status = 'accepted', accepted_at = ?, accepted_name = ?, updated_at = ? WHERE id = ?", nowIso(), name, nowIso(), q.id),
      auditStmt(ctx, "quotation.accepted_online", { type: "quotation", id: q.id, tenantId: q.tenant_id, actorType: "system", after: { acceptedOnlineBy: name } }),
    ]);
    return json({ ok: true });
  });

  // Event bookings ----------------------------------------------------------------
  r.get("/api/v1/event-bookings", async (req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "event_bookings");
    const u = new URL(req.url).searchParams;
    const month = u.get("month"); // YYYY-MM for the calendar
    const today = manilaDay();
    const rows = await all<Record<string, any>>(
      ctx.db,
      month
        ? "SELECT * FROM event_bookings WHERE tenant_id = ? AND substr(event_date, 1, 7) = ? ORDER BY event_date, event_time"
        : "SELECT * FROM event_bookings WHERE tenant_id = ? AND status IN ('reserved','confirmed') AND event_date >= ? ORDER BY event_date, event_time LIMIT 300",
      a.tenantId, month ?? today,
    );
    const sums = await first<Record<string, number>>(ctx.db, "SELECT COUNT(*) AS upcoming, COALESCE(SUM(deposit_paid - deposit_applied), 0) AS deposits_held, COALESCE(SUM(total - deposit_paid), 0) AS balances FROM event_bookings WHERE tenant_id = ? AND status IN ('reserved','confirmed') AND event_date >= ?", a.tenantId, today);
    return json({ bookings: rows.map(bookingView), totals: sums });
  });

  r.post("/api/v1/event-bookings", async (req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "event_bookings");
    const b = await readJson(req);
    const id = await createBooking(ctx, a, b, null);
    return json(bookingView((await first<Record<string, any>>(ctx.db, "SELECT * FROM event_bookings WHERE id = ?", id))!), 201);
  });

  r.get("/api/v1/event-bookings/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const bk = await first<Record<string, any>>(ctx.db, "SELECT * FROM event_bookings WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!bk) throw notFound("booking");
    const b = await biz(ctx, a.tenantId);
    // Same date, so the owner sees a clash before confirming.
    const sameDay = await all(ctx.db, "SELECT id, number, title, event_time, venue FROM event_bookings WHERE tenant_id = ? AND event_date = ? AND id != ? AND status IN ('reserved','confirmed')", a.tenantId, bk.event_date, p.id);
    const view = bookingView(bk);
    return json({ ...view, business: b, sameDay, link: link(ctx, bk.code), message: `Hi ${bk.customer_name}! This confirms ${bk.title} on ${bk.event_date}${bk.event_time ? ` at ${bk.event_time}` : ""} (${bk.number}). Deposit received: ${peso(bk.deposit_paid)}. Balance: ${peso(view.balance)}. ${b?.name ?? ""}`.trim() });
  });

  r.patch("/api/v1/event-bookings/:id", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const bk = await first<Record<string, any>>(ctx.db, "SELECT * FROM event_bookings WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!bk) throw notFound("booking");
    if (bk.status === "completed" || bk.status === "cancelled") throw new HttpError(409, "booking_closed", "This booking is closed.");
    const items = b.items ? await readLines(ctx, a.tenantId, v.arr(b, "items", { max: 200 })) : JSON.parse(bk.items);
    const extra = v.int(b, "addDeposit", { optional: true, min: 1 }) ?? 0;
    const method = extra ? v.oneOf(b, "depositMethod", CASH_METHODS) : null;
    const eventDate = v.str(b, "eventDate", { optional: true }) ?? null;
    if (eventDate && !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) throw badRequest("eventDate must be YYYY-MM-DD");
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE event_bookings SET items = ?, total = ?, event_date = COALESCE(?, event_date), event_time = COALESCE(?, event_time), venue = COALESCE(?, venue), pax = COALESCE(?, pax), title = COALESCE(?, title), notes = COALESCE(?, notes), deposit_paid = deposit_paid + ?, deposit_method = COALESCE(?, deposit_method), updated_at = ? WHERE id = ?",
        JSON.stringify(items), jobTotal(items), eventDate, v.str(b, "eventTime", { optional: true, max: 20 }) ?? null, v.str(b, "venue", { optional: true, max: 200 }) ?? null, v.int(b, "pax", { optional: true, min: 1 }) ?? null, v.str(b, "title", { optional: true, max: 120 }) ?? null, v.str(b, "notes", { optional: true, max: 1000 }) ?? null, extra, method, nowIso(), p.id),
      ...(await depositCashStmt(ctx, a.tenantId, bk.branch_id, a.userId, method, extra, p.id, `Deposit ${bk.number}`)),
      auditStmt(ctx, "booking.updated", { type: "event_booking", id: p.id, after: { addDeposit: extra, eventDate } }),
    ]);
    return json(bookingView((await first<Record<string, any>>(ctx.db, "SELECT * FROM event_bookings WHERE id = ?", p.id))!));
  });

  r.post("/api/v1/event-bookings/:id/status", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const to = v.oneOf(b, "status", BOOKING_STATUSES.filter((s) => s !== "completed"));
    const bk = await first<Record<string, any>>(ctx.db, "SELECT status FROM event_bookings WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!bk) throw notFound("booking");
    if (bk.status === "completed" || bk.status === "cancelled") throw new HttpError(409, "booking_closed", "This booking is closed.");
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE event_bookings SET status = ?, updated_at = ? WHERE id = ?", to, nowIso(), p.id),
      auditStmt(ctx, "booking.status", { type: "event_booking", id: p.id, before: bk, after: { status: to } }),
    ]);
    return json({ ok: true, status: to });
  });

  /**
   * After the POS sale: a quotation sold as is becomes Done, a booking whose
   * balance was paid becomes Completed. Safe to repeat. The app sends this
   * through its offline queue as `record_closed`.
   */
  r.post("/api/v1/records/:type/:id/close", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const saleId = v.str(b, "saleId", { optional: true }) ?? null;
    if (saleId && !(await first(ctx.db, "SELECT 1 FROM sales WHERE id = ? AND tenant_id = ?", saleId, a.tenantId))) throw notFound("sale");
    const now = nowIso();
    if (p.type === "quotation") {
      const q = await first<{ status: string }>(ctx.db, "SELECT status FROM quotations WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
      if (!q) throw notFound("quotation");
      if (q.status !== "converted") await ctx.db.batch([stmt(ctx.db, "UPDATE quotations SET status = 'converted', converted_type = 'sale', converted_id = ?, updated_at = ? WHERE id = ?", saleId, now, p.id), auditStmt(ctx, "quotation.converted", { type: "quotation", id: p.id, after: { saleId } })]);
      return json({ ok: true });
    }
    if (p.type === "booking") {
      const bk = await first<{ status: string }>(ctx.db, "SELECT status FROM event_bookings WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
      if (!bk) throw notFound("booking");
      if (bk.status !== "completed") await ctx.db.batch([stmt(ctx.db, "UPDATE event_bookings SET status = 'completed', sale_id = COALESCE(?, sale_id), updated_at = ? WHERE id = ?", saleId, now, p.id), auditStmt(ctx, "booking.completed", { type: "event_booking", id: p.id, after: { saleId } })]);
      return json({ ok: true });
    }
    throw badRequest("type must be quotation or booking");
  });

}

async function createBooking(ctx: Ctx, a: { tenantId: string; userId: string }, b: Record<string, any>, quotationId: string | null): Promise<string> {
  const branchId = v.str(b, "branchId");
  await assertBranch(ctx, a as any, branchId);
  const c = await customerFields(ctx, a.tenantId, b);
  const items: JobLine[] = Array.isArray(b.items) && b.items.length && typeof b.items[0]?.unitPrice === "number" && quotationId ? b.items : await readLines(ctx, a.tenantId, v.arr(b, "items", { optional: true, max: 200 }));
  const eventDate = v.str(b, "eventDate");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) throw badRequest("eventDate must be YYYY-MM-DD");
  const deposit = v.int(b, "deposit", { optional: true, min: 0 }) ?? 0;
  const method = deposit ? v.oneOf(b, "depositMethod", CASH_METHODS) : null;
  const id = uuid(), now = nowIso();
  await numbered(ctx, "event_bookings", a.tenantId, "BK", async (n) => ctx.db.batch([
    stmt(ctx.db, "INSERT INTO event_bookings (id, tenant_id, branch_id, seq, number, code, customer_id, customer_name, contact_number, title, event_date, event_time, end_date, venue, pax, items, total, deposit_paid, deposit_method, quotation_id, notes, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      id, a.tenantId, branchId, n.seq, n.number, n.code, c.customerId, c.name, c.contact, v.str(b, "title", { max: 120 }), eventDate, v.str(b, "eventTime", { optional: true, max: 20 }) ?? null, v.str(b, "endDate", { optional: true }) ?? null, v.str(b, "venue", { optional: true, max: 200 }) ?? null, v.int(b, "pax", { optional: true, min: 1 }) ?? null, JSON.stringify(items), jobTotal(items), deposit, method, quotationId, v.str(b, "notes", { optional: true, max: 1000 }) ?? null, a.userId, now, now),
    ...(await depositCashStmt(ctx, a.tenantId, branchId, a.userId, method, deposit, id, `Deposit ${n.number}`)),
    auditStmt(ctx, "booking.created", { type: "event_booking", id, after: { number: n.number, eventDate, deposit } }),
  ]));
  return id;
}
