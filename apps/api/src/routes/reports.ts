/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { all, first, stmt, uuid, nowIso, isUniqueViolation } from "../db.js";
import { badRequest, conflict, forbidden, json, readJson, v, type Router } from "../http.js";
import { assertBranch, auditStmt, branchFilter, requireTenant, type Auth, type Ctx } from "../context.js";

/**
 * Business dates follow Asia/Manila (UTC+8, no daylight saving). Timestamps are
 * stored in UTC, so SQL shifts them by +8 hours before taking the date.
 */
export const BIZ_DATE = (col: string) => `date(${col}, '+8 hours')`;

export interface Filters {
  from: string;
  to: string;
  branchId: string | null;
  cashierId: string | null;
  channel: string | null;
}

export function filters(req: Request): Filters {
  const u = new URL(req.url).searchParams;
  const from = u.get("from");
  const to = u.get("to");
  if (!from || !to || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw badRequest("from and to are required as YYYY-MM-DD (Manila dates)");
  return { from, to, branchId: u.get("branchId"), cashierId: u.get("cashierId"), channel: u.get("channel") };
}

export function where(a: Auth & { tenantId: string }, f: Filters, alias = "s") {
  const bf = branchFilter(a, `${alias}.branch_id`);
  return {
    sql: `${alias}.tenant_id = ? AND ${bf.sql} AND ${BIZ_DATE(`${alias}.local_created_at`)} BETWEEN ? AND ?
          AND (? IS NULL OR ${alias}.branch_id = ?) AND (? IS NULL OR ${alias}.cashier_id = ?) AND (? IS NULL OR ${alias}.channel = ?)`,
    params: [a.tenantId, ...bf.params, f.from, f.to, f.branchId, f.branchId, f.cashierId, f.cashierId, f.channel, f.channel],
  };
}

function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const esc = (x: unknown) => {
    const s = x === null || x === undefined ? "" : String(x);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}

function respond(req: Request, rows: Record<string, unknown>[], name: string) {
  if (new URL(req.url).searchParams.get("format") === "csv") {
    return new Response(toCsv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"` } });
  }
  return json(rows);
}

/** Sales minus voids. Refunds are reported separately so gross and net stay distinct. */
export const COUNTED = "s.status != 'voided'";

async function readingTotals(ctx: Ctx, tenantId: string, deviceId: string, businessDate: string) {
  const base = `s.tenant_id = ? AND s.device_id = ? AND ${BIZ_DATE("s.local_created_at")} = ?`;
  const p = [tenantId, deviceId, businessDate];
  const sales = await first<Record<string, number | string>>(
    ctx.db,
    `SELECT COUNT(*) AS transactions, MIN(doc_number) AS first_doc, MAX(doc_number) AS last_doc,
            COALESCE(SUM(gross_sales),0) AS gross_sales, COALESCE(SUM(line_discounts + order_discount),0) AS regular_discounts,
            COALESCE(SUM(sc_pwd_discount),0) AS sc_pwd_discounts, COALESCE(SUM(sc_pwd_vat_removed),0) AS sc_pwd_vat_exemption,
            COALESCE(SUM(vatable_sales),0) AS vatable_sales, COALESCE(SUM(vat_amount),0) AS vat_amount,
            COALESCE(SUM(vat_exempt_sales),0) AS vat_exempt_sales, COALESCE(SUM(total),0) AS total_sales
       FROM sales s WHERE ${base} AND ${COUNTED}`,
    ...p,
  );
  const voids = await first<{ n: number; amount: number }>(ctx.db, `SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS amount FROM sales s WHERE ${base} AND s.status = 'voided'`, ...p);
  const refunds = await first<{ n: number; amount: number }>(
    ctx.db,
    `SELECT COUNT(*) AS n, COALESCE(SUM(r.amount),0) AS amount FROM sale_refunds r JOIN sales s ON s.id = r.sale_id WHERE s.tenant_id = ? AND s.device_id = ? AND ${BIZ_DATE("r.created_at")} = ?`,
    ...p,
  );
  const payments = await all(
    ctx.db,
    `SELECT sp.method, COUNT(*) AS count, SUM(sp.amount) AS amount FROM sale_payments sp JOIN sales s ON s.id = sp.sale_id WHERE ${base} AND ${COUNTED} GROUP BY sp.method`,
    ...p,
  );
  const totals = sales as Record<string, number | string> & { first_doc: string | null; last_doc: string | null };
  return { ...totals, voids, refunds, payments, net_sales: Number(totals.total_sales) - refunds!.amount };
}

export function registerReportRoutes(r: Router<Ctx>) {
  r.get("/api/v1/reports/sales-summary", async (req, ctx) => {
    const a = requireTenant(ctx, "reports.branch");
    const f = filters(req);
    const w = where(a, f);
    const group = new URL(req.url).searchParams.get("groupBy") ?? "day";
    const groupSql: Record<string, string> = {
      day: BIZ_DATE("s.local_created_at"),
      week: `strftime('%Y-W%W', s.local_created_at, '+8 hours')`,
      month: `strftime('%Y-%m', s.local_created_at, '+8 hours')`,
      year: `strftime('%Y', s.local_created_at, '+8 hours')`,
      branch: "s.branch_id",
      cashier: "s.cashier_id",
      channel: "s.channel",
    };
    if (!groupSql[group]) throw badRequest(`groupBy must be one of ${Object.keys(groupSql).join(", ")}`);
    const rows = await all(
      ctx.db,
      `SELECT ${groupSql[group]} AS bucket, COUNT(*) AS transactions, SUM(s.gross_sales) AS gross_sales,
              SUM(s.line_discounts + s.order_discount + s.sc_pwd_discount) AS discounts, SUM(s.vat_amount) AS vat,
              SUM(s.total) AS total_sales
         FROM sales s WHERE ${w.sql} AND ${COUNTED} GROUP BY bucket ORDER BY bucket`,
      ...w.params,
    );
    return respond(req, rows, `sales-by-${group}`);
  });

  r.get("/api/v1/reports/sales-by-product", async (req, ctx) => {
    const a = requireTenant(ctx, "reports.branch");
    const f = filters(req);
    const w = where(a, f);
    const rows = await all(
      ctx.db,
      `SELECT si.product_id, si.name, c.name AS category, SUM(si.quantity - si.refunded_qty) AS quantity, SUM(si.net) AS net_sales,
              SUM(ROUND(si.unit_cost * (si.quantity - si.refunded_qty))) AS cost
         FROM sale_items si JOIN sales s ON s.id = si.sale_id JOIN products p ON p.id = si.product_id
         LEFT JOIN product_categories c ON c.id = p.category_id
        WHERE ${w.sql} AND ${COUNTED} GROUP BY si.product_id ORDER BY net_sales DESC`,
      ...w.params,
    );
    return respond(req, rows, "sales-by-product");
  });

  r.get("/api/v1/reports/sales-by-payment", async (req, ctx) => {
    const a = requireTenant(ctx, "reports.branch");
    const w = where(a, filters(req));
    return respond(req, await all(ctx.db, `SELECT sp.method, COUNT(*) AS count, SUM(sp.amount) AS amount FROM sale_payments sp JOIN sales s ON s.id = sp.sale_id WHERE ${w.sql} AND ${COUNTED} GROUP BY sp.method`, ...w.params), "sales-by-payment");
  });

  /** Gross, discounts, refunds, net, taxes, COGS, gross profit, expenses, estimated profit. */
  r.get("/api/v1/reports/financial", async (req, ctx) => {
    const a = requireTenant(ctx, "reports.financial");
    const f = filters(req);
    const w = where(a, f);
    const s = await first<Record<string, number>>(
      ctx.db,
      `SELECT COALESCE(SUM(s.gross_sales),0) AS gross_sales, COALESCE(SUM(s.line_discounts + s.order_discount),0) AS discounts,
              COALESCE(SUM(s.sc_pwd_discount),0) AS sc_pwd_discounts, COALESCE(SUM(s.sc_pwd_vat_removed),0) AS sc_pwd_vat_exemption,
              COALESCE(SUM(s.vat_amount),0) AS vat, COALESCE(SUM(s.total),0) AS sales_after_discounts
         FROM sales s WHERE ${w.sql} AND ${COUNTED}`,
      ...w.params,
    );
    const refunds = await first<{ amount: number }>(ctx.db, `SELECT COALESCE(SUM(r.amount),0) AS amount FROM sale_refunds r JOIN sales s ON s.id = r.sale_id WHERE ${w.sql}`, ...w.params);
    const cogs = await first<{ amount: number }>(ctx.db, `SELECT COALESCE(SUM(ROUND(si.unit_cost * (si.quantity - si.refunded_qty))),0) AS amount FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE ${w.sql} AND ${COUNTED}`, ...w.params);
    const bf = branchFilter(a);
    const exp = await first<{ amount: number }>(
      ctx.db,
      `SELECT COALESCE(SUM(amount),0) AS amount FROM expenses WHERE tenant_id = ? AND ${bf.sql} AND voided_at IS NULL AND expense_date BETWEEN ? AND ? AND (? IS NULL OR branch_id = ?)`,
      a.tenantId,
      ...bf.params,
      f.from,
      f.to,
      f.branchId,
      f.branchId,
    );
    const netSales = s!.sales_after_discounts - refunds!.amount;
    const netOfVat = netSales - s!.vat;
    return json({
      ...s,
      refunds: refunds!.amount,
      net_sales: netSales,
      net_sales_excluding_vat: netOfVat,
      cost_of_goods_sold: cogs!.amount,
      gross_profit: netOfVat - cogs!.amount,
      expenses: exp!.amount,
      estimated_profit: netOfVat - cogs!.amount - exp!.amount,
      note: "Estimated profit excludes delivery platform fees until actual settlements are recorded.",
    });
  });

  r.get("/api/v1/reports/cashiers", async (req, ctx) => {
    const a = requireTenant(ctx, "reports.branch");
    const w = where(a, filters(req));
    const rows = await all(
      ctx.db,
      `SELECT s.cashier_id, u.full_name, COUNT(*) AS transactions, SUM(s.total) AS sales,
              SUM(s.line_discounts + s.order_discount + s.sc_pwd_discount) AS discounts,
              (SELECT COALESCE(SUM(r.amount),0) FROM sale_refunds r JOIN sales s2 ON s2.id = r.sale_id WHERE s2.cashier_id = s.cashier_id AND s2.tenant_id = s.tenant_id) AS refunds,
              (SELECT COALESCE(SUM(discrepancy),0) FROM cashier_shifts cs WHERE cs.cashier_id = s.cashier_id AND cs.tenant_id = s.tenant_id) AS cash_discrepancy
         FROM sales s JOIN users u ON u.id = s.cashier_id WHERE ${w.sql} AND ${COUNTED} GROUP BY s.cashier_id`,
      ...w.params,
    );
    return respond(req, rows, "cashiers");
  });

  r.get("/api/v1/reports/inventory-movements", async (req, ctx) => {
    const a = requireTenant(ctx, "inventory.view");
    const f = filters(req);
    const bf = branchFilter(a, "l.branch_id");
    const rows = await all(
      ctx.db,
      `SELECT l.product_id, p.name, l.movement_type, SUM(l.quantity) AS quantity, COUNT(*) AS entries
         FROM inventory_ledger l JOIN products p ON p.id = l.product_id
        WHERE l.tenant_id = ? AND ${bf.sql} AND ${BIZ_DATE("l.created_at")} BETWEEN ? AND ? AND (? IS NULL OR l.branch_id = ?)
        GROUP BY l.product_id, l.movement_type ORDER BY p.name`,
      a.tenantId,
      ...bf.params,
      f.from,
      f.to,
      f.branchId,
      f.branchId,
    );
    return respond(req, rows, "inventory-movements");
  });

  /** Delivery figures kept apart: gross is not what the merchant receives. */
  r.get("/api/v1/reports/delivery", async (req, ctx) => {
    const a = requireTenant(ctx, "reports.financial");
    const f = filters(req);
    const bf = branchFilter(a, "o.branch_id");
    const rows = await all(
      ctx.db,
      `SELECT o.platform, o.environment, COUNT(*) AS orders,
              SUM(CASE WHEN o.status = 'cancelled' OR o.status = 'rejected' THEN 1 ELSE 0 END) AS cancelled,
              SUM(o.gross_value) AS gross_order_value, SUM(o.platform_discount) AS platform_funded_discounts,
              SUM(o.merchant_discount) AS merchant_funded_discounts, SUM(o.customer_paid) AS customer_payments,
              SUM(o.commission) AS commissions, SUM(o.platform_charges) AS platform_charges,
              SUM(o.estimated_settlement) AS estimated_settlement, SUM(o.actual_settlement) AS actual_settlement,
              SUM(CASE WHEN o.actual_settlement IS NULL AND o.status = 'completed' THEN 1 ELSE 0 END) AS orders_awaiting_settlement
         FROM external_orders o
        WHERE o.tenant_id = ? AND ${bf.sql} AND ${BIZ_DATE("o.placed_at")} BETWEEN ? AND ? AND (? IS NULL OR o.branch_id = ?)
          AND o.environment = 'production'
        GROUP BY o.platform, o.environment`,
      a.tenantId,
      ...bf.params,
      f.from,
      f.to,
      f.branchId,
      f.branchId,
    );
    return respond(req, rows, "delivery");
  });

  // X and Z readings ------------------------------------------------------

  /** X-reading: a mid-day snapshot. Can be run any number of times and changes nothing. */
  r.post("/api/v1/readings/x", async (req, ctx) => {
    const a = requireTenant(ctx, "readings.x");
    const b = await readJson(req);
    const deviceId = v.str(b, "deviceId");
    const dev = await first<{ branch_id: string }>(ctx.db, "SELECT branch_id FROM registered_devices WHERE id = ? AND tenant_id = ?", deviceId, a.tenantId);
    if (!dev) throw forbidden();
    await assertBranch(ctx, a, dev.branch_id);
    const businessDate = v.str(b, "businessDate");
    const totals = await readingTotals(ctx, a.tenantId, deviceId, businessDate);
    const lastZ = await first<{ grand_total_after: number }>(ctx.db, "SELECT grand_total_after FROM daily_readings WHERE tenant_id = ? AND device_id = ? AND kind = 'Z' ORDER BY created_at DESC LIMIT 1", a.tenantId, deviceId);
    const id = uuid();
    const gtBefore = lastZ?.grand_total_after ?? 0;
    await stmt(
      ctx.db,
      "INSERT INTO daily_readings (id, tenant_id, branch_id, device_id, kind, business_date, first_doc, last_doc, totals, grand_total_before, grand_total_after, generated_by, created_at) VALUES (?,?,?,?, 'X', ?,?,?,?,?,?,?,?)",
      id,
      a.tenantId,
      dev.branch_id,
      deviceId,
      businessDate,
      totals.first_doc,
      totals.last_doc,
      JSON.stringify(totals),
      gtBefore,
      gtBefore + totals.net_sales,
      a.userId,
      nowIso(),
    ).run();
    return json({ id, kind: "X", businessDate, totals, grandTotalBefore: gtBefore, grandTotalAfter: gtBefore + totals.net_sales });
  });

  /**
   * Z-reading: end of day. Allowed once per device per business date
   * (enforced by a unique index). The running grand total carries forward
   * from the previous Z. Finalized readings are never edited.
   */
  r.post("/api/v1/readings/z", async (req, ctx) => {
    const a = requireTenant(ctx, "readings.z");
    const b = await readJson(req);
    const deviceId = v.str(b, "deviceId");
    const dev = await first<{ branch_id: string }>(ctx.db, "SELECT branch_id FROM registered_devices WHERE id = ? AND tenant_id = ?", deviceId, a.tenantId);
    if (!dev) throw forbidden();
    await assertBranch(ctx, a, dev.branch_id);
    const businessDate = v.str(b, "businessDate");
    const open = await first(ctx.db, `SELECT id FROM cashier_shifts WHERE tenant_id = ? AND device_id = ? AND status = 'open' AND ${BIZ_DATE("opened_at")} <= ?`, a.tenantId, deviceId, businessDate);
    if (open) throw conflict("close all shifts on this terminal before running the Z-reading");
    const totals = await readingTotals(ctx, a.tenantId, deviceId, businessDate);
    const lastZ = await first<{ grand_total_after: number; z_counter: number }>(ctx.db, "SELECT grand_total_after, z_counter FROM daily_readings WHERE tenant_id = ? AND device_id = ? AND kind = 'Z' ORDER BY created_at DESC LIMIT 1", a.tenantId, deviceId);
    const gtBefore = lastZ?.grand_total_after ?? 0;
    const zCounter = (lastZ?.z_counter ?? 0) + 1;
    const id = uuid();
    try {
      await ctx.db.batch([
        stmt(
          ctx.db,
          "INSERT INTO daily_readings (id, tenant_id, branch_id, device_id, kind, z_counter, business_date, first_doc, last_doc, totals, grand_total_before, grand_total_after, generated_by, created_at) VALUES (?,?,?,?, 'Z', ?,?,?,?,?,?,?,?,?)",
          id,
          a.tenantId,
          dev.branch_id,
          deviceId,
          zCounter,
          businessDate,
          totals.first_doc,
          totals.last_doc,
          JSON.stringify(totals),
          gtBefore,
          gtBefore + totals.net_sales,
          a.userId,
          nowIso(),
        ),
        auditStmt(ctx, "reading.z", { type: "daily_reading", id, after: { deviceId, businessDate, zCounter } }),
      ]);
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict(`a Z-reading already exists for ${businessDate} on this terminal`);
      throw e;
    }
    return json({ id, kind: "Z", zCounter, businessDate, totals, grandTotalBefore: gtBefore, grandTotalAfter: gtBefore + totals.net_sales }, 201);
  });

  r.get("/api/v1/readings", async (req, ctx) => {
    const a = requireTenant(ctx, "readings.x");
    const bf = branchFilter(a);
    const deviceId = new URL(req.url).searchParams.get("deviceId");
    return json(await all(ctx.db, `SELECT id, branch_id, device_id, kind, z_counter, business_date, first_doc, last_doc, grand_total_before, grand_total_after, created_at FROM daily_readings WHERE tenant_id = ? AND ${bf.sql} AND (? IS NULL OR device_id = ?) ORDER BY created_at DESC LIMIT 200`, a.tenantId, ...bf.params, deviceId, deviceId));
  });

  r.get("/api/v1/audit-logs", async (req, ctx) => {
    const a = requireTenant(ctx, "audit.view");
    const u = new URL(req.url).searchParams;
    return json(await all(ctx.db, "SELECT id, actor_user_id, actor_type, action, entity_type, entity_id, after_json, ip, created_at FROM audit_logs WHERE tenant_id = ? AND (? IS NULL OR entity_type = ?) ORDER BY created_at DESC LIMIT 500", a.tenantId, u.get("entityType"), u.get("entityType")));
  });

  /** Verifies the electronic journal hash chain for one terminal. */
  r.get("/api/v1/journal/:deviceId/verify", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "audit.view");
    const { sha256Hex } = await import("../crypto.js");
    const rows = await all<{ doc_number: string; content: string; prev_hash: string; hash: string }>(ctx.db, "SELECT doc_number, content, prev_hash, hash FROM electronic_journal_entries WHERE tenant_id = ? AND device_id = ? ORDER BY created_at, rowid", a.tenantId, p.deviceId);
    let prev = "GENESIS";
    for (const r of rows) {
      if (r.prev_hash !== prev || (await sha256Hex(r.prev_hash + r.content)) !== r.hash) return json({ valid: false, brokenAt: r.doc_number, entries: rows.length });
      prev = r.hash;
    }
    return json({ valid: true, entries: rows.length });
  });
}
