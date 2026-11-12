/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { requireModule } from "../modules-gate.js";
import { all, first, stmt, uuid, nowIso, isUniqueViolation } from "../db.js";
import { badRequest, conflict, forbidden, json, notFound, readJson, v, type Router } from "../http.js";
import { assertBranch, auditStmt, branchFilter, changeFeedStmt, requireTenant, type Ctx } from "../context.js";
import { ledgerStatements } from "../ledger.js";

/** Manila business date for a timestamp (UTC+8, no DST). */
const manilaDate = (iso: string = nowIso()) => new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(0, 10);

const KITCHEN_FLOW = ["queued", "preparing", "ready", "served"] as const;
const APPT_STATUSES = ["booked", "confirmed", "arrived", "in_service", "done", "cancelled", "no_show"] as const;
const APPT_FINAL = new Set(["done", "cancelled", "no_show"]);

async function nextDailyNumber(ctx: Ctx, tenantId: string, branchId: string, kind: string, date: string): Promise<number> {
  const row = await first<{ last_value: number }>(
    ctx.db,
    `INSERT INTO daily_counters (tenant_id, branch_id, business_date, kind, last_value) VALUES (?,?,?,?,1)
     ON CONFLICT (tenant_id, branch_id, business_date, kind) DO UPDATE SET last_value = last_value + 1 RETURNING last_value`,
    tenantId,
    branchId,
    date,
    kind,
  );
  return row!.last_value;
}

