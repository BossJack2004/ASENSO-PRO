/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { packToBase } from "./packs.js";
import { availability } from "@precodes/core";
import { all, first, stmt, uuid, nowIso } from "../db.js";
import { badRequest, conflict, json, notFound, readJson, v, type Router } from "../http.js";
import { assertBranch, auditStmt, requireTenant, type Ctx } from "../context.js";
import { ledgerStatements } from "../ledger.js";

const MANUAL_TYPES = ["stock_in", "stock_out", "adjustment", "damaged", "expired"] as const;

export function registerInventoryRoutes(r: Router<Ctx>) {
  r.get("/api/v1/inventory", async (req, ctx) => {
    const a = requireTenant(ctx, "inventory.view");
    const branchId = new URL(req.url).searchParams.get("branchId");
    if (!branchId) throw badRequest("branchId is required");
    await assertBranch(ctx, a, branchId);
    const rows = await all<{ id: string; name: string; sku: string; unit: string; min_stock: number; track_stock: number; cost_price: number; archived_at: string | null; on_hand: number | null; manually_unavailable: number | null }>(
      ctx.db,
      `SELECT p.id, p.name, p.sku, p.unit, p.min_stock, p.track_stock, p.cost_price, p.archived_at, i.on_hand, i.manually_unavailable
         FROM products p LEFT JOIN inventory i ON i.product_id = p.id AND i.branch_id = ?2
        WHERE p.tenant_id = ?1 ORDER BY p.name`,
      a.tenantId,
      branchId,
    );
    return json(
      rows.map((x) => ({
        ...x,
        on_hand: x.on_hand ?? 0,
        valuation: Math.round((x.on_hand ?? 0) * x.cost_price),
        availability: availability(x.on_hand ?? 0, x.min_stock, { trackStock: !!x.track_stock, archived: !!x.archived_at, manuallyUnavailable: !!x.manually_unavailable }),
      })),
    );
  });

  r.get("/api/v1/inventory/ledger", async (req, ctx) => {
    const a = requireTenant(ctx, "inventory.view");
    const u = new URL(req.url).searchParams;
    const branchId = u.get("branchId");
    if (!branchId) throw badRequest("branchId is required");
    await assertBranch(ctx, a, branchId);
    return json(
      await all(
        ctx.db,
        "SELECT * FROM inventory_ledger WHERE tenant_id = ?1 AND branch_id = ?2 AND (?3 IS NULL OR product_id = ?3) ORDER BY created_at DESC LIMIT 500",
        a.tenantId,
        branchId,
        u.get("productId"),
      ),
    );
  });

  r.post("/api/v1/inventory/movements", async (req, ctx) => {
    const a = requireTenant(ctx, "inventory.adjust");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const type = v.oneOf(b, "type", MANUAL_TYPES);
    const reason = v.str(b, "reason", { max: 300 });
    const items = v.arr(b, "items", { max: 200 });
    const id = (b.id as string) ?? uuid();
    const movements = [];
    for (const [i, it] of items.entries()) {
      const productId = v.str(it, "productId");
      if (!(await first(ctx.db, "SELECT id FROM products WHERE id = ? AND tenant_id = ?", productId, a.tenantId))) throw notFound(`product ${productId}`);
      // Receiving 3 sacks adds 150 kg of the base product.
      const pack = await packToBase(ctx, a.tenantId, productId);
      const qty = v.num(it, "quantity");
      movements.push({ productId: pack?.baseId ?? productId, branchId, quantity: pack ? Math.round(qty * pack.factor * 1000) / 1000 : qty, type, reason: pack ? `${reason} (${qty} pack of ${pack.factor})` : reason, referenceType: "stock_adjustment", referenceId: id, dedupeKey: `adj:${id}:${i}` });
    }
    try {
      await ctx.db.batch([
        stmt(ctx.db, "INSERT OR IGNORE INTO stock_adjustments (id, tenant_id, branch_id, kind, reason, requested_by, created_at) VALUES (?,?,?,?,?,?,?)", id, a.tenantId, branchId, type, reason, a.userId, nowIso()),
        ...ledgerStatements(ctx, a.tenantId, movements, { userId: a.userId, deviceId: a.deviceId }),
        auditStmt(ctx, "inventory.adjusted", { type: "stock_adjustment", id, after: { type, reason, items } }),
      ]);
    } catch (e) {
      throw badRequest((e as Error).message);
    }
    return json({ id }, 201);
  });

  /** Physical count: records the difference between counted and on-hand as count_correction. */
  r.post("/api/v1/inventory/counts", async (req, ctx) => {
    const a = requireTenant(ctx, "inventory.adjust");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const id = uuid();
    const movements = [];
    const results = [];
    for (const [i, it] of v.arr(b, "items").entries()) {
      const productId = v.str(it, "productId");
      const counted = v.num(it, "counted");
      const row = await first<{ on_hand: number }>(ctx.db, "SELECT on_hand FROM inventory WHERE tenant_id = ? AND branch_id = ? AND product_id = ?", a.tenantId, branchId, productId);
      const diff = Math.round((counted - (row?.on_hand ?? 0)) * 1000) / 1000;
      results.push({ productId, before: row?.on_hand ?? 0, counted, difference: diff });
      if (diff !== 0) movements.push({ productId, branchId, quantity: diff, type: "count_correction" as const, reason: "physical count", referenceType: "stock_adjustment", referenceId: id, dedupeKey: `count:${id}:${i}` });
    }
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO stock_adjustments (id, tenant_id, branch_id, kind, reason, requested_by, created_at) VALUES (?,?,?,'count_correction','physical count',?,?)", id, a.tenantId, branchId, a.userId, nowIso()),
      ...ledgerStatements(ctx, a.tenantId, movements, { userId: a.userId }),
      auditStmt(ctx, "inventory.counted", { type: "stock_adjustment", id, after: results }),
    ]);
    return json({ id, results }, 201);
  });

  r.post("/api/v1/inventory/transfers", async (req, ctx) => {
    const a = requireTenant(ctx, "inventory.transfer");
    const b = await readJson(req);
    const from = v.str(b, "fromBranchId");
    const to = v.str(b, "toBranchId");
    if (from === to) throw badRequest("source and destination must differ");
    await assertBranch(ctx, a, from);
    if (!(await first(ctx.db, "SELECT id FROM branches WHERE id = ? AND tenant_id = ?", to, a.tenantId))) throw notFound("destination branch");
    const items = v.arr(b, "items").map((it) => ({ productId: v.str(it, "productId"), quantity: v.num(it, "quantity", { positive: true }) }));
    const id = uuid();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO stock_transfers (id, tenant_id, from_branch_id, to_branch_id, status, items, created_by, created_at) VALUES (?,?,?,?, 'in_transit', ?,?,?)", id, a.tenantId, from, to, JSON.stringify(items), a.userId, nowIso()),
      ...ledgerStatements(ctx, a.tenantId, items.map((it, i) => ({ productId: it.productId, branchId: from, quantity: -it.quantity, type: "transfer_out" as const, referenceType: "stock_transfer", referenceId: id, dedupeKey: `xfer-out:${id}:${i}` })), { userId: a.userId }),
      auditStmt(ctx, "inventory.transfer_sent", { type: "stock_transfer", id, after: { from, to, items } }),
    ]);
    return json({ id, status: "in_transit" }, 201);
  });

  /** Transfers coming into or leaving a branch that have not been received yet. */
  r.get("/api/v1/inventory/transfers", async (req, ctx) => {
    const a = requireTenant(ctx, "inventory.view");
    const branchId = new URL(req.url).searchParams.get("branchId");
    if (!branchId) throw badRequest("branchId is required");
    await assertBranch(ctx, a, branchId);
    const rows = await all<{ items: string }>(
      ctx.db,
      "SELECT t.*, fb.name AS from_branch_name, tb.name AS to_branch_name FROM stock_transfers t JOIN branches fb ON fb.id = t.from_branch_id JOIN branches tb ON tb.id = t.to_branch_id WHERE t.tenant_id = ? AND (t.to_branch_id = ? OR t.from_branch_id = ?) AND t.status = 'in_transit' ORDER BY t.created_at DESC",
      a.tenantId,
      branchId,
      branchId,
    );
    return json(rows.map((r) => ({ ...r, items: JSON.parse(r.items) })));
  });

  r.post("/api/v1/inventory/transfers/:id/receive", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "inventory.transfer");
    const t = await first<{ to_branch_id: string; status: string; items: string }>(ctx.db, "SELECT to_branch_id, status, items FROM stock_transfers WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!t) throw notFound("transfer");
    await assertBranch(ctx, a, t.to_branch_id);
    if (t.status !== "in_transit") throw conflict(`transfer is already ${t.status}`);
    const items = JSON.parse(t.items) as { productId: string; quantity: number }[];
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE stock_transfers SET status = 'received', received_by = ?, received_at = ? WHERE id = ? AND status = 'in_transit'", a.userId, nowIso(), p.id),
      ...ledgerStatements(ctx, a.tenantId, items.map((it, i) => ({ productId: it.productId, branchId: t.to_branch_id, quantity: it.quantity, type: "transfer_in" as const, referenceType: "stock_transfer", referenceId: p.id, dedupeKey: `xfer-in:${p.id}:${i}` })), { userId: a.userId }),
      auditStmt(ctx, "inventory.transfer_received", { type: "stock_transfer", id: p.id }),
    ]);
    return json({ ok: true });
  });

  r.post("/api/v1/inventory/availability", async (req, ctx) => {
    const a = requireTenant(ctx, "inventory.adjust");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const productId = v.str(b, "productId");
    const unavailable = v.bool(b, "unavailable");
    const hidden = JSON.stringify((b.hiddenChannels as string[]) ?? []);
    await ctx.db.batch([
      stmt(ctx.db, `INSERT INTO inventory (tenant_id, branch_id, product_id, on_hand, manually_unavailable, hidden_channels, updated_at) VALUES (?,?,?,0,?,?,?)
                    ON CONFLICT (branch_id, product_id) DO UPDATE SET manually_unavailable = excluded.manually_unavailable, hidden_channels = excluded.hidden_channels, updated_at = excluded.updated_at`, a.tenantId, branchId, productId, unavailable ? 1 : 0, hidden, nowIso()),
      auditStmt(ctx, "inventory.availability_set", { type: "product", id: productId, after: { branchId, unavailable, hidden } }),
    ]);
    return json({ ok: true });
  });

  // Purchasing ------------------------------------------------------------
  r.post("/api/v1/purchases", async (req, ctx) => {
    const a = requireTenant(ctx, "purchases.manage");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const supplierId = v.str(b, "supplierId");
    if (!(await first(ctx.db, "SELECT id FROM suppliers WHERE id = ? AND tenant_id = ?", supplierId, a.tenantId))) throw notFound("supplier");
    const items = v.arr(b, "items").map((it) => ({ id: uuid(), productId: v.str(it, "productId"), qty: v.num(it, "quantity", { positive: true }), unitCost: v.int(it, "unitCost", { min: 0 }) }));
    const id = uuid();
    const seq = await first<{ n: number }>(ctx.db, "SELECT COUNT(*) + 1 AS n FROM purchase_orders WHERE tenant_id = ?", a.tenantId);
    const poNumber = `PO-${String(seq!.n).padStart(6, "0")}`;
    const total = items.reduce((s, it) => s + Math.round(it.qty * it.unitCost), 0);
    const now = nowIso();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO purchase_orders (id, tenant_id, branch_id, supplier_id, po_number, status, total_cost, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)", id, a.tenantId, branchId, supplierId, poNumber, v.bool(b, "submit") ? "ordered" : "draft", total, a.userId, now, now),
      ...items.map((it) => stmt(ctx.db, "INSERT INTO purchase_order_items (id, tenant_id, purchase_order_id, product_id, quantity_ordered, unit_cost) VALUES (?,?,?,?,?,?)", it.id, a.tenantId, id, it.productId, it.qty, it.unitCost)),
      auditStmt(ctx, "purchase.created", { type: "purchase_order", id, after: { poNumber, total } }),
    ]);
    return json({ id, poNumber, totalCost: total }, 201);
  });

  r.get("/api/v1/purchases", async (_req, ctx) => {
    const a = requireTenant(ctx, "purchases.manage");
    return json(await all(ctx.db, "SELECT po.*, s.name AS supplier_name FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id WHERE po.tenant_id = ? ORDER BY po.created_at DESC LIMIT 200", a.tenantId));
  });

  r.get("/api/v1/purchases/:id/items", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "purchases.manage");
    if (!(await first(ctx.db, "SELECT id FROM purchase_orders WHERE id = ? AND tenant_id = ?", p.id, a.tenantId))) throw notFound("purchase order");
    return json(await all(ctx.db, "SELECT i.*, pr.name AS product_name FROM purchase_order_items i JOIN products pr ON pr.id = i.product_id WHERE i.purchase_order_id = ? AND i.tenant_id = ?", p.id, a.tenantId));
  });

  /** Receive all or part of a purchase order. Stock goes into the ledger as purchase_receipt. */
  r.post("/api/v1/purchases/:id/receive", async (req, ctx, p) => {
    const a = requireTenant(ctx, "purchases.manage");
    const po = await first<{ branch_id: string; status: string }>(ctx.db, "SELECT branch_id, status FROM purchase_orders WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!po) throw notFound("purchase order");
    await assertBranch(ctx, a, po.branch_id);
    if (po.status === "received" || po.status === "cancelled") throw conflict(`purchase order is ${po.status}`);
    const b = await readJson(req);
    const lines = await all<{ id: string; product_id: string; quantity_ordered: number; quantity_received: number; unit_cost: number }>(ctx.db, "SELECT * FROM purchase_order_items WHERE purchase_order_id = ?", p.id);
    const receiptId = uuid();
    const updates = [];
    const movements = [];
    for (const it of v.arr(b, "items")) {
      const line = lines.find((l) => l.id === it.itemId);
      if (!line) throw notFound(`purchase order item ${String(it.itemId)}`);
      const qty = v.num(it, "quantity", { positive: true });
      if (line.quantity_received + qty > line.quantity_ordered + 1e-9) throw badRequest(`receiving ${qty} exceeds the ordered quantity for item ${line.id}`);
      line.quantity_received += qty;
      updates.push(stmt(ctx.db, "UPDATE purchase_order_items SET quantity_received = ? WHERE id = ?", line.quantity_received, line.id));
      updates.push(stmt(ctx.db, "UPDATE products SET cost_price = ?, updated_at = ? WHERE id = ? AND tenant_id = ?", line.unit_cost, nowIso(), line.product_id, a.tenantId));
      // A pack on the order (sack, tray, case) is received as base units.
      const pack = await packToBase(ctx, a.tenantId, line.product_id);
      movements.push({ productId: pack?.baseId ?? line.product_id, branchId: po.branch_id, quantity: pack ? Math.round(qty * pack.factor * 1000) / 1000 : qty, type: "purchase_receipt" as const, referenceType: "stock_receipt", referenceId: receiptId, dedupeKey: `rcv:${receiptId}:${line.id}` });
    }
    const complete = lines.every((l) => l.quantity_received >= l.quantity_ordered - 1e-9);
    await ctx.db.batch([
      ...updates,
      stmt(ctx.db, "INSERT INTO stock_receipts (id, tenant_id, purchase_order_id, items, received_by, created_at) VALUES (?,?,?,?,?,?)", receiptId, a.tenantId, p.id, JSON.stringify(b.items), a.userId, nowIso()),
      stmt(ctx.db, "UPDATE purchase_orders SET status = ?, supplier_invoice_ref = COALESCE(?, supplier_invoice_ref), updated_at = ? WHERE id = ?", complete ? "received" : "partially_received", v.str(b, "supplierInvoiceRef", { optional: true }), nowIso(), p.id),
      ...ledgerStatements(ctx, a.tenantId, movements, { userId: a.userId }),
      auditStmt(ctx, "purchase.received", { type: "purchase_order", id: p.id, after: b.items }),
    ]);
    return json({ receiptId, status: complete ? "received" : "partially_received" });
  });
}
