/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Palista (customer credit), today's prices, and exports.
 *
 * Palista: a sale paid with "credit" adds to the customer's balance (see
 * recordSale). Here the owner sees who owes what, records payments, sets
 * limits and due days, and sends a reminder.
 *
 * Today's prices: change many selling prices at once, with history.
 *
 * Exports: every list the business keeps, as a CSV file that opens in Excel
 * and Google Sheets (UTF-8 with a byte order mark so ₱ shows correctly).
 */
import { PAYMENT_METHODS } from "@precodes/core";
import { all, first, stmt, uuid, nowIso } from "../db.js";
import { HttpError, badRequest, json, notFound, readJson, v, type Router } from "../http.js";
import { auditStmt, branchFilter, changeFeedStmt, hasAny, requireTenant, type Ctx } from "../context.js";
import { requireModule } from "../modules-gate.js";
import { planAccess } from "../plan-gate.js";
import { emailConfigured, sendEmail, sendLater } from "../email.js";

const peso = (c: number) => `₱${(c / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function toCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  const cols = columns ?? (rows[0] ? Object.keys(rows[0]) : []);
  const esc = (x: unknown) => {
    const s = x === null || x === undefined ? "" : String(x);
    // A leading = + - @ makes spreadsheets run a formula; prefix with ' so the cell stays text.
    const safe = /^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\r\n");
}

/** Money columns come out in pesos with two decimals, so totals in Excel are right. */
function pesos(rows: Record<string, unknown>[], keys: string[]) {
  return rows.map((r) => {
    const o = { ...r };
    for (const k of keys) if (typeof o[k] === "number") o[k] = ((o[k] as number) / 100).toFixed(2);
    return o;
  });
}

interface Dataset {
  label: string;
  perm: string[];
  module?: string;
  money: string[];
  dated: boolean;
  sql: (branch: string) => string;
}

// Each query gets: tenant_id, from, to (Manila dates), branch filter params.
const DAY = (col: string) => `date(${col}, '+8 hours')`;
const DATASETS: Record<string, Dataset> = {
  sales: { label: "Sales", perm: ["reports.financial", "reports.branch"], money: ["gross_sales", "discounts", "vat_amount", "vatable_sales", "vat_exempt_sales", "total", "paid", "change_due"], dated: true,
    sql: (bf) => `SELECT s.doc_number AS receipt, ${DAY("s.local_created_at")} AS date, time(s.local_created_at, '+8 hours') AS time, br.name AS branch, u.full_name AS cashier, c.name AS customer, s.channel, s.status, s.gross_sales, (s.line_discounts + s.order_discount + s.sc_pwd_discount) AS discounts, s.vatable_sales, s.vat_amount, s.vat_exempt_sales, s.total, s.paid, s.change_due,
      (SELECT GROUP_CONCAT(method, ' + ') FROM sale_payments WHERE sale_id = s.id) AS paid_by
      FROM sales s JOIN branches br ON br.id = s.branch_id LEFT JOIN users u ON u.id = s.cashier_id LEFT JOIN customers c ON c.id = s.customer_id
      WHERE s.tenant_id = ? AND ${DAY("s.local_created_at")} BETWEEN ? AND ? AND ${bf} ORDER BY s.local_created_at` },
  sale_items: { label: "Items sold", perm: ["reports.financial", "reports.branch"], money: ["unit_price", "gross", "discount", "net", "unit_cost"], dated: true,
    sql: (bf) => `SELECT s.doc_number AS receipt, ${DAY("s.local_created_at")} AS date, br.name AS branch, si.name AS item, p.sku, si.quantity, p.unit, si.unit_price, si.gross, si.discount, si.net, si.unit_cost, si.refunded_qty
      FROM sale_items si JOIN sales s ON s.id = si.sale_id JOIN branches br ON br.id = s.branch_id LEFT JOIN products p ON p.id = si.product_id
      WHERE s.tenant_id = ? AND ${DAY("s.local_created_at")} BETWEEN ? AND ? AND ${bf} AND s.status != 'voided' ORDER BY s.local_created_at` },
  payments: { label: "Payments received", perm: ["reports.financial"], money: ["amount", "tendered"], dated: true,
    sql: (bf) => `SELECT s.doc_number AS receipt, ${DAY("s.local_created_at")} AS date, br.name AS branch, sp.method, sp.amount, sp.tendered, sp.reference, sp.card_last4
      FROM sale_payments sp JOIN sales s ON s.id = sp.sale_id JOIN branches br ON br.id = s.branch_id
      WHERE s.tenant_id = ? AND ${DAY("s.local_created_at")} BETWEEN ? AND ? AND ${bf} AND s.status != 'voided' ORDER BY s.local_created_at` },
  products: { label: "Products and prices", perm: ["products.view", "products.manage", "inventory.view"], money: ["cost_price", "selling_price", "discount_price"], dated: false,
    sql: () => `SELECT p.name, p.sku, p.barcode, c.name AS category, p.unit, p.cost_price, p.selling_price, p.discount_price, p.track_stock, p.min_stock, p.vat_exempt, p.is_ingredient, CASE WHEN p.archived_at IS NULL THEN 'active' ELSE 'archived' END AS status
      FROM products p LEFT JOIN product_categories c ON c.id = p.category_id WHERE p.tenant_id = ? AND ? IS NOT NULL AND ? IS NOT NULL ORDER BY p.name` },
  stock: { label: "Stock on hand", perm: ["inventory.view"], money: ["cost_price", "stock_value"], dated: false,
    sql: (bf) => `SELECT br.name AS branch, p.name AS product, p.sku, p.unit, i.on_hand, p.min_stock, CASE WHEN i.on_hand <= p.min_stock THEN 'low' ELSE '' END AS alert, p.cost_price, ROUND(i.on_hand * COALESCE(p.cost_price,0)) AS stock_value
      FROM inventory i JOIN products p ON p.id = i.product_id JOIN branches br ON br.id = i.branch_id WHERE i.tenant_id = ? AND ? IS NOT NULL AND ? IS NOT NULL AND ${bf.replace(/s\.branch_id/g, "i.branch_id")} ORDER BY br.name, p.name` },
  stock_movements: { label: "Stock movements", perm: ["inventory.view"], money: [], dated: true,
    sql: (bf) => `SELECT ${DAY("l.created_at")} AS date, time(l.created_at, '+8 hours') AS time, br.name AS branch, p.name AS product, l.quantity, l.movement_type, l.reason, l.reference_type, u.full_name AS by_user
      FROM inventory_ledger l JOIN products p ON p.id = l.product_id JOIN branches br ON br.id = l.branch_id LEFT JOIN users u ON u.id = l.user_id
      WHERE l.tenant_id = ? AND ${DAY("l.created_at")} BETWEEN ? AND ? AND ${bf.replace(/s\.branch_id/g, "l.branch_id")} ORDER BY l.created_at` },
  expenses: { label: "Expenses", perm: ["expenses.manage", "reports.financial"], module: "expenses", money: ["amount", "input_vat"], dated: true,
    sql: (bf) => `SELECT e.expense_date AS date, br.name AS branch, e.category, e.description, e.amount, e.input_vat, e.supplier_name, e.supplier_tin, e.payment_method, u.full_name AS recorded_by, CASE WHEN e.voided_at IS NULL THEN '' ELSE 'voided' END AS status
      FROM expenses e LEFT JOIN branches br ON br.id = e.branch_id LEFT JOIN users u ON u.id = e.recorded_by WHERE e.tenant_id = ? AND e.expense_date BETWEEN ? AND ? AND ${bf.replace(/s\.branch_id/g, "e.branch_id")} ORDER BY e.expense_date` },
  customers: { label: "Customers and balances", perm: ["customers.manage", "reports.financial"], money: ["credit_balance", "credit_limit"], dated: false,
    sql: () => `SELECT name, contact_number, email, address, loyalty_points, sc_pwd_type, credit_balance, credit_limit, credit_due_days, created_at FROM customers WHERE tenant_id = ? AND ? IS NOT NULL AND ? IS NOT NULL ORDER BY name` },
  palista: { label: "Palista entries", perm: ["customers.manage", "reports.financial"], module: "credit", money: ["amount"], dated: true,
    sql: () => `SELECT ${DAY("l.created_at")} AS date, c.name AS customer, l.kind, l.amount, l.method, l.note, u.full_name AS recorded_by
      FROM customer_ledger l JOIN customers c ON c.id = l.customer_id LEFT JOIN users u ON u.id = l.recorded_by WHERE l.tenant_id = ? AND ${DAY("l.created_at")} BETWEEN ? AND ? ORDER BY l.created_at` },
  shifts: { label: "Cashier shifts", perm: ["shifts.approve", "reports.financial"], money: ["opening_cash", "expected_cash", "actual_cash", "discrepancy"], dated: true,
    sql: (bf) => `SELECT ${DAY("sh.opened_at")} AS date, br.name AS branch, u.full_name AS cashier, sh.status, sh.opened_at, sh.closed_at, sh.opening_cash, sh.expected_cash, sh.actual_cash, sh.discrepancy, sh.closing_note
      FROM cashier_shifts sh JOIN branches br ON br.id = sh.branch_id LEFT JOIN users u ON u.id = sh.cashier_id WHERE sh.tenant_id = ? AND ${DAY("sh.opened_at")} BETWEEN ? AND ? AND ${bf.replace(/s\.branch_id/g, "sh.branch_id")} ORDER BY sh.opened_at` },
  attendance: { label: "Time records (DTR)", perm: ["people.manage"], module: "staff_hr", money: [], dated: true,
    sql: (bf) => `SELECT at.work_date AS date, u.full_name AS staff, br.name AS branch, time(at.time_in, '+8 hours') AS time_in, time(at.time_out, '+8 hours') AS time_out, ROUND((julianday(COALESCE(at.time_out, at.time_in)) - julianday(at.time_in)) * 24, 2) AS hours, at.ot_approved_min, at.source, at.note
      FROM attendance at JOIN users u ON u.id = at.user_id LEFT JOIN branches br ON br.id = at.branch_id WHERE at.tenant_id = ? AND at.work_date BETWEEN ? AND ? AND ${bf.replace(/s\.branch_id/g, "at.branch_id")} ORDER BY at.work_date, u.full_name` },
  payslips: { label: "Payslips", perm: ["payroll.manage"], module: "payroll", money: ["basic_pay", "gross", "deductions", "net"], dated: true,
    sql: () => `SELECT r.period_start, r.period_end, r.pay_date, u.full_name AS staff, ep.employee_no, ep.position, ps.basic_pay, ps.gross, ps.deductions, ps.net, ep.sss_no, ep.philhealth_no, ep.pagibig_no, ep.tin
      FROM payslips ps JOIN payroll_runs r ON r.id = ps.run_id JOIN users u ON u.id = ps.user_id LEFT JOIN employee_profiles ep ON ep.user_id = ps.user_id
      WHERE ps.tenant_id = ? AND r.status = 'released' AND r.pay_date BETWEEN ? AND ? ORDER BY r.pay_date, u.full_name` },
  audit: { label: "Audit log", perm: ["audit.view"], money: [], dated: true,
    sql: () => `SELECT a.created_at, u.full_name AS user, a.action, a.entity_type, a.entity_id, a.ip FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id WHERE a.tenant_id = ? AND ${DAY("a.created_at")} BETWEEN ? AND ? ORDER BY a.created_at` },
};

export function registerBusinessExtras(r: Router<Ctx>): void {
  // Palista -------------------------------------------------------------------
  r.get("/api/v1/palista", async (_req, ctx) => {
    const a = requireTenant(ctx, "customers.manage");
    await requireModule(ctx, a.tenantId, "credit");
    const rows = await all<Record<string, any>>(
      ctx.db,
      `SELECT c.id, c.name, c.contact_number, c.email, c.credit_balance, c.credit_limit, c.credit_due_days,
              (SELECT MIN(l.created_at) FROM customer_ledger l WHERE l.customer_id = c.id AND l.kind = 'charge' AND l.created_at > COALESCE((SELECT MAX(p.created_at) FROM customer_ledger p WHERE p.customer_id = c.id AND p.kind = 'payment'), '')) AS oldest_unpaid_at,
              (SELECT MAX(l.created_at) FROM customer_ledger l WHERE l.customer_id = c.id AND l.kind = 'payment') AS last_payment_at
         FROM customers c WHERE c.tenant_id = ? AND (c.credit_balance <> 0 OR c.credit_limit IS NOT NULL) ORDER BY c.credit_balance DESC`,
      a.tenantId,
    );
    const now = Date.now();
    const out = rows.map((r) => {
      const days = r.oldest_unpaid_at ? Math.floor((now - Date.parse(r.oldest_unpaid_at)) / 86_400_000) : 0;
      return { ...r, days_unpaid: r.credit_balance > 0 ? days : 0, overdue: r.credit_balance > 0 && r.credit_due_days != null && days > r.credit_due_days, over_limit: r.credit_limit != null && r.credit_balance > r.credit_limit };
    });
    return json({ customers: out, total: out.reduce((s: number, r: Record<string, any>) => s + Math.max(0, r.credit_balance), 0), overdue: out.filter((r) => r.overdue).length });
  });

  r.get("/api/v1/palista/:customerId", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "customers.manage");
    await requireModule(ctx, a.tenantId, "credit");
    const c = await first(ctx.db, "SELECT id, name, contact_number, email, credit_balance, credit_limit, credit_due_days FROM customers WHERE id = ? AND tenant_id = ?", p.customerId, a.tenantId);
    if (!c) throw notFound("customer");
    const entries = await all(ctx.db, "SELECT l.id, l.kind, l.amount, l.method, l.note, l.created_at, s.doc_number, u.full_name AS recorded_by FROM customer_ledger l LEFT JOIN sales s ON s.id = l.sale_id LEFT JOIN users u ON u.id = l.recorded_by WHERE l.customer_id = ? AND l.tenant_id = ? ORDER BY l.created_at DESC LIMIT 300", p.customerId, a.tenantId);
    return json({ ...c, entries });
  });

  r.post("/api/v1/palista/:customerId/payments", async (req, ctx, p) => {
    const a = requireTenant(ctx, "customers.manage");
    await requireModule(ctx, a.tenantId, "credit");
    const b = await readJson(req);
    const amount = v.int(b, "amount", { min: 1 });
    const method = v.oneOf(b, "method", PAYMENT_METHODS.filter((m) => m !== "credit"));
    const c = await first<{ credit_balance: number; name: string }>(ctx.db, "SELECT credit_balance, name FROM customers WHERE id = ? AND tenant_id = ?", p.customerId, a.tenantId);
    if (!c) throw notFound("customer");
    if (amount > c.credit_balance) throw badRequest(`${c.name} owes ${peso(c.credit_balance)}; the payment is more than that`);
    const id = uuid();
    const now = nowIso();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO customer_ledger (id, tenant_id, customer_id, branch_id, kind, amount, method, note, recorded_by, created_at) VALUES (?,?,?,?, 'payment', ?,?,?,?,?)", id, a.tenantId, p.customerId, v.str(b, "branchId", { optional: true }) ?? null, amount, method, v.str(b, "note", { optional: true, max: 300 }) ?? null, a.userId, now),
      stmt(ctx.db, "UPDATE customers SET credit_balance = credit_balance - ?, updated_at = ? WHERE id = ? AND tenant_id = ?", amount, now, p.customerId, a.tenantId),
      changeFeedStmt(ctx, a.tenantId, "customer", p.customerId),
      auditStmt(ctx, "palista.payment", { type: "customer", id: p.customerId, after: { amount, method } }),
    ]);
    return json({ id, balance: c.credit_balance - amount }, 201);
  });

  r.put("/api/v1/palista/:customerId/terms", async (req, ctx, p) => {
    const a = requireTenant(ctx, "customers.manage");
    await requireModule(ctx, a.tenantId, "credit");
    const b = await readJson(req);
    const limit = b.limit === null ? null : v.int(b, "limit", { min: 0 });
    const due = b.dueDays === null || b.dueDays === undefined ? null : v.int(b, "dueDays", { min: 1, max: 365 });
    const res = await stmt(ctx.db, "UPDATE customers SET credit_limit = ?, credit_due_days = ?, updated_at = ? WHERE id = ? AND tenant_id = ?", limit, due, nowIso(), p.customerId, a.tenantId).run();
    if (!res.meta?.changes) throw notFound("customer");
    await ctx.db.batch([changeFeedStmt(ctx, a.tenantId, "customer", p.customerId), auditStmt(ctx, "palista.terms", { type: "customer", id: p.customerId, after: { limit, due } })]);
    return json({ limit, dueDays: due });
  });

  /** A correction, for example a returned item or a debt forgiven. Negative lowers the balance. */
  r.post("/api/v1/palista/:customerId/adjust", async (req, ctx, p) => {
    const a = requireTenant(ctx, "customers.manage");
    if (!a.isOwner && !hasAny(a, "reports.financial")) throw new HttpError(403, "forbidden", "only the owner or a manager with financial reports can adjust a palista");
    const b = await readJson(req);
    const amount = v.int(b, "amount");
    if (!amount) throw badRequest("amount cannot be zero");
    const note = v.str(b, "note", { min: 3, max: 300 });
    const now = nowIso();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO customer_ledger (id, tenant_id, customer_id, kind, amount, note, recorded_by, created_at) SELECT ?, tenant_id, id, 'adjust', ?, ?, ?, ? FROM customers WHERE id = ? AND tenant_id = ?", uuid(), amount, note, a.userId, now, p.customerId, a.tenantId),
      stmt(ctx.db, "UPDATE customers SET credit_balance = credit_balance + ?, updated_at = ? WHERE id = ? AND tenant_id = ?", amount, now, p.customerId, a.tenantId),
      auditStmt(ctx, "palista.adjust", { type: "customer", id: p.customerId, after: { amount, note } }),
    ]);
    return json({ ok: true });
  });

  /** Emails the customer their balance when they have an email; always returns a message to send by SMS or Viber. */
  r.post("/api/v1/palista/:customerId/remind", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "customers.manage");
    const c = await first<{ name: string; email: string | null; credit_balance: number }>(ctx.db, "SELECT name, email, credit_balance FROM customers WHERE id = ? AND tenant_id = ?", p.customerId, a.tenantId);
    if (!c) throw notFound("customer");
    const biz = await first<{ name: string; contact_number: string }>(ctx.db, "SELECT name, contact_number FROM businesses WHERE tenant_id = ?", a.tenantId);
    const message = `Hi ${c.name}, paalala po mula sa ${biz?.name}: ang balanse ninyo ay ${peso(c.credit_balance)}. Salamat po! ${biz?.contact_number ?? ""}`.trim();
    let emailed = false;
    if (c.email && c.credit_balance > 0 && (await emailConfigured(ctx))) {
      emailed = true;
      await sendLater(ctx, sendEmail(ctx, { to: c.email, toName: c.name, tenantId: a.tenantId, template: "palista_reminder", data: { name: c.name, business: biz?.name ?? "", balance: peso(c.credit_balance), contact: biz?.contact_number ?? "" } }));
    }
    return json({ message, emailed });
  });

  // Today's prices ---------------------------------------------------------------
  r.put("/api/v1/products/prices", async (req, ctx) => {
    const a = requireTenant(ctx, "products.manage");
    const items = (await readJson(req)).items;
    if (!Array.isArray(items) || !items.length || items.length > 500) throw badRequest("items must be a list of 1 to 500 { id, price }");
    const now = nowIso();
    const s = [];
    let changed = 0;
    for (const it of items as Record<string, unknown>[]) {
      const id = v.str(it, "id", { max: 100 });
      const price = v.int(it, "price", { min: 0 });
      const cur = await first<{ selling_price: number }>(ctx.db, "SELECT selling_price FROM products WHERE id = ? AND tenant_id = ?", id, a.tenantId);
      if (!cur) throw notFound(`product ${id}`);
      if (cur.selling_price === price) continue;
      changed++;
      s.push(
        stmt(ctx.db, "UPDATE products SET selling_price = ?, version = version + 1, updated_at = ? WHERE id = ? AND tenant_id = ?", price, now, id, a.tenantId),
        stmt(ctx.db, "INSERT INTO price_history (id, tenant_id, product_id, old_price, new_price, changed_by, created_at) VALUES (?,?,?,?,?,?,?)", uuid(), a.tenantId, id, cur.selling_price, price, a.userId, now),
        changeFeedStmt(ctx, a.tenantId, "product", id),
      );
    }
    if (s.length) await ctx.db.batch([...s, auditStmt(ctx, "products.prices_updated", { type: "product", id: "bulk", after: { changed } })]);
    return json({ changed });
  });

  r.get("/api/v1/products/:id/price-history", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "products.view");
    return json(await all(ctx.db, "SELECT h.old_price, h.new_price, h.created_at, u.full_name AS changed_by FROM price_history h LEFT JOIN users u ON u.id = h.changed_by WHERE h.product_id = ? AND h.tenant_id = ? ORDER BY h.created_at DESC LIMIT 60", p.id, a.tenantId));
  });

  // Exports ------------------------------------------------------------------------
  r.get("/api/v1/exports", async (_req, ctx) => {
    const a = requireTenant(ctx);
    const acc = await planAccess(ctx, a.tenantId);
    return json(Object.entries(DATASETS).filter(([, d]) => hasAny(a, ...d.perm) && (!d.module || acc.allowed.has(d.module))).map(([id, d]) => ({ id, label: d.label, dated: d.dated })));
  });

  r.get("/api/v1/exports/:dataset", async (req, ctx, p) => {
    const a = requireTenant(ctx);
    const d = DATASETS[p.dataset];
    if (!d) throw notFound("export");
    if (!hasAny(a, ...d.perm)) throw new HttpError(403, "forbidden", `you cannot export ${d.label.toLowerCase()}`);
    if (d.module && !(await planAccess(ctx, a.tenantId)).allowed.has(d.module)) throw new HttpError(403, "plan_feature", `${d.label} is not in your plan`);
    const q = new URL(req.url).searchParams;
    const to = q.get("to") ?? new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
    const from = q.get("from") ?? `${to.slice(0, 7)}-01`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw badRequest("from and to must be dates, from first");
    if (Date.parse(to) - Date.parse(from) > 400 * 86_400_000) throw badRequest("export up to 400 days at a time");
    const branchId = q.get("branchId");
    const bf = branchFilter(a, "s.branch_id");
    const branchSql = `${bf.sql} AND (? IS NULL OR s.branch_id = ?)`;
    const usesBranch = d.sql("__BRANCH__").includes("__BRANCH__");
    const rows = await all<Record<string, unknown>>(ctx.db, d.sql(branchSql), a.tenantId, from, to, ...(usesBranch ? [...bf.params, branchId, branchId] : []));
    await auditStmt(ctx, "export.downloaded", { type: "export", id: p.dataset, after: { from, to, rows: rows.length } }).run();
    const out = pesos(rows, d.money);
    if (q.get("format") === "json") return json(out);
    const name = `${p.dataset}_${from}_to_${to}.csv`;
    return new Response(toCsv(out), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
  });
}