export function registerIndustryRoutes(r: Router<Ctx>) {
  // ---------------------------------------------------------------------------
  // Restaurant: tables
  // ---------------------------------------------------------------------------

  /** Upsert by id so a tablet can create tables offline and sync them. */
  r.post("/api/v1/tables", async (req, ctx) => {
    const a = requireTenant(ctx, "tables.manage");
    await requireModule(ctx, a.tenantId, "tables");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const id = v.str(b, "id", { optional: true, max: 100 }) ?? uuid();
    try {
      await ctx.db.batch([
        stmt(
          ctx.db,
          `INSERT INTO tables (id, tenant_id, branch_id, label, seats, sort_order) VALUES (?,?,?,?,?,?)
           ON CONFLICT (id) DO UPDATE SET label = excluded.label, seats = excluded.seats, sort_order = excluded.sort_order, archived_at = NULL WHERE tables.tenant_id = excluded.tenant_id`,
          id,
          a.tenantId,
          branchId,
          v.str(b, "label", { max: 20 }),
          v.int(b, "seats", { optional: true, min: 1, max: 100 }) ?? 4,
          v.int(b, "sortOrder", { optional: true }) ?? 0,
        ),
        changeFeedStmt(ctx, a.tenantId, "table", id),
      ]);
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("a table with this label already exists in this branch");
      throw e;
    }
    return json({ id }, 201);
  });

  r.delete("/api/v1/tables/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "tables.manage");
    await requireModule(ctx, a.tenantId, "tables");
    const busy = await first(ctx.db, "SELECT id FROM held_orders WHERE table_id = ? AND tenant_id = ? AND status = 'held'", p.id, a.tenantId);
    if (busy) throw conflict("this table has an open order");
    const res = await ctx.db.batch([stmt(ctx.db, "UPDATE tables SET archived_at = ? WHERE id = ? AND tenant_id = ?", nowIso(), p.id, a.tenantId), changeFeedStmt(ctx, a.tenantId, "table", p.id)]);
    if (!res[0].meta.changes) throw notFound("table");
    return json({ ok: true });
  });

  /** Floor view: each table with its open order (a held order linked to the table). */
  r.get("/api/v1/tables/board", async (req, ctx) => {
    const a = requireTenant(ctx, "tables.serve");
    await requireModule(ctx, a.tenantId, "tables");
    const branchId = new URL(req.url).searchParams.get("branchId");
    if (!branchId) throw badRequest("branchId is required");
    await assertBranch(ctx, a, branchId);
    const tables = await all<{ id: string }>(ctx.db, "SELECT id, label, seats, status, sort_order FROM tables WHERE tenant_id = ? AND branch_id = ? AND archived_at IS NULL ORDER BY sort_order, label", a.tenantId, branchId);
    const orders = await all<{ table_id: string; cart: string }>(ctx.db, "SELECT id, table_id, label, guests, cart, created_at, updated_at FROM held_orders WHERE tenant_id = ? AND branch_id = ? AND status = 'held' AND table_id IS NOT NULL", a.tenantId, branchId);
    return json(tables.map((t) => {
      const o = orders.find((x) => x.table_id === t.id);
      return { ...t, order: o ? { ...o, cart: JSON.parse(o.cart) } : null };
    }));
  });

  r.post("/api/v1/tables/:id/transfer", async (req, ctx, p) => {
    const a = requireTenant(ctx, "tables.serve");
    await requireModule(ctx, a.tenantId, "tables");
    const to = v.str(await readJson(req), "toTableId");
    const order = await first<{ id: string; branch_id: string }>(ctx.db, "SELECT id, branch_id FROM held_orders WHERE table_id = ? AND tenant_id = ? AND status = 'held'", p.id, a.tenantId);
    if (!order) throw notFound("open order on this table");
    const dest = await first<{ branch_id: string; label: string }>(ctx.db, "SELECT branch_id, label FROM tables WHERE id = ? AND tenant_id = ? AND archived_at IS NULL", to, a.tenantId);
    if (!dest || dest.branch_id !== order.branch_id) throw notFound("destination table");
    if (await first(ctx.db, "SELECT id FROM held_orders WHERE table_id = ? AND tenant_id = ? AND status = 'held'", to, a.tenantId)) throw conflict(`table ${dest.label} already has an order`);
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE held_orders SET table_id = ?, updated_at = ? WHERE id = ?", to, nowIso(), order.id),
      auditStmt(ctx, "table.transfer", { type: "held_order", id: order.id, after: { from: p.id, to } }),
    ]);
    return json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Kitchen tickets (restaurant, fast food, café order queue)
  // ---------------------------------------------------------------------------

  /**
   * Send items to the kitchen. The ticket number restarts at 1 each Manila
   * day per branch and doubles as the pickup number for fast food. A
   * repeated id (offline retry) returns the existing ticket.
   */
  r.post("/api/v1/kitchen/tickets", async (req, ctx) => {
    const a = requireTenant(ctx, "kitchen.view");
    await requireModule(ctx, a.tenantId, "kitchen_tickets", "order_queue", "tables");
    const b = await readJson(req);
    const id = v.str(b, "id", { optional: true, max: 100 }) ?? uuid();
    const existing = await first(ctx.db, "SELECT id, ticket_number FROM kitchen_tickets WHERE id = ? AND tenant_id = ?", id, a.tenantId);
    if (existing) return json({ ...existing, duplicate: true });
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const items = v.arr(b, "items", { max: 100 });
    if (!items.length) throw badRequest("a kitchen ticket needs at least one item");
    const createdAt = v.str(b, "createdAt", { optional: true }) ?? nowIso();
    const date = manilaDate(createdAt);
    const number = v.int(b, "ticketNumber", { optional: true, min: 1 }) ?? (await nextDailyNumber(ctx, a.tenantId, branchId, "kitchen", date));
    await ctx.db.batch([
      stmt(
        ctx.db,
        "INSERT INTO kitchen_tickets (id, tenant_id, branch_id, source_type, source_id, ticket_number, status, table_label, label, channel, business_date, created_at, updated_at) VALUES (?,?,?,?,?,?, 'queued', ?,?,?,?,?,?)",
        id,
        a.tenantId,
        branchId,
        v.oneOf(b, "sourceType", ["sale", "held_order", "external_order", "restaurant_order"] as const),
        v.str(b, "sourceId", { max: 100 }),
        number,
        v.str(b, "tableLabel", { optional: true, max: 20 }),
        v.str(b, "label", { optional: true, max: 60 }),
        v.str(b, "channel", { optional: true, max: 20 }),
        date,
        createdAt,
        nowIso(),
      ),
      ...items.map((it) =>
        stmt(ctx.db, "INSERT INTO kitchen_ticket_items (id, tenant_id, ticket_id, name, quantity, modifiers, notes) VALUES (?,?,?,?,?,?,?)", uuid(), a.tenantId, id, v.str(it, "name", { max: 150 }), v.num(it, "quantity", { positive: true }), JSON.stringify(it.modifiers ?? []), v.str(it, "notes", { optional: true, max: 200 })),
      ),
    ]);
    return json({ id, ticketNumber: number }, 201);
  });

  r.get("/api/v1/kitchen/tickets", async (req, ctx) => {
    const a = requireTenant(ctx, "kitchen.view");
    await requireModule(ctx, a.tenantId, "kitchen_tickets", "order_queue", "tables");
    const u = new URL(req.url).searchParams;
    const branchId = u.get("branchId");
    if (!branchId) throw badRequest("branchId is required");
    await assertBranch(ctx, a, branchId);
    // Default: what the kitchen still has to do, plus orders ready for pickup.
    const statuses = (u.get("status") ?? "queued,preparing,ready").split(",");
    const tickets = await all<{ id: string }>(
      ctx.db,
      `SELECT * FROM kitchen_tickets WHERE tenant_id = ? AND branch_id = ? AND status IN (${statuses.map(() => "?").join(",")}) AND business_date >= ? ORDER BY created_at LIMIT 200`,
      a.tenantId,
      branchId,
      ...statuses,
      manilaDate(new Date(Date.now() - 86_400_000).toISOString()),
    );
    const ids = tickets.map((t) => t.id);
    const items = ids.length ? await all<{ ticket_id: string; modifiers: string }>(ctx.db, `SELECT * FROM kitchen_ticket_items WHERE ticket_id IN (${ids.map(() => "?").join(",")})`, ...ids) : [];
    return json(tickets.map((t) => ({ ...t, items: items.filter((i) => i.ticket_id === t.id).map((i) => ({ ...i, modifiers: JSON.parse(i.modifiers) })) })));
  });

  /** Status only moves forward (queued → preparing → ready → served), or to cancelled. */
  r.post("/api/v1/kitchen/tickets/:id/status", async (req, ctx, p) => {
    const a = requireTenant(ctx, "kitchen.view");
    await requireModule(ctx, a.tenantId, "kitchen_tickets", "order_queue", "tables");
    const to = v.oneOf(await readJson(req), "status", [...KITCHEN_FLOW, "cancelled"] as const);
    const t = await first<{ status: string; branch_id: string }>(ctx.db, "SELECT status, branch_id FROM kitchen_tickets WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!t) throw notFound("ticket");
    await assertBranch(ctx, a, t.branch_id);
    if (t.status === to) return json({ ok: true, duplicate: true });
    const from = KITCHEN_FLOW.indexOf(t.status as (typeof KITCHEN_FLOW)[number]);
    if (t.status === "served" || t.status === "cancelled" || (to !== "cancelled" && KITCHEN_FLOW.indexOf(to) < from)) throw conflict(`ticket is already ${t.status}`);
    await stmt(ctx.db, "UPDATE kitchen_tickets SET status = ?, updated_at = ? WHERE id = ?", to, nowIso(), p.id).run();
    return json({ ok: true, status: to });
  });

  // ---------------------------------------------------------------------------
  // Salon / spa / barbershop: appointments
  // ---------------------------------------------------------------------------

  async function assertFree(ctx: Ctx, tenantId: string, staffId: string | null, start: string, end: string, except?: string) {
    if (!staffId) return;
    const clash = await first<{ customer_name: string; start_at: string }>(
      ctx.db,
      `SELECT customer_name, start_at FROM appointments WHERE tenant_id = ? AND staff_id = ? AND status NOT IN ('cancelled','no_show','done')
         AND start_at < ? AND end_at > ? AND (? IS NULL OR id != ?) LIMIT 1`,
      tenantId,
      staffId,
      end,
      start,
      except ?? null,
      except ?? null,
    );
    if (clash) throw conflict(`staff already has ${clash.customer_name} at ${clash.start_at}`);
  }

  r.post("/api/v1/appointments", async (req, ctx) => {
    const a = requireTenant(ctx, "appointments.manage");
    await requireModule(ctx, a.tenantId, "appointments");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const service = await first<{ duration_min: number | null; is_service: number }>(ctx.db, "SELECT duration_min, is_service FROM products WHERE id = ? AND tenant_id = ? AND archived_at IS NULL", v.str(b, "serviceId"), a.tenantId);
    if (!service) throw notFound("service");
    const start = v.str(b, "startAt");
    if (Number.isNaN(Date.parse(start))) throw badRequest("startAt must be an ISO timestamp");
    const duration = v.int(b, "durationMin", { optional: true, min: 5, max: 1440 }) ?? service.duration_min ?? 60;
    const end = new Date(Date.parse(start) + duration * 60_000).toISOString();
    const staffId = v.str(b, "staffId", { optional: true }) ?? null;
    if (staffId && !(await first(ctx.db, "SELECT 1 FROM users WHERE id = ? AND tenant_id = ? AND status = 'active'", staffId, a.tenantId))) throw notFound("staff");
    await assertFree(ctx, a.tenantId, staffId, new Date(start).toISOString(), end);
    const id = uuid();
    await ctx.db.batch([
      stmt(
        ctx.db,
        "INSERT INTO appointments (id, tenant_id, branch_id, service_id, staff_id, customer_id, customer_name, customer_phone, start_at, end_at, status, notes, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?, 'booked', ?,?,?,?)",
        id,
        a.tenantId,
        branchId,
        v.str(b, "serviceId"),
        staffId,
        v.str(b, "customerId", { optional: true }),
        v.str(b, "customerName", { max: 120 }),
        v.str(b, "customerPhone", { optional: true, max: 30 }),
        new Date(start).toISOString(),
        end,
        v.str(b, "notes", { optional: true, max: 500 }),
        a.userId,
        nowIso(),
        nowIso(),
      ),
      auditStmt(ctx, "appointment.booked", { type: "appointment", id }),
    ]);
    return json({ id, endAt: end }, 201);
  });

  r.get("/api/v1/appointments", async (req, ctx) => {
    const a = requireTenant(ctx, "appointments.manage");
    await requireModule(ctx, a.tenantId, "appointments");
    const u = new URL(req.url).searchParams;
    const branchId = u.get("branchId");
    if (!branchId) throw badRequest("branchId is required");
    await assertBranch(ctx, a, branchId);
    const day = u.get("date") ?? manilaDate();
    const from = new Date(`${day}T00:00:00+08:00`).toISOString();
    const to = new Date(Date.parse(from) + 86_400_000).toISOString();
    return json(
      await all(
        ctx.db,
        `SELECT ap.*, p.name AS service_name, p.selling_price AS service_price, u.full_name AS staff_name
           FROM appointments ap JOIN products p ON p.id = ap.service_id LEFT JOIN users u ON u.id = ap.staff_id
          WHERE ap.tenant_id = ? AND ap.branch_id = ? AND ap.start_at >= ? AND ap.start_at < ? AND (? IS NULL OR ap.staff_id = ?)
          ORDER BY ap.start_at`,
        a.tenantId,
        branchId,
        from,
        to,
        u.get("staffId"),
        u.get("staffId"),
      ),
    );
  });

  r.get("/api/v1/appointments/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "appointments.manage");
    await requireModule(ctx, a.tenantId, "appointments");
    const ap = await first<{ branch_id: string }>(ctx.db, "SELECT ap.*, p.name AS service_name, u.full_name AS staff_name FROM appointments ap JOIN products p ON p.id = ap.service_id LEFT JOIN users u ON u.id = ap.staff_id WHERE ap.id = ? AND ap.tenant_id = ?", p.id, a.tenantId);
    if (!ap) throw notFound("appointment");
    await assertBranch(ctx, a, ap.branch_id);
    return json(ap);
  });

  r.patch("/api/v1/appointments/:id", async (req, ctx, p) => {
    const a = requireTenant(ctx, "appointments.manage");
    await requireModule(ctx, a.tenantId, "appointments");
    const ap = await first<{ status: string; staff_id: string | null; start_at: string; end_at: string; branch_id: string }>(ctx.db, "SELECT status, staff_id, start_at, end_at, branch_id FROM appointments WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!ap) throw notFound("appointment");
    await assertBranch(ctx, a, ap.branch_id);
    if (APPT_FINAL.has(ap.status)) throw conflict(`appointment is already ${ap.status}`);
    const b = await readJson(req);
    const status = v.oneOf(b, "status", APPT_STATUSES, { optional: true }) ?? ap.status;
    const staffId = b.staffId === undefined ? ap.staff_id : (v.str(b, "staffId", { optional: true }) ?? null);
    let start = ap.start_at;
    let end = ap.end_at;
    if (b.startAt !== undefined || b.durationMin !== undefined) {
      const dur = v.int(b, "durationMin", { optional: true, min: 5, max: 1440 }) ?? Math.round((Date.parse(ap.end_at) - Date.parse(ap.start_at)) / 60_000);
      start = b.startAt !== undefined ? new Date(v.str(b, "startAt")).toISOString() : ap.start_at;
      end = new Date(Date.parse(start) + dur * 60_000).toISOString();
    }
    if (!APPT_FINAL.has(status)) await assertFree(ctx, a.tenantId, staffId, start, end, p.id);
    const saleId = v.str(b, "saleId", { optional: true });
    if (saleId && !(await first(ctx.db, "SELECT id FROM sales WHERE id = ? AND tenant_id = ?", saleId, a.tenantId))) throw notFound("sale");
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE appointments SET status = ?, staff_id = ?, start_at = ?, end_at = ?, sale_id = COALESCE(?, sale_id), notes = COALESCE(?, notes), updated_at = ? WHERE id = ?", status, staffId, start, end, saleId, v.str(b, "notes", { optional: true }), nowIso(), p.id),
      auditStmt(ctx, "appointment.updated", { type: "appointment", id: p.id, before: ap, after: { status, staffId, start } }),
    ]);
    return json({ ok: true, status, startAt: start, endAt: end });
  });

  /** Commission = line net × service's commission rate, per staff member who did the work. */
  r.get("/api/v1/reports/commissions", async (req, ctx) => {
    const a = requireTenant(ctx, "reports.branch");
    await requireModule(ctx, a.tenantId, "appointments");
    const u = new URL(req.url).searchParams;
    const from = u.get("from");
    const to = u.get("to");
    if (!from || !to) throw badRequest("from and to are required");
    const bf = branchFilter(a, "s.branch_id");
    return json(
      await all(
        ctx.db,
        `SELECT si.staff_id, us.full_name, COUNT(*) AS services, SUM(si.net) AS service_sales,
                SUM(ROUND(si.net * (1 - si.refunded_qty / si.quantity) * p.commission_bps / 10000.0)) AS commission
           FROM sale_items si JOIN sales s ON s.id = si.sale_id JOIN products p ON p.id = si.product_id JOIN users us ON us.id = si.staff_id
          WHERE s.tenant_id = ? AND ${bf.sql} AND s.status != 'voided' AND date(s.local_created_at, '+8 hours') BETWEEN ? AND ? AND (? IS NULL OR s.branch_id = ?)
          GROUP BY si.staff_id ORDER BY commission DESC`,
        a.tenantId,
        ...bf.params,
        from,
        to,
        u.get("branchId"),
        u.get("branchId"),
      ),
    );
  });

  // ---------------------------------------------------------------------------
  // Pharmacy: batches and expiry
  // ---------------------------------------------------------------------------

  /** Receive stock under a batch number and expiry date. */
  r.post("/api/v1/inventory/batches", async (req, ctx) => {
    const a = requireTenant(ctx, "inventory.adjust");
    await requireModule(ctx, a.tenantId, "batches", "expiry");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const productId = v.str(b, "productId");
    if (!(await first(ctx.db, "SELECT id FROM products WHERE id = ? AND tenant_id = ?", productId, a.tenantId))) throw notFound("product");
    const batchNo = v.str(b, "batchNo", { max: 60 });
    const expiry = v.str(b, "expiryDate");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiry)) throw badRequest("expiryDate must be YYYY-MM-DD");
    const qty = v.num(b, "quantity", { positive: true });
    const existing = await first<{ id: string; expiry_date: string }>(ctx.db, "SELECT id, expiry_date FROM product_batches WHERE branch_id = ? AND product_id = ? AND batch_no = ?", branchId, productId, batchNo);
    if (existing && existing.expiry_date !== expiry) throw conflict(`batch ${batchNo} is already recorded with expiry ${existing.expiry_date}`);
    const batchId = existing?.id ?? uuid();
    const moveId = v.str(b, "id", { optional: true }) ?? uuid();
    await ctx.db.batch([
      ...(existing ? [] : [stmt(ctx.db, "INSERT INTO product_batches (id, tenant_id, branch_id, product_id, batch_no, expiry_date, created_at) VALUES (?,?,?,?,?,?,?)", batchId, a.tenantId, branchId, productId, batchNo, expiry, nowIso())]),
      stmt(ctx.db, "UPDATE products SET track_batches = 1 WHERE id = ? AND tenant_id = ?", productId, a.tenantId),
      ...ledgerStatements(ctx, a.tenantId, [{ productId, branchId, quantity: qty, type: "stock_in", reason: v.str(b, "reason", { optional: true }) ?? `batch ${batchNo}`, referenceType: "batch_receipt", referenceId: moveId, dedupeKey: `batch:${moveId}`, batchId }], { userId: a.userId }),
      auditStmt(ctx, "inventory.batch_received", { type: "product_batch", id: batchId, after: { batchNo, expiry, qty } }),
    ]);
    return json({ batchId }, 201);
  });

  r.get("/api/v1/inventory/batches", async (req, ctx) => {
    const a = requireTenant(ctx, "inventory.view");
    await requireModule(ctx, a.tenantId, "batches", "expiry");
    const u = new URL(req.url).searchParams;
    const branchId = u.get("branchId");
    if (!branchId) throw badRequest("branchId is required");
    await assertBranch(ctx, a, branchId);
    const days = Number(u.get("expiringWithinDays") ?? "");
    const until = Number.isFinite(days) && days > 0 ? manilaDate(new Date(Date.now() + days * 86_400_000).toISOString()) : null;
    return json(
      await all(
        ctx.db,
        `SELECT b.*, p.name AS product_name, p.unit,
                COALESCE((SELECT SUM(quantity) FROM inventory_ledger l WHERE l.batch_id = b.id), 0) AS remaining,
                (b.expiry_date < ?) AS expired
           FROM product_batches b JOIN products p ON p.id = b.product_id
          WHERE b.tenant_id = ? AND b.branch_id = ? AND (? IS NULL OR b.product_id = ?) AND (? IS NULL OR b.expiry_date <= ?)
          ORDER BY b.expiry_date`,
        manilaDate(),
        a.tenantId,
        branchId,
        u.get("productId"),
        u.get("productId"),
        until,
        until,
      ).then((rows) => (u.get("withStock") === "1" ? rows.filter((r) => (r as { remaining: number }).remaining > 1e-9) : rows)),
    );
  });

  /** Take an expired or damaged batch out of stock in one step. */
  r.post("/api/v1/inventory/batches/:id/dispose", async (req, ctx, p) => {
    const a = requireTenant(ctx, "inventory.adjust");
    await requireModule(ctx, a.tenantId, "batches", "expiry");
    const bt = await first<{ branch_id: string; product_id: string; batch_no: string }>(ctx.db, "SELECT branch_id, product_id, batch_no FROM product_batches WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!bt) throw notFound("batch");
    await assertBranch(ctx, a, bt.branch_id);
    const b = await readJson(req);
    const remaining = (await first<{ q: number }>(ctx.db, "SELECT COALESCE(SUM(quantity),0) AS q FROM inventory_ledger WHERE batch_id = ?", p.id))!.q;
    if (remaining <= 0) throw conflict("this batch has no stock left");
    const kind = v.oneOf(b, "type", ["expired", "damaged"] as const, { optional: true }) ?? "expired";
    await ctx.db.batch([
      ...ledgerStatements(ctx, a.tenantId, [{ productId: bt.product_id, branchId: bt.branch_id, quantity: -remaining, type: kind, reason: v.str(b, "reason", { optional: true }) ?? `${kind} batch ${bt.batch_no}`, referenceType: "batch_dispose", referenceId: p.id, dedupeKey: `dispose:${p.id}:${uuid()}`, batchId: p.id }], { userId: a.userId }),
      auditStmt(ctx, "inventory.batch_disposed", { type: "product_batch", id: p.id, after: { remaining, kind } }),
    ]);
    return json({ disposed: remaining });
  });

  // ---------------------------------------------------------------------------
  // Hotel: rooms, stays, folio
  // ---------------------------------------------------------------------------

  /** Each room gets a service product for its nightly rate, so room revenue goes through normal sales, VAT and reports. */
  r.post("/api/v1/rooms", async (req, ctx) => {
    const a = requireTenant(ctx, "rooms.manage");
    await requireModule(ctx, a.tenantId, "rooms");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const number = v.str(b, "number", { max: 20 });
    const type = v.str(b, "roomType", { max: 40 });
    const rate = v.int(b, "rate", { min: 0 });
    const id = uuid();
    const productId = uuid();
    const now = nowIso();
    try {
      await ctx.db.batch([
        stmt(ctx.db, "INSERT INTO products (id, tenant_id, name, sku, unit, selling_price, track_stock, is_service, created_at, updated_at) VALUES (?,?,?,?, 'night', ?, 0, 1, ?, ?)", productId, a.tenantId, `Room ${number} (${type})`, `ROOM-${branchId.slice(0, 4)}-${number}`, rate, now, now),
        stmt(ctx.db, "INSERT INTO rooms (id, tenant_id, branch_id, number, room_type, product_id, created_at) VALUES (?,?,?,?,?,?,?)", id, a.tenantId, branchId, number, type, productId, now),
        changeFeedStmt(ctx, a.tenantId, "product", productId),
        auditStmt(ctx, "room.created", { type: "room", id, after: { number, type, rate } }),
      ]);
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict(`room ${number} already exists`);
      throw e;
    }
    return json({ id, productId }, 201);
  });

  r.patch("/api/v1/rooms/:id", async (req, ctx, p) => {
    const a = requireTenant(ctx, "stays.manage");
    await requireModule(ctx, a.tenantId, "rooms");
    const room = await first<{ branch_id: string; product_id: string; status: string }>(ctx.db, "SELECT branch_id, product_id, status FROM rooms WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!room) throw notFound("room");
    await assertBranch(ctx, a, room.branch_id);
    const b = await readJson(req);
    const status = v.oneOf(b, "status", ["available", "cleaning", "maintenance"] as const, { optional: true });
    if (status && room.status === "occupied") throw conflict("check the guest out first");
    const rate = v.int(b, "rate", { optional: true, min: 0 });
    if (rate !== undefined && !a.permissions.has("rooms.manage")) throw forbidden("missing permission rooms.manage");
    const stmts = [];
    if (status) stmts.push(stmt(ctx.db, "UPDATE rooms SET status = ? WHERE id = ?", status, p.id));
    if (rate !== undefined) stmts.push(stmt(ctx.db, "UPDATE products SET selling_price = ?, version = version + 1, updated_at = ? WHERE id = ?", rate, nowIso(), room.product_id), changeFeedStmt(ctx, a.tenantId, "product", room.product_id));
    if (!stmts.length) throw badRequest("nothing to change");
    stmts.push(auditStmt(ctx, "room.updated", { type: "room", id: p.id, after: { status, rate } }));
    await ctx.db.batch(stmts);
    return json({ ok: true });
  });

  r.get("/api/v1/rooms/board", async (req, ctx) => {
    const a = requireTenant(ctx, "stays.manage");
    await requireModule(ctx, a.tenantId, "rooms");
    const branchId = new URL(req.url).searchParams.get("branchId");
    if (!branchId) throw badRequest("branchId is required");
    await assertBranch(ctx, a, branchId);
    return json(
      await all(
        ctx.db,
        `SELECT r.id, r.number, r.room_type, r.status, r.product_id, p.selling_price AS rate,
                s.id AS stay_id, s.guest_name, s.check_in_at, s.expected_check_out, s.guests
           FROM rooms r JOIN products p ON p.id = r.product_id
           LEFT JOIN stays s ON s.room_id = r.id AND s.status = 'in_house'
          WHERE r.tenant_id = ? AND r.branch_id = ? AND r.archived_at IS NULL ORDER BY r.number`,
        a.tenantId,
        branchId,
      ),
    );
  });

  r.post("/api/v1/stays", async (req, ctx) => {
    const a = requireTenant(ctx, "stays.manage");
    await requireModule(ctx, a.tenantId, "rooms");
    const b = await readJson(req);
    const room = await first<{ branch_id: string; status: string; product_id: string }>(ctx.db, "SELECT branch_id, status, product_id FROM rooms WHERE id = ? AND tenant_id = ? AND archived_at IS NULL", v.str(b, "roomId"), a.tenantId);
    if (!room) throw notFound("room");
    await assertBranch(ctx, a, room.branch_id);
    if (room.status !== "available") throw conflict(`room is ${room.status}`);
    const rate = (await first<{ selling_price: number }>(ctx.db, "SELECT selling_price FROM products WHERE id = ?", room.product_id))!.selling_price;
    const checkIn = v.str(b, "checkInAt", { optional: true }) ?? nowIso();
    const expected = v.str(b, "expectedCheckOut");
    if (!(Date.parse(expected) > Date.parse(checkIn))) throw badRequest("expected check-out must be after check-in");
    const id = uuid();
    try {
      await ctx.db.batch([
        stmt(
          ctx.db,
          "INSERT INTO stays (id, tenant_id, branch_id, room_id, customer_id, guest_name, guest_phone, guests, nightly_rate, check_in_at, expected_check_out, status, notes, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?, 'in_house', ?,?,?)",
          id,
          a.tenantId,
          room.branch_id,
          v.str(b, "roomId"),
          v.str(b, "customerId", { optional: true }),
          v.str(b, "guestName", { max: 120 }),
          v.str(b, "guestPhone", { optional: true, max: 30 }),
          v.int(b, "guests", { optional: true, min: 1, max: 20 }) ?? 1,
          v.int(b, "nightlyRate", { optional: true, min: 0 }) ?? rate,
          new Date(checkIn).toISOString(),
          new Date(expected).toISOString(),
          v.str(b, "notes", { optional: true, max: 500 }),
          a.userId,
          nowIso(),
        ),
        stmt(ctx.db, "UPDATE rooms SET status = 'occupied' WHERE id = ?", v.str(b, "roomId")),
        auditStmt(ctx, "stay.checked_in", { type: "stay", id }),
      ]);
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("this room already has a guest");
      throw e;
    }
    return json({ id }, 201);
  });

  /** Minibar, laundry, restaurant charges to the room. Stock moves when the folio is paid as a sale. */
  r.post("/api/v1/stays/:id/charges", async (req, ctx, p) => {
    const a = requireTenant(ctx, "stays.manage");
    await requireModule(ctx, a.tenantId, "rooms");
    const stay = await first<{ status: string; branch_id: string }>(ctx.db, "SELECT status, branch_id FROM stays WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!stay) throw notFound("stay");
    await assertBranch(ctx, a, stay.branch_id);
    if (stay.status !== "in_house") throw conflict("the guest has checked out");
    const b = await readJson(req);
    const product = await first<{ name: string; selling_price: number }>(ctx.db, "SELECT name, selling_price FROM products WHERE id = ? AND tenant_id = ?", v.str(b, "productId"), a.tenantId);
    if (!product) throw notFound("product");
    const id = uuid();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO stay_charges (id, tenant_id, stay_id, product_id, description, quantity, unit_price, posted_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)", id, a.tenantId, p.id, v.str(b, "productId"), v.str(b, "description", { optional: true, max: 150 }) ?? product.name, v.num(b, "quantity", { optional: true, positive: true }) ?? 1, v.int(b, "unitPrice", { optional: true, min: 0 }) ?? product.selling_price, a.userId, nowIso()),
      auditStmt(ctx, "stay.charge_posted", { type: "stay", id: p.id, after: { chargeId: id } }),
    ]);
    return json({ id }, 201);
  });

  r.delete("/api/v1/stays/:id/charges/:chargeId", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "stays.manage");
    await requireModule(ctx, a.tenantId, "rooms");
    const res = await ctx.db.batch([
      stmt(ctx.db, "UPDATE stay_charges SET voided_at = ?, voided_by = ? WHERE id = ? AND stay_id = ? AND tenant_id = ? AND voided_at IS NULL AND stay_id IN (SELECT id FROM stays WHERE status = 'in_house')", nowIso(), a.userId, p.chargeId, p.id, a.tenantId),
      auditStmt(ctx, "stay.charge_voided", { type: "stay", id: p.id, after: { chargeId: p.chargeId } }),
    ]);
    if (!res[0].meta.changes) throw notFound("open charge");
    return json({ ok: true });
  });

  /**
   * The bill. Nights are counted in Manila calendar days from check-in to
   * check-out (or today), minimum one. Lines come back in the same shape the
   * POS sends to POST /sales, so the folio is paid like any other sale.
   */
  r.get("/api/v1/stays/:id/folio", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "stays.manage");
    await requireModule(ctx, a.tenantId, "rooms");
    const stay = await first<{ room_id: string; nightly_rate: number; check_in_at: string; checked_out_at: string | null; guest_name: string; status: string; branch_id: string }>(ctx.db, "SELECT * FROM stays WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!stay) throw notFound("stay");
    await assertBranch(ctx, a, stay.branch_id);
    const room = (await first<{ product_id: string; number: string }>(ctx.db, "SELECT product_id, number FROM rooms WHERE id = ?", stay.room_id))!;
    const inDay = Date.parse(manilaDate(stay.check_in_at));
    const outDay = Date.parse(manilaDate(stay.checked_out_at ?? nowIso()));
    const nights = Math.max(1, Math.round((outDay - inDay) / 86_400_000));
    const charges = await all<{ id: string; product_id: string; description: string; quantity: number; unit_price: number }>(ctx.db, "SELECT id, product_id, description, quantity, unit_price FROM stay_charges WHERE stay_id = ? AND voided_at IS NULL ORDER BY created_at", p.id);
    const lines = [
      { lineId: "room", productId: room.product_id, name: `Room ${room.number} × ${nights} night(s)`, unitPrice: stay.nightly_rate, quantity: nights },
      ...charges.map((c) => ({ lineId: c.id, productId: c.product_id, name: c.description, unitPrice: c.unit_price, quantity: c.quantity })),
    ];
    return json({ stayId: p.id, guestName: stay.guest_name, status: stay.status, nights, lines, charges });
  });

  /** Called after the folio sale is recorded. Frees the room for cleaning. */
  r.post("/api/v1/stays/:id/checkout", async (req, ctx, p) => {
    const a = requireTenant(ctx, "stays.manage");
    await requireModule(ctx, a.tenantId, "rooms");
    const stay = await first<{ room_id: string; status: string; branch_id: string }>(ctx.db, "SELECT room_id, status, branch_id FROM stays WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!stay) throw notFound("stay");
    await assertBranch(ctx, a, stay.branch_id);
    if (stay.status !== "in_house") throw conflict(`stay is already ${stay.status}`);
    const saleId = v.str(await readJson(req), "saleId");
    if (!(await first(ctx.db, "SELECT id FROM sales WHERE id = ? AND tenant_id = ? AND status != 'voided'", saleId, a.tenantId))) throw badRequest("record the folio payment first");
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE stays SET status = 'checked_out', checked_out_at = ?, sale_id = ? WHERE id = ?", nowIso(), saleId, p.id),
      stmt(ctx.db, "UPDATE rooms SET status = 'cleaning' WHERE id = ?", stay.room_id),
      auditStmt(ctx, "stay.checked_out", { type: "stay", id: p.id, after: { saleId } }),
    ]);
    return json({ ok: true });
  });
}
