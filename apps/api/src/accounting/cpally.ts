/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * CPAlly Sales API v1 (https://api.cpally.ph): every sale, void and refund
 * goes to the business's own CPAlly books, where CPAlly does the VAT,
 * invoice numbering and accounting entries for BIR.
 *
 * Sent from the server only: CPAlly refuses browsers, and keys never reach a
 * device. A cron picks up what is not sent yet, so sales from tablets, the web
 * POS and the kiosk all go, in order, and a failed call is retried with the
 * same Idempotency-Key (no duplicates).
 */

import { all, first, stmt, nowIso, uuid, type D1PreparedStatement } from "../db.js";
import { decryptSecret } from "../crypto.js";
import type { Ctx } from "../context.js";
import { outbound } from "../settings.js";

export const CPALLY_URL = "https://api.cpally.ph";

const money = (c: number) => (Math.max(0, c) / 100).toFixed(2);
const qtyStr = (q: number) => String(Number(q.toFixed(4)));
/** The business date in Manila for a stored timestamp. */
export const manilaDate = (iso: string) => new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(0, 10);

export interface SaleRow {
  id: string;
  doc_number: string;
  channel: string;
  status: string;
  sc_pwd_discount: number;
  sc_pwd_vat_removed: number;
  vat_exempt_sales: number;
  total: number;
  local_created_at: string;
}
export interface ItemRow {
  id: string;
  sale_id: string;
  product_id: string;
  name: string;
  quantity: number;
  gross: number;
  net: number;
  product_name: string | null;
  sku: string | null;
  barcode: string | null;
  unit: string | null;
  is_service: number | null;
  vat_exempt: number | null;
}
export interface PayRow {
  sale_id: string;
  method: string;
  amount: number;
}

export type LineMap = Record<string, { line: number; qty: number }[]>;

/** Our item code in CPAlly: the SKU, else the barcode, else a stable code from the product id. */
export function productCode(it: Pick<ItemRow, "sku" | "barcode" | "product_id">): string {
  const raw = (it.sku?.trim() || it.barcode?.trim() || `AP-${it.product_id.replace(/-/g, "").slice(0, 10).toUpperCase()}`).slice(0, 50);
  return raw;
}

/**
 * The CPAlly sale for one of our sales. Prices are sent as charged (VAT-inclusive
 * for VAT businesses). Senior/PWD and VAT-exempt items go as "VAT Exempt" lines;
 * an order shared with a senior is split into an exempt and a vatable line, so
 * CPAlly's VAT matches the receipt.
 */
export function buildSale(sale: SaleRow, items: ItemRow[], pays: PayRow[], o: { vatRegistered: boolean; markVerified: boolean }): { body: Record<string, unknown>; lineMap: LineMap } | null {
  if (sale.total <= 0 || items.length === 0) return null;
  const lines: Record<string, unknown>[] = [];
  const lineMap: LineMap = {};
  const push = (it: ItemRow, qty: number, net: number, salesType?: string) => {
    if (Number(qtyStr(qty)) <= 0) return false;
    let unit = Math.round(it.gross / it.quantity);
    let lineGross = Math.round(unit * qty);
    if (lineGross < net) {
      unit = Math.ceil(net / qty);
      lineGross = Math.round(unit * qty);
    }
    const l: Record<string, unknown> = { qty: qtyStr(qty), unitPrice: money(unit) };
    const discount = lineGross - net;
    if (discount > 0) l.discount = money(discount);
    if (it.is_service) {
      l.code = productCode(it);
      l.description = it.name.slice(0, 500);
      l.transactionType = "Services";
    } else {
      l.product = { code: productCode(it), name: (it.product_name ?? it.name).slice(0, 200), uom: (it.unit || "pc").slice(0, 20) };
      l.description = it.name.slice(0, 500);
    }
    if (salesType) l.salesType = salesType;
    lines.push(l);
    (lineMap[it.id] ??= []).push({ line: lines.length, qty: Number(qtyStr(qty)) });
    return true;
  };

  const exemptItem = (it: ItemRow) => o.vatRegistered && !!it.vat_exempt;
  const others = items.filter((i) => !exemptItem(i));
  const exemptItemsNet = items.filter(exemptItem).reduce((n, i) => n + i.net, 0);
  // The part of the sale that is VAT-free because of a Senior or PWD claim.
  const scExemptNet = o.vatRegistered && sale.sc_pwd_discount + sale.sc_pwd_vat_removed > 0 ? Math.max(0, sale.vat_exempt_sales - exemptItemsNet) : 0;
  const othersGross = others.reduce((n, i) => n + i.gross, 0);
  const share = scExemptNet > 0 && othersGross > 0 ? Math.min(1, (scExemptNet + sale.sc_pwd_discount + sale.sc_pwd_vat_removed) / othersGross) : 0;

  for (const it of items) {
    if (exemptItem(it) || share >= 0.9999) {
      push(it, it.quantity, it.net, o.vatRegistered ? "VAT Exempt" : undefined);
    } else if (share > 0) {
      const exemptNet = Math.min(it.net, Math.round((scExemptNet * it.gross) / othersGross));
      const q = it.quantity * share;
      if (!push(it, q, exemptNet, "VAT Exempt")) push(it, it.quantity, it.net);
      else if (!push(it, it.quantity - q, it.net - exemptNet)) {
        // Too small to split: keep it as one exempt line.
        lines.pop();
        lineMap[it.id] = [];
        push(it, it.quantity, it.net, "VAT Exempt");
      }
    } else {
      push(it, it.quantity, it.net);
    }
  }
  if (lines.length === 0) return null;

  const onCredit = pays.filter((p) => p.method === "credit").reduce((n, p) => n + p.amount, 0);
  const paymentMethod = onCredit >= sale.total ? "Credit" : "Cash";
  const note = onCredit > 0 && paymentMethod === "Cash" ? ` (PHP ${money(onCredit)} on palista)` : "";
  const body: Record<string, unknown> = {
    date: manilaDate(sale.local_created_at),
    description: `AsensoPro sale ${sale.doc_number}${note}`.slice(0, 500),
    paymentMethod,
    reference: sale.doc_number.slice(0, 128),
    lines,
  };
  if (o.vatRegistered) body.vatInclusive = true;
  if (o.markVerified) body.isVerified = true;
  return { body, lineMap };
}

/** A credit memo for a refund, by the CPAlly line numbers the sale went out with. */
export function buildCreditMemo(
  refund: { doc_number: string; items: string; amount: number; created_at: string },
  original: { externalId: string; lineMap: LineMap; used: Record<string, number>; saleTotal: number; firstRefund: boolean },
  markVerified: boolean,
): { body: Record<string, unknown>; used: Record<string, number> } {
  const used = { ...original.used };
  const base: Record<string, unknown> = { original: { id: original.externalId }, date: manilaDate(refund.created_at), reference: refund.doc_number.slice(0, 128), description: `AsensoPro refund ${refund.doc_number}`.slice(0, 500) };
  if (markVerified) base.isVerified = true;
  if (original.firstRefund && refund.amount >= original.saleTotal) return { body: { ...base, returnAll: true }, used };
  const lines: { line: number; qty: string }[] = [];
  for (const r of JSON.parse(refund.items) as { saleItemId: string; quantity: number }[]) {
    let left = r.quantity;
    for (const part of original.lineMap[r.saleItemId] ?? []) {
      const room = part.qty - (used[part.line] ?? 0);
      if (left <= 1e-9 || room <= 1e-9) continue;
      const take = Math.min(room, left);
      used[part.line] = (used[part.line] ?? 0) + take;
      left -= take;
      lines.push({ line: part.line, qty: qtyStr(take) });
    }
  }
  return { body: { ...base, lines }, used };
}

export interface CpallyResult {
  ok: boolean;
  status: number;
  data: any;
  requestId: string | null;
  retry: boolean;
  code: string | null;
  message: string | null;
}

export async function cpallyPost(ctx: Ctx, key: string, path: string, body: unknown, idempotencyKey: string): Promise<CpallyResult> {
  try {
    const res = await outbound(ctx)(`${ctx.env.CPALLY_API_URL ?? CPALLY_URL}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "idempotency-key": idempotencyKey },
      body: JSON.stringify(body),
    });
    let data: any = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    const err = data?.error;
    const details = Array.isArray(err?.details) ? err.details.map((d: any) => `${d.field}: ${d.message}`).join("; ") : "";
    return {
      ok: res.ok,
      status: res.status,
      data,
      requestId: res.headers.get("x-request-id") ?? err?.requestId ?? null,
      retry: res.status === 429 || res.status >= 500,
      code: err?.code ?? (res.ok ? null : `http_${res.status}`),
      message: res.ok ? null : [err?.message ?? `CPAlly answered ${res.status}`, details].filter(Boolean).join(" - ").slice(0, 600),
    };
  } catch (e) {
    return { ok: false, status: 0, data: null, requestId: null, retry: true, code: "network", message: `CPAlly could not be reached: ${(e as Error).message}`.slice(0, 300) };
  }
}

/** What a key failure means for the owner, in plain words. */
export function keyProblem(r: CpallyResult): string | null {
  if (r.status === 401) return "CPAlly did not accept the API key. Copy it again from CPAlly, Developers, API Keys, or make a new one.";
  if (r.status === 403) return "This CPAlly key cannot record sales. In CPAlly, make a key with Create sales, Void sales and Credit memos ticked, and check that your CPAlly plan includes the API.";
  if (r.status === 402) return "Your CPAlly plan has used up its transactions for this month. Upgrade it in CPAlly; sending continues by itself after that.";
  return null;
}

/**
 * Checks a key without recording anything: an empty sale is refused for its
 * missing fields (422) only after the key is accepted.
 */
export async function checkKey(ctx: Ctx, key: string): Promise<{ ok: boolean; message: string }> {
  if (!/^cpk_[A-Za-z0-9_]{10,200}$/.test(key)) return { ok: false, message: "That does not look like a CPAlly API key. It starts with cpk_live_ (or cpk_test_)." };
  const r = await cpallyPost(ctx, key, "/v1/sales", {}, `ap-check-${uuid()}`);
  const problem = keyProblem(r);
  if (problem && r.status !== 402) return { ok: false, message: problem };
  if (r.status === 0 || r.status >= 500) return { ok: false, message: "CPAlly could not be reached just now. Try again in a minute." };
  if (r.status === 402) return { ok: true, message: problem! };
  return { ok: true, message: "Connected. CPAlly accepted the key." };
}

interface LinkRow {
  tenant_id: string;
  key_ciphertext: string;
  key_iv: string;
  status: string;
  mark_verified: number;
  send_from: string;
}

interface Work {
  kind: "sale" | "void" | "refund";
  refId: string;
  saleId: string;
  docNumber: string;
}

const minutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();

/** Sends what is due for the businesses that connected CPAlly. Called every minute by the cron and by "Send now". */
export async function runCpally(ctx: Ctx, opts: { tenantId?: string; limit?: number; tenants?: number } = {}): Promise<{ sent: number; failed: number }> {
  const links = opts.tenantId
    ? await all<LinkRow>(ctx.db, "SELECT * FROM accounting_links WHERE tenant_id = ? AND status != 'paused'", opts.tenantId)
    : // A business whose key was refused is tried again every 30 minutes, not every minute.
      await all<LinkRow>(ctx.db, "SELECT * FROM accounting_links WHERE status = 'connected' OR (status = 'error' AND COALESCE(last_run_at, '') < ?) ORDER BY COALESCE(last_run_at, '') LIMIT ?", minutes(-30), opts.tenants ?? 3);
  let sent = 0;
  let failed = 0;
  for (const link of links) {
    const r = await runTenant(ctx, link, opts.limit ?? 8);
    sent += r.sent;
    failed += r.failed;
  }
  return { sent, failed };
}

async function runTenant(ctx: Ctx, link: LinkRow, limit: number): Promise<{ sent: number; failed: number }> {
  const t = link.tenant_id;
  const now = nowIso();
  const key = await decryptSecret(link.key_ciphertext, link.key_iv, ctx.env.CREDENTIALS_KEY);
  const biz = await first<{ vat_registered: number }>(ctx.db, "SELECT vat_registered FROM businesses WHERE tenant_id = ?", t);
  const vatRegistered = !!biz?.vat_registered;

  // What to do, oldest first: retries that are due, new sales, then voids and refunds of sales already in CPAlly.
  const work: Work[] = [];
  const retries = await all<{ kind: Work["kind"]; ref_id: string; sale_id: string; doc_number: string }>(ctx.db, "SELECT kind, ref_id, sale_id, doc_number FROM accounting_exports WHERE tenant_id = ? AND status = 'retry' AND (next_attempt_at IS NULL OR next_attempt_at <= ?) ORDER BY created_at LIMIT ?", t, now, limit);
  for (const r of retries) work.push({ kind: r.kind, refId: r.ref_id, saleId: r.sale_id, docNumber: r.doc_number });
  if (work.length < limit) {
    const fresh = await all<{ id: string; doc_number: string }>(
      ctx.db,
      `SELECT s.id, s.doc_number FROM sales s WHERE s.tenant_id = ? AND s.local_created_at >= ?
         AND NOT EXISTS (SELECT 1 FROM accounting_exports e WHERE e.tenant_id = s.tenant_id AND e.kind = 'sale' AND e.ref_id = s.id)
       ORDER BY s.local_created_at LIMIT ?`,
      t,
      link.send_from,
      limit - work.length,
    );
    for (const s of fresh) work.push({ kind: "sale", refId: s.id, saleId: s.id, docNumber: s.doc_number });
  }
  if (work.length < limit) {
    const voids = await all<{ id: string; doc_number: string }>(
      ctx.db,
      `SELECT s.id, s.doc_number FROM sales s JOIN accounting_exports e ON e.tenant_id = s.tenant_id AND e.kind = 'sale' AND e.ref_id = s.id AND e.status = 'sent'
        WHERE s.tenant_id = ? AND s.status = 'voided' AND NOT EXISTS (SELECT 1 FROM accounting_exports x WHERE x.tenant_id = s.tenant_id AND x.kind = 'void' AND x.ref_id = s.id) LIMIT ?`,
      t,
      limit - work.length,
    );
    for (const s of voids) work.push({ kind: "void", refId: s.id, saleId: s.id, docNumber: s.doc_number });
  }
  if (work.length < limit) {
    const refunds = await all<{ id: string; sale_id: string; doc_number: string }>(
      ctx.db,
      `SELECT r.id, r.sale_id, r.doc_number FROM sale_refunds r JOIN accounting_exports e ON e.tenant_id = r.tenant_id AND e.kind = 'sale' AND e.ref_id = r.sale_id AND e.status = 'sent'
        WHERE r.tenant_id = ? AND NOT EXISTS (SELECT 1 FROM accounting_exports x WHERE x.tenant_id = r.tenant_id AND x.kind = 'refund' AND x.ref_id = r.id) ORDER BY r.created_at LIMIT ?`,
      t,
      limit - work.length,
    );
    for (const r of refunds) work.push({ kind: "refund", refId: r.id, saleId: r.sale_id, docNumber: r.doc_number });
  }
  if (work.length === 0) {
    await ctx.db.batch([stmt(ctx.db, "UPDATE accounting_links SET last_run_at = ? WHERE tenant_id = ?", now, t)]);
    return { sent: 0, failed: 0 };
  }

  // Everything the sales need, in a few queries.
  const saleIds = [...new Set(work.map((w) => w.saleId))];
  const marks = saleIds.map(() => "?").join(",");
  const sales = await all<SaleRow>(ctx.db, `SELECT id, doc_number, channel, status, sc_pwd_discount, sc_pwd_vat_removed, vat_exempt_sales, total, local_created_at FROM sales WHERE tenant_id = ? AND id IN (${marks})`, t, ...saleIds);
  const items = await all<ItemRow>(
    ctx.db,
    `SELECT i.id, i.sale_id, i.product_id, i.name, i.quantity, i.gross, i.net, p.name AS product_name, p.sku, p.barcode, p.unit, p.is_service, p.vat_exempt
       FROM sale_items i LEFT JOIN products p ON p.id = i.product_id WHERE i.tenant_id = ? AND i.sale_id IN (${marks}) ORDER BY i.rowid`,
    t,
    ...saleIds,
  );
  const pays = await all<PayRow>(ctx.db, `SELECT sale_id, method, amount FROM sale_payments WHERE tenant_id = ? AND sale_id IN (${marks})`, t, ...saleIds);
  const exportsOfSales = await all<{ id: string; ref_id: string; external_id: string | null; meta: string; status: string }>(ctx.db, `SELECT id, ref_id, external_id, meta, status FROM accounting_exports WHERE tenant_id = ? AND kind = 'sale' AND ref_id IN (${marks})`, t, ...saleIds);
  const priorRefunds = await all<{ sale_id: string; n: number }>(ctx.db, `SELECT sale_id, COUNT(*) AS n FROM accounting_exports WHERE tenant_id = ? AND kind = 'refund' AND status = 'sent' AND sale_id IN (${marks}) GROUP BY sale_id`, t, ...saleIds);

  const out: D1PreparedStatement[] = [];
  const record = (w: Work, f: { status: string; amount?: number; externalId?: string | null; externalNumber?: string | null; externalTotal?: number | null; review?: string | null; code?: string | null; error?: string | null; requestId?: string | null; meta?: string; nextAt?: string | null }) =>
    out.push(
      stmt(
        ctx.db,
        `INSERT INTO accounting_exports (id, tenant_id, kind, ref_id, sale_id, doc_number, status, attempts, next_attempt_at, amount, external_id, external_number, external_total, review_status, error_code, last_error, request_id, meta, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT (tenant_id, kind, ref_id) DO UPDATE SET status = excluded.status, attempts = accounting_exports.attempts + 1, next_attempt_at = excluded.next_attempt_at,
           amount = excluded.amount, external_id = COALESCE(excluded.external_id, accounting_exports.external_id), external_number = COALESCE(excluded.external_number, accounting_exports.external_number),
           external_total = COALESCE(excluded.external_total, accounting_exports.external_total), review_status = COALESCE(excluded.review_status, accounting_exports.review_status),
           error_code = excluded.error_code, last_error = excluded.last_error, request_id = excluded.request_id,
           meta = CASE WHEN excluded.meta = '{}' THEN accounting_exports.meta ELSE excluded.meta END, updated_at = excluded.updated_at`,
        uuid(), t, w.kind, w.refId, w.saleId, w.docNumber, f.status, f.nextAt ?? null, f.amount ?? 0, f.externalId ?? null, f.externalNumber ?? null, f.externalTotal ?? null, f.review ?? null, f.code ?? null, f.error ?? null, f.requestId ?? null, f.meta ?? "{}", now, now,
      ),
    );
  const attemptsOf = new Map((await all<{ kind: string; ref_id: string; attempts: number }>(ctx.db, `SELECT kind, ref_id, attempts FROM accounting_exports WHERE tenant_id = ? AND sale_id IN (${marks})`, t, ...saleIds)).map((r) => [`${r.kind}:${r.ref_id}`, r.attempts]));
  const fail = (w: Work, r: CpallyResult, amount: number) => {
    const n = (attemptsOf.get(`${w.kind}:${w.refId}`) ?? 0) + 1;
    // Busy or down: try again later, longer each time. Anything else needs a person.
    const retry = r.retry && n < 12;
    record(w, { status: retry ? "retry" : "attention", amount, code: r.code, error: r.message, requestId: r.requestId, nextAt: retry ? minutes(Math.min(60, 2 ** n)) : null });
  };

  let sent = 0;
  let failed = 0;
  let linkError: string | null = null;
  const pesos = (n: unknown) => (typeof n === "number" ? Math.round(n * 100) : null);

  for (const w of work) {
    const sale = sales.find((s) => s.id === w.saleId);
    if (!sale) continue;
    let r: CpallyResult;
    if (w.kind === "sale") {
      if (sale.status === "voided") {
        record(w, { status: "skipped", amount: sale.total, error: "Voided before it was sent; nothing to record." });
        continue;
      }
      const built = buildSale(sale, items.filter((i) => i.sale_id === sale.id), pays.filter((p) => p.sale_id === sale.id), { vatRegistered, markVerified: !!link.mark_verified });
      if (!built) {
        record(w, { status: "skipped", amount: sale.total, error: "Zero amount; nothing to record." });
        continue;
      }
      r = await cpallyPost(ctx, key, "/v1/sales", built.body, `ap-sale-${sale.id}`);
      if (r.ok) {
        record(w, { status: "sent", amount: sale.total, externalId: r.data?.id, externalNumber: r.data?.invoiceNumber ?? r.data?.referenceNumber, externalTotal: pesos(r.data?.totals?.invoiceAmount), review: r.data?.reviewStatus, requestId: r.requestId, meta: JSON.stringify({ lineMap: built.lineMap, used: {} }) });
      }
    } else if (w.kind === "void") {
      const ex = exportsOfSales.find((e) => e.ref_id === sale.id);
      r = await cpallyPost(ctx, key, "/v1/sales/void", { id: ex?.external_id }, `ap-void-${sale.id}`);
      // Already voided in CPAlly counts as done.
      if (r.ok || r.status === 409) record(w, { status: "sent", amount: sale.total, externalId: r.data?.id ?? ex?.external_id, externalNumber: r.data?.invoiceNumber, requestId: r.requestId });
    } else {
      const refund = await first<{ doc_number: string; items: string; amount: number; created_at: string }>(ctx.db, "SELECT doc_number, items, amount, created_at FROM sale_refunds WHERE id = ? AND tenant_id = ?", w.refId, t);
      const ex = exportsOfSales.find((e) => e.ref_id === sale.id);
      if (!refund || !ex?.external_id) continue;
      const meta = JSON.parse(ex.meta || "{}") as { lineMap?: LineMap; used?: Record<string, number> };
      const memo = buildCreditMemo(refund, { externalId: ex.external_id, lineMap: meta.lineMap ?? {}, used: meta.used ?? {}, saleTotal: sale.total, firstRefund: !priorRefunds.some((p) => p.sale_id === sale.id && p.n > 0) }, !!link.mark_verified);
      r = await cpallyPost(ctx, key, "/v1/credit-memos", memo.body, `ap-refund-${w.refId}`);
      if (r.ok) {
        record(w, { status: "sent", amount: refund.amount, externalId: r.data?.id, externalNumber: r.data?.invoiceNumber, externalTotal: pesos(r.data?.totals?.invoiceAmount), review: r.data?.reviewStatus, requestId: r.requestId });
        out.push(stmt(ctx.db, "UPDATE accounting_exports SET meta = ? WHERE id = ?", JSON.stringify({ ...meta, used: memo.used }), ex.id));
        ex.meta = JSON.stringify({ ...meta, used: memo.used });
      }
    }
    if (r.ok || (w.kind === "void" && r.status === 409)) {
      sent++;
      continue;
    }
    const problem = keyProblem(r);
    if (problem) {
      // The key or plan is the problem: stop here and tell the owner; nothing is marked failed.
      linkError = problem;
      break;
    }
    failed++;
    fail(w, r, sale.total);
  }

  out.push(
    linkError
      ? stmt(ctx.db, "UPDATE accounting_links SET status = 'error', last_error = ?, last_run_at = ?, updated_at = ? WHERE tenant_id = ?", linkError, now, now, t)
      : stmt(ctx.db, `UPDATE accounting_links SET status = 'connected', last_error = NULL, last_run_at = ?${sent > 0 ? ", last_success_at = ?" : ""} WHERE tenant_id = ?`, ...(sent > 0 ? [now, now, t] : [now, t])),
  );
  await ctx.db.batch(out);
  return { sent, failed };
}
