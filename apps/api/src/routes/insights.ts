/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * The owner's dashboard numbers and the tax page.
 *
 * /insights answers one dashboard in a single D1 batch: totals against the
 * period before, a day-by-day series, busy hours, best sellers, payments,
 * expenses by category and today so far. /tax/overview estimates the
 * business taxes for a year by quarter, with the coming BIR deadlines.
 * Amounts are centavos and dates are Manila business dates.
 */
import { compareSolePropRegimes, corporateIncomeTax, eightPercentTax, graduatedIncomeTax, percentageTax, quarterOf, quarterRange, taxDeadlines, VAT_THRESHOLD, type TaxRegime } from "@precodes/core";
import { first, stmt, uuid, nowIso } from "../db.js";
import { badRequest, forbidden, json, notFound, readJson, v, type Router } from "../http.js";
import { auditStmt, branchFilter, requireTenant, type Ctx } from "../context.js";
import { BIZ_DATE, COUNTED, filters, where } from "./reports.js";

const DAY = 86_400_000;
const shift = (d: string, days: number) => new Date(Date.parse(`${d}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const manilaToday = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
type Row = Record<string, any>;

export function registerInsightRoutes(r: Router<Ctx>): void {
  r.get("/api/v1/insights", async (req, ctx) => {
    const a = requireTenant(ctx, "reports.financial");
    const f = filters(req);
    const len = Math.round((Date.parse(f.to) - Date.parse(f.from)) / DAY) + 1;
    if (len < 1 || len > 400) throw badRequest("pick 1 to 400 days");
    const prev = { ...f, from: shift(f.from, -len), to: shift(f.from, -1) };
    const w = where(a, f);
    const wp = where(a, prev);
    const bf = branchFilter(a);
    const exp = (from: string, to: string) => [a.tenantId, ...bf.params, from, to, f.branchId, f.branchId];
    const expWhere = `tenant_id = ? AND ${bf.sql} AND voided_at IS NULL AND expense_date BETWEEN ? AND ? AND (? IS NULL OR branch_id = ?)`;
    const today = manilaToday();
    const wt = where(a, { ...f, from: today, to: today });

    // Net sales are sales after discounts, less refunds on those sales. Profit
    // is counted without VAT, less cost of goods, expenses and released payroll.
    const totals = (ww: { sql: string; params: unknown[] }) =>
      stmt(
        ctx.db,
        `SELECT COUNT(*) AS transactions, COALESCE(SUM(s.total),0) AS sales, COALESCE(SUM(s.vat_amount),0) AS vat,
                COALESCE(SUM(s.line_discounts + s.order_discount + s.sc_pwd_discount),0) AS discounts,
                COALESCE((SELECT SUM(r.amount) FROM sale_refunds r JOIN sales s ON s.id = r.sale_id WHERE ${ww.sql}),0) AS refunds,
                COALESCE((SELECT SUM(ROUND(si.unit_cost * (si.quantity - si.refunded_qty))) FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE ${ww.sql} AND ${COUNTED}),0) AS cogs
           FROM sales s WHERE ${ww.sql} AND ${COUNTED}`,
        ...ww.params,
        ...ww.params,
        ...ww.params,
      );
    const [cur, before, days, dayRefunds, dayCogs, hours, products, payments, categories, dayExp, expTotals, payroll, todayRow] = await ctx.db.batch([
      totals(w),
      totals(wp),
      stmt(ctx.db, `SELECT ${BIZ_DATE("s.local_created_at")} AS d, COUNT(*) AS n, SUM(s.total) AS sales, SUM(s.vat_amount) AS vat FROM sales s WHERE ${w.sql} AND ${COUNTED} GROUP BY d`, ...w.params),
      stmt(ctx.db, `SELECT ${BIZ_DATE("s.local_created_at")} AS d, SUM(r.amount) AS refunds FROM sale_refunds r JOIN sales s ON s.id = r.sale_id WHERE ${w.sql} GROUP BY d`, ...w.params),
      stmt(ctx.db, `SELECT ${BIZ_DATE("s.local_created_at")} AS d, SUM(ROUND(si.unit_cost * (si.quantity - si.refunded_qty))) AS cogs FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE ${w.sql} AND ${COUNTED} GROUP BY d`, ...w.params),
      stmt(ctx.db, `SELECT CAST(strftime('%w', s.local_created_at, '+8 hours') AS INTEGER) AS dow, CAST(strftime('%H', s.local_created_at, '+8 hours') AS INTEGER) AS h, COUNT(*) AS n, SUM(s.total) AS sales FROM sales s WHERE ${w.sql} AND ${COUNTED} GROUP BY dow, h`, ...w.params),
      stmt(ctx.db, `SELECT si.product_id AS id, si.name, SUM(si.quantity - si.refunded_qty) AS qty, SUM(si.net) AS sales, SUM(ROUND(si.unit_cost * (si.quantity - si.refunded_qty))) AS cost FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE ${w.sql} AND ${COUNTED} GROUP BY si.product_id ORDER BY sales DESC LIMIT 8`, ...w.params),
      stmt(ctx.db, `SELECT sp.method, COUNT(*) AS n, SUM(sp.amount) AS amount FROM sale_payments sp JOIN sales s ON s.id = sp.sale_id WHERE ${w.sql} AND ${COUNTED} GROUP BY sp.method ORDER BY amount DESC`, ...w.params),
      stmt(ctx.db, `SELECT category, COUNT(*) AS n, SUM(amount) AS amount FROM expenses WHERE ${expWhere} GROUP BY category ORDER BY amount DESC`, ...exp(f.from, f.to)),
      stmt(ctx.db, `SELECT expense_date AS d, SUM(amount) AS amount FROM expenses WHERE ${expWhere} GROUP BY d`, ...exp(f.from, f.to)),
      stmt(ctx.db, `SELECT (SELECT COALESCE(SUM(amount),0) FROM expenses WHERE ${expWhere}) AS cur, (SELECT COALESCE(SUM(amount),0) FROM expenses WHERE ${expWhere}) AS prev`, ...exp(f.from, f.to), ...exp(prev.from, prev.to)),
      // Payroll belongs to the whole business, so it shows only when no branch is picked.
      stmt(ctx.db, "SELECT pay_date AS d, totals FROM payroll_runs WHERE tenant_id = ? AND status = 'released' AND pay_date BETWEEN ? AND ? AND ? IS NULL", a.tenantId, prev.from, f.to, f.branchId),
      stmt(ctx.db, `SELECT COUNT(*) AS n, COALESCE(SUM(s.total),0) AS sales, MAX(s.local_created_at) AS last_at FROM sales s WHERE ${wt.sql} AND ${COUNTED}`, ...wt.params),
    ]);
    const rows = (x: { results?: unknown[] }) => (x.results ?? []) as Row[];
    const one = (x: { results?: unknown[] }) => (rows(x)[0] ?? {}) as Row;
    const payrollCost = (from: string, to: string) =>
      rows(payroll)
        .filter((p) => p.d >= from && p.d <= to)
        .reduce((s, p) => {
          const t = JSON.parse(p.totals || "{}");
          return s + (t.gross ?? 0) + (t.employer ?? 0);
        }, 0);
    const kpi = (t: Row, expenses: number, pay: number) => {
      const net = t.sales - t.refunds;
      const exVat = net - t.vat;
      const gross = exVat - t.cogs;
      const profit = gross - expenses - pay;
      return { netSales: net, transactions: t.transactions, avgTicket: t.transactions ? Math.round(net / t.transactions) : 0, grossProfit: gross, expenses, payroll: pay, profit, margin: exVat ? Math.round((profit / exVat) * 1000) / 10 : 0, discounts: t.discounts, refunds: t.refunds, vat: t.vat, cogs: t.cogs };
    };
    const et = one(expTotals);
    const k = kpi(one(cur), et.cur, payrollCost(f.from, f.to));
    const kp = kpi(one(before), et.prev, payrollCost(prev.from, prev.to));

    const by = (x: Row[], key: string) => new Map(x.map((r) => [r.d, r[key] ?? 0]));
    const ds = new Map(rows(days).map((r) => [r.d, r]));
    const rf = by(rows(dayRefunds), "refunds");
    const cg = by(rows(dayCogs), "cogs");
    const ex = by(rows(dayExp), "amount");
    const series = Array.from({ length: len }, (_, i) => {
      const d = shift(f.from, i);
      const s = ds.get(d) ?? { n: 0, sales: 0, vat: 0 };
      const net = s.sales - (rf.get(d) ?? 0);
      const e = ex.get(d) ?? 0;
      const pay = payrollCost(d, d);
      return { date: d, sales: net, transactions: s.n, expenses: e + pay, profit: net - s.vat - (cg.get(d) ?? 0) - e - pay };
    });
    const heat = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
    for (const h of rows(hours)) heat[h.dow][h.h] = h.sales;
    const t = one(todayRow);
    return json({
      period: { from: f.from, to: f.to, days: len },
      previous: { from: prev.from, to: prev.to },
      kpis: k,
      previousKpis: kp,
      series,
      heat,
      products: rows(products).map((p) => ({ ...p, profit: p.sales - p.cost })),
      payments: rows(payments),
      expenseCategories: [...rows(categories), ...(k.payroll ? [{ category: "Payroll (released)", n: 0, amount: k.payroll }] : [])].sort((x, y) => y.amount - x.amount),
      today: { date: today, sales: t.sales ?? 0, transactions: t.n ?? 0, lastSaleAt: t.last_at ?? null },
      updatedAt: nowIso(),
    });
  });

  r.get("/api/v1/tax/overview", async (req, ctx) => {
    const a = requireTenant(ctx, "reports.financial");
    if (a.branches !== "all") throw forbidden("taxes cover every branch; ask the owner");
    const year = Number(new URL(req.url).searchParams.get("year") ?? manilaToday().slice(0, 4));
    if (!Number.isInteger(year) || year < 2020 || year > 2100) throw badRequest("year must be a 4-digit year");
    const biz = await first<{ vat_registered: number; tax_regime: TaxRegime; tin: string | null }>(ctx.db, "SELECT vat_registered, tax_regime, tin FROM businesses WHERE tenant_id = ?", a.tenantId);
    const from = `${year}-01-01`;
    const to = `${year}-12-31`;
    const q = `((CAST(strftime('%m', s.local_created_at, '+8 hours') AS INTEGER) - 1) / 3) + 1`;
    const inYear = `s.tenant_id = ? AND ${BIZ_DATE("s.local_created_at")} BETWEEN ? AND ?`;
    const p = [a.tenantId, from, to];
    const [sales, refunds, cogs, exps, payroll, staff, cwtRows] = await ctx.db.batch([
      stmt(ctx.db, `SELECT ${q} AS q, SUM(s.total) AS total, SUM(s.vat_amount) AS vat, SUM(s.vatable_sales) AS vatable, SUM(s.vat_exempt_sales) AS exempt, SUM(s.sc_pwd_discount) AS scpwd FROM sales s WHERE ${inYear} AND ${COUNTED} GROUP BY q`, ...p),
      stmt(ctx.db, `SELECT ${q} AS q, SUM(r.amount) AS amount, SUM(CASE WHEN s.total > 0 THEN r.amount * 1.0 * s.vat_amount / s.total ELSE 0 END) AS vat FROM sale_refunds r JOIN sales s ON s.id = r.sale_id WHERE ${inYear} GROUP BY q`, ...p),
      stmt(ctx.db, `SELECT ${q} AS q, SUM(ROUND(si.unit_cost * (si.quantity - si.refunded_qty))) AS cogs FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE ${inYear} AND ${COUNTED} GROUP BY q`, ...p),
      stmt(ctx.db, "SELECT ((CAST(substr(expense_date, 6, 2) AS INTEGER) - 1) / 3) + 1 AS q, SUM(amount) AS amount, SUM(input_vat) AS input_vat FROM expenses WHERE tenant_id = ? AND voided_at IS NULL AND expense_date BETWEEN ? AND ? GROUP BY q", ...p),
      stmt(ctx.db, "SELECT r.pay_date AS d, r.totals, p.detail FROM payroll_runs r JOIN payslips p ON p.run_id = r.id WHERE r.tenant_id = ? AND r.status = 'released' AND r.pay_date BETWEEN ? AND ?", ...p),
      stmt(ctx.db, "SELECT COUNT(*) AS n FROM employee_profiles WHERE tenant_id = ? AND rate > 0", a.tenantId),
      stmt(ctx.db, "SELECT id, client_name, client_tin, certificate_date, year, quarter, gross_amount, tax_withheld, atc_code, notes, created_at FROM tax_withholding_credits WHERE tenant_id = ? AND year = ? ORDER BY certificate_date DESC, created_at DESC", a.tenantId, year),
    ]);
    const m = (x: { results?: unknown[] }) => new Map(((x.results ?? []) as Row[]).map((r) => [r.q, r]));
    const S = m(sales), R = m(refunds), C = m(cogs), E = m(exps);
    const cwtCertificates = (cwtRows.results ?? []) as Row[];
    const cwtQ = [0, 0, 0, 0, 0];
    let ytdCwtWithheld = 0;
    for (const c of cwtCertificates) {
      const qq = Number(c.quarter) || 1;
      const w = Number(c.tax_withheld) || 0;
      if (qq >= 1 && qq <= 4) cwtQ[qq] += w;
      ytdCwtWithheld += w;
    }
    // Payroll cost and tax withheld from each released payslip.
    const payQ = [0, 0, 0, 0, 0];
    const withheldMonth: Record<string, number> = {};
    for (const row of (payroll.results ?? []) as Row[]) {
      const d = JSON.parse(row.detail || "{}");
      const qq = Math.floor((Number(row.d.slice(5, 7)) - 1) / 3) + 1;
      payQ[qq] += (d.gross ?? 0) + (d.employer ?? []).reduce((s: number, l: Row) => s + l.amount, 0);
      const wt = (d.deductions ?? []).find((l: Row) => l.label === "Withholding tax")?.amount ?? 0;
      withheldMonth[row.d.slice(0, 7)] = (withheldMonth[row.d.slice(0, 7)] ?? 0) + wt;
    }
    const vatReg = !!biz?.vat_registered;
    const regime = biz?.tax_regime ?? "graduated";
    let ytdGross = 0;
    let ytdTaxable = 0;
    const today = manilaToday();
    const quarters = [1, 2, 3, 4].map((n) => {
      const s = S.get(n) ?? {}, r = R.get(n) ?? {}, c = C.get(n) ?? {}, e = E.get(n) ?? {};
      const net = (s.total ?? 0) - (r.amount ?? 0);
      const outputVat = Math.round((s.vat ?? 0) - (r.vat ?? 0));
      const inputVat = e.input_vat ?? 0;
      const exVat = net - outputVat;
      const taxable = exVat - (c.cogs ?? 0) - ((e.amount ?? 0) - inputVat) - payQ[n];
      ytdGross += vatReg ? exVat : net;
      ytdTaxable += taxable;
      const range = quarterRange(year, n);
      const due = n === 4 ? `${year + 1}-01-25` : `${year}-${String(n * 3 + 1).padStart(2, "0")}-25`;
      return {
        quarter: n,
        ...range,
        state: today < range.from ? "upcoming" : today > range.to ? "closed" : "open",
        grossSales: net,
        vatableSales: s.vatable ?? 0,
        vatExemptSales: s.exempt ?? 0,
        outputVat,
        inputVat,
        vatPayable: vatReg ? Math.max(0, outputVat - inputVat) : 0,
        percentageTax: !vatReg && regime !== "eight_percent" ? percentageTax(net) : 0,
        businessTaxForm: vatReg ? "2550Q" : regime === "eight_percent" ? null : "2551Q",
        businessTaxDue: due,
        expenses: e.amount ?? 0,
        payroll: payQ[n],
        cogs: c.cogs ?? 0,
        taxableIncome: taxable,
        cwtWithheld: cwtQ[n],
      };
    });
    const incomeTax = regime === "eight_percent" ? eightPercentTax(ytdGross) : regime === "corporate" ? corporateIncomeTax(ytdTaxable) : graduatedIncomeTax(ytdTaxable);
    const totalDeductions = quarters.reduce((s, x) => s + x.cogs + Math.max(0, x.expenses - x.inputVat) + x.payroll, 0);
    return json({
      year,
      vatRegistered: vatReg,
      regime,
      tin: biz?.tin ?? null,
      quarters,
      ytd: {
        grossSales: ytdGross,
        taxableIncome: ytdTaxable,
        incomeTaxEstimate: incomeTax,
        cwtWithheld: ytdCwtWithheld,
        netIncomeTaxPayable: Math.max(0, incomeTax - ytdCwtWithheld),
        cwtCarryover: Math.max(0, ytdCwtWithheld - incomeTax),
        businessTax: quarters.reduce((s, x) => s + x.vatPayable + x.percentageTax, 0),
        withheldOnSalaries: Object.values(withheldMonth).reduce((s, x) => s + x, 0),
      },
      cwtCertificates,
      regimeComparison: regime === "corporate" ? null : compareSolePropRegimes(ytdGross, totalDeductions, vatReg),
      withheldByMonth: Object.entries(withheldMonth).sort().map(([month, amount]) => ({ month, amount })),
      vatThreshold: VAT_THRESHOLD,
      // Non-VAT businesses must register for VAT once yearly sales pass ₱3M.
      nearVatThreshold: !vatReg && ytdGross >= VAT_THRESHOLD * 0.8,
      deadlines: taxDeadlines({ vatRegistered: vatReg, regime, hasEmployees: ((staff.results?.[0] as Row)?.n ?? 0) > 0 }, today, 120),
      note: "Estimates from AsensoPro records for planning. Your CPA or the Precodes tax team checks them before anything is filed.",
    });
  });

  r.post("/api/v1/tax/cwt", async (req, ctx) => {
    const a = requireTenant(ctx, "reports.financial");
    if (a.branches !== "all") throw forbidden("withholding certificates apply to the whole business");
    const b = await readJson(req);
    const clientName = v.str(b, "clientName", { min: 1, max: 140 });
    const clientTin = v.str(b, "clientTin", { optional: true, max: 24 });
    const certificateDate = v.str(b, "certificateDate", { min: 10, max: 10 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(certificateDate) || Number.isNaN(Date.parse(`${certificateDate}T00:00:00Z`))) {
      throw badRequest("certificateDate must be YYYY-MM-DD");
    }
    const year = Number(certificateDate.slice(0, 4));
    if (year < 2020 || year > 2100) throw badRequest("certificateDate year must be between 2020 and 2100");
    const quarter = quarterOf(certificateDate);
    const grossAmount = v.int(b, "grossAmount", { min: 0, max: 10_000_000_000 });
    const taxWithheld = v.int(b, "taxWithheld", { min: 1, max: 10_000_000_000 });
    if (grossAmount > 0 && taxWithheld > grossAmount) {
      throw badRequest("taxWithheld cannot exceed grossAmount");
    }
    const atcCode = v.str(b, "atcCode", { optional: true, max: 20 });
    const notes = v.str(b, "notes", { optional: true, max: 240 });
    const id = uuid();
    const createdAt = nowIso();
    await ctx.db.batch([
      stmt(
        ctx.db,
        `INSERT INTO tax_withholding_credits
         (id, tenant_id, client_name, client_tin, certificate_date, year, quarter, gross_amount, tax_withheld, atc_code, notes, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        id,
        a.tenantId,
        clientName,
        clientTin ?? null,
        certificateDate,
        year,
        quarter,
        grossAmount,
        taxWithheld,
        atcCode ? atcCode.toUpperCase() : null,
        notes ?? null,
        createdAt,
      ),
      auditStmt(ctx, "tax.cwt_added", { type: "tax_cwt", id, after: { clientName, certificateDate, grossAmount, taxWithheld, atcCode } }),
    ]);
    return json({ id, clientName, clientTin, certificateDate, year, quarter, grossAmount, taxWithheld, atcCode, notes, createdAt }, 201);
  });

  r.delete("/api/v1/tax/cwt/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "reports.financial");
    if (a.branches !== "all") throw forbidden("withholding certificates apply to the whole business");
    const existing = await first<{ id: string; client_name: string; tax_withheld: number }>(
      ctx.db,
      "SELECT id, client_name, tax_withheld FROM tax_withholding_credits WHERE id = ? AND tenant_id = ?",
      p.id,
      a.tenantId,
    );
    if (!existing) throw notFound("certificate");
    await ctx.db.batch([
      stmt(ctx.db, "DELETE FROM tax_withholding_credits WHERE id = ? AND tenant_id = ?", p.id, a.tenantId),
      auditStmt(ctx, "tax.cwt_deleted", { type: "tax_cwt", id: p.id, before: existing }),
    ]);
    return json({ ok: true });
  });

  r.put("/api/v1/tax/settings", async (req, ctx) => {
    const a = requireTenant(ctx, "settings.manage");
    if (!a.isOwner) throw forbidden("only the owner changes tax settings");
    const b = await readJson(req);
    const regime = v.oneOf(b, "regime", ["graduated", "eight_percent", "corporate"] as const);
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE businesses SET tax_regime = ?, updated_at = ? WHERE tenant_id = ?", regime, nowIso(), a.tenantId),
      auditStmt(ctx, "tax.regime_changed", { type: "business", id: a.tenantId, after: { regime } }),
    ]);
    return json({ regime });
  });
}
