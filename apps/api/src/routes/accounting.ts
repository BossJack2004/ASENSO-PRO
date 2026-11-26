/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { all, first, stmt, nowIso } from "../db.js";
import { badRequest, forbidden, json, notFound, readJson, v, type Router } from "../http.js";
import { encryptSecret, decryptSecret } from "../crypto.js";
import { auditStmt, requireTenant, type Ctx } from "../context.js";
import { checkKey, runCpally } from "../accounting/cpally.js";

/** Anyone who reads the money pages may see whether the books are up to date. */
function canSee(ctx: Ctx) {
  const a = requireTenant(ctx);
  if (!["integrations.manage", "reports.financial", "reports.branch", "expenses.manage", "readings.x"].some((p) => a.permissions.has(p))) throw forbidden();
  return a;
}

const startOfManilaDay = (date: string) => new Date(Date.parse(`${date}T00:00:00+08:00`)).toISOString();
const manilaToday = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);

export function registerAccountingRoutes(r: Router<Ctx>) {
  /** Connection, counts, what needs a person, and the latest sent items. The key itself is never returned. */
  r.get("/api/v1/accounting/cpally", async (_req, ctx) => {
    const a = canSee(ctx);
    const link = await first<any>(ctx.db, "SELECT status, key_hint, mark_verified, send_from, last_run_at, last_success_at, last_error, created_at FROM accounting_links WHERE tenant_id = ?", a.tenantId);
    if (!link) return json({ connected: false, canManage: a.permissions.has("integrations.manage") });
    const today = startOfManilaDay(manilaToday());
    const counts = await first<any>(
      ctx.db,
      `SELECT
         (SELECT COUNT(*) FROM accounting_exports WHERE tenant_id = ?1 AND status = 'sent') AS sent,
         (SELECT COUNT(*) FROM accounting_exports WHERE tenant_id = ?1 AND status = 'sent' AND kind = 'sale' AND created_at >= ?2) AS sent_today,
         (SELECT COALESCE(SUM(amount), 0) FROM accounting_exports WHERE tenant_id = ?1 AND status = 'sent' AND kind = 'sale' AND created_at >= ?2) AS sent_today_amount,
         (SELECT COUNT(*) FROM accounting_exports WHERE tenant_id = ?1 AND status = 'retry') AS retrying,
         (SELECT COUNT(*) FROM accounting_exports WHERE tenant_id = ?1 AND status = 'attention') AS attention,
         (SELECT COUNT(*) FROM sales s WHERE s.tenant_id = ?1 AND s.local_created_at >= ?3
            AND NOT EXISTS (SELECT 1 FROM accounting_exports e WHERE e.tenant_id = s.tenant_id AND e.kind = 'sale' AND e.ref_id = s.id)) AS waiting`,
      a.tenantId,
      today,
      link.send_from,
    );
    const problems = await all(ctx.db, "SELECT id, kind, doc_number, status, attempts, error_code, last_error, request_id, next_attempt_at, updated_at FROM accounting_exports WHERE tenant_id = ? AND status IN ('attention','retry') ORDER BY updated_at DESC LIMIT 20", a.tenantId);
    const recent = await all(ctx.db, "SELECT id, kind, doc_number, status, amount, external_number, external_total, review_status, updated_at FROM accounting_exports WHERE tenant_id = ? AND status IN ('sent','skipped') ORDER BY updated_at DESC LIMIT 15", a.tenantId);
    return json({
      connected: true,
      canManage: a.permissions.has("integrations.manage"),
      status: link.status,
      keyHint: link.key_hint,
      markVerified: !!link.mark_verified,
      sendFrom: link.send_from,
      lastRunAt: link.last_run_at,
      lastSuccessAt: link.last_success_at,
      lastError: link.last_error,
      connectedAt: link.created_at,
      counts: { sent: counts.sent, sentToday: counts.sent_today, sentTodayAmount: counts.sent_today_amount, waiting: counts.waiting + counts.retrying, attention: counts.attention },
      problems,
      recent,
    });
  });

  /** Paste a key (it is checked with CPAlly first), or change the options. */
  r.put("/api/v1/accounting/cpally", async (req, ctx) => {
    const a = requireTenant(ctx, "integrations.manage");
    const b = await readJson(req);
    const apiKey = v.str(b, "apiKey", { optional: true, max: 300 })?.trim();
    const markVerified = typeof b.markVerified === "boolean" ? b.markVerified : undefined;
    const sendFromDate = v.str(b, "sendFrom", { optional: true, max: 10 });
    if (sendFromDate && !/^\d{4}-\d{2}-\d{2}$/.test(sendFromDate)) throw badRequest("sendFrom must be a date (YYYY-MM-DD)");
    const existing = await first<{ tenant_id: string }>(ctx.db, "SELECT tenant_id FROM accounting_links WHERE tenant_id = ?", a.tenantId);
    const now = nowIso();
    if (apiKey) {
      const check = await checkKey(ctx, apiKey);
      if (!check.ok) return json({ error: { code: "cpally_key", message: check.message } }, 422);
      const { ciphertext, iv } = await encryptSecret(apiKey, ctx.env.CREDENTIALS_KEY);
      const hint = `…${apiKey.slice(-4)}`;
      const sendFrom = sendFromDate ? startOfManilaDay(sendFromDate) : startOfManilaDay(manilaToday());
      await ctx.db.batch([
        existing
          ? stmt(ctx.db, `UPDATE accounting_links SET key_ciphertext = ?, key_iv = ?, key_hint = ?, status = 'connected', last_error = NULL, updated_at = ?${sendFromDate ? ", send_from = ?" : ""}${markVerified !== undefined ? ", mark_verified = ?" : ""} WHERE tenant_id = ?`, ...[ciphertext, iv, hint, now, ...(sendFromDate ? [sendFrom] : []), ...(markVerified !== undefined ? [markVerified ? 1 : 0] : []), a.tenantId])
          : stmt(ctx.db, "INSERT INTO accounting_links (tenant_id, provider, key_ciphertext, key_iv, key_hint, status, mark_verified, send_from, connected_by, created_at, updated_at) VALUES (?, 'cpally', ?, ?, ?, 'connected', ?, ?, ?, ?, ?)", a.tenantId, ciphertext, iv, hint, markVerified ? 1 : 0, sendFrom, a.userId, now, now),
        auditStmt(ctx, "cpally.connected", { type: "accounting_link", id: a.tenantId, after: { keyHint: hint } }),
      ]);
      return json({ ok: true, message: check.message });
    }
    if (!existing) throw badRequest("Paste the CPAlly API key first.");
    const sets: string[] = [];
    const vals: unknown[] = [];
    if (markVerified !== undefined) sets.push("mark_verified = ?"), vals.push(markVerified ? 1 : 0);
    if (sendFromDate) sets.push("send_from = ?"), vals.push(startOfManilaDay(sendFromDate));
    if (typeof b.paused === "boolean") sets.push("status = ?"), vals.push(b.paused ? "paused" : "connected");
    if (sets.length === 0) throw badRequest("nothing to change");
    await ctx.db.batch([stmt(ctx.db, `UPDATE accounting_links SET ${sets.join(", ")}, updated_at = ? WHERE tenant_id = ?`, ...vals, now, a.tenantId)]);
    return json({ ok: true });
  });

  /** Checks the saved key again with CPAlly. */
  r.post("/api/v1/accounting/cpally/test", async (_req, ctx) => {
    const a = requireTenant(ctx, "integrations.manage");
    const link = await first<{ key_ciphertext: string; key_iv: string }>(ctx.db, "SELECT key_ciphertext, key_iv FROM accounting_links WHERE tenant_id = ?", a.tenantId);
    if (!link) throw notFound("CPAlly connection");
    const check = await checkKey(ctx, await decryptSecret(link.key_ciphertext, link.key_iv, ctx.env.CREDENTIALS_KEY));
    await ctx.db.batch([stmt(ctx.db, "UPDATE accounting_links SET status = ?, last_error = ?, updated_at = ? WHERE tenant_id = ? AND status != 'paused'", check.ok ? "connected" : "error", check.ok ? null : check.message, nowIso(), a.tenantId)]);
    return json(check, check.ok ? 200 : 422);
  });

  /** Sends what is waiting now instead of within the minute. */
  r.post("/api/v1/accounting/cpally/run", async (_req, ctx) => {
    const a = canSee(ctx);
    const link = await first<{ status: string }>(ctx.db, "SELECT status FROM accounting_links WHERE tenant_id = ?", a.tenantId);
    if (!link) throw notFound("CPAlly connection");
    if (link.status === "error") await ctx.db.batch([stmt(ctx.db, "UPDATE accounting_links SET status = 'connected' WHERE tenant_id = ?", a.tenantId)]);
    return json(await runCpally(ctx, { tenantId: a.tenantId, limit: 20 }));
  });

  /** Try one again after fixing it in CPAlly (for example a product that was inactive). */
  r.post("/api/v1/accounting/cpally/exports/:id/retry", async (_req, ctx, p) => {
    const a = canSee(ctx);
    const row = await first(ctx.db, "SELECT id FROM accounting_exports WHERE id = ? AND tenant_id = ? AND status IN ('attention','retry')", p.id, a.tenantId);
    if (!row) throw notFound("item to send");
    await ctx.db.batch([stmt(ctx.db, "UPDATE accounting_exports SET status = 'retry', next_attempt_at = NULL, updated_at = ? WHERE id = ?", nowIso(), p.id)]);
    return json(await runCpally(ctx, { tenantId: a.tenantId, limit: 20 }));
  });

  /** Stops sending and forgets the key. What was sent stays in CPAlly and in the list here. */
  r.delete("/api/v1/accounting/cpally", async (_req, ctx) => {
    const a = requireTenant(ctx, "integrations.manage");
    await ctx.db.batch([stmt(ctx.db, "DELETE FROM accounting_links WHERE tenant_id = ?", a.tenantId), auditStmt(ctx, "cpally.disconnected", { type: "accounting_link", id: a.tenantId })]);
    return json({ ok: true });
  });
}
