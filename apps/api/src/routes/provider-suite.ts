/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Admin console, part two: revenue by month, trials to follow up, announcements
 * to businesses, storage and usage alerts, PTU and tax service tracking, and
 * Viber alerts to the admin.
 */
import { all, first, stmt, uuid, nowIso } from "../db.js";
import { hmacHex, timingSafeEqual } from "../crypto.js";
import { badRequest, json, notFound, readJson, unauthorized, v, type Router } from "../http.js";
import { auditStmt, requireProvider, requireTenant, type Ctx } from "../context.js";
import { notifyAdmin, viberSend } from "../notify.js";
import { outbound, saveSetting, setting } from "../settings.js";
import { logSecurityEvent } from "../security-center.js";

const DAY = 86_400_000;
const today = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
/** Cloudflare D1 free plan: 5 GB in all, 500 MB per database on the free plan's per-database cap. */
export const D1_LIMIT_BYTES = 500 * 1024 * 1024;

export async function storageUsage(ctx: Ctx) {
  let dbBytes: number | null = null;
  try {
    const r = await first<{ b: number }>(ctx.db, "SELECT (SELECT page_count FROM pragma_page_count()) * (SELECT page_size FROM pragma_page_size()) AS b");
    dbBytes = r?.b ?? null;
  } catch {
    dbBytes = null;
  }
  const [blobs, rows] = await ctx.db.batch([
    stmt(ctx.db, "SELECT COUNT(*) AS n, COALESCE(SUM(length(data)),0) AS bytes FROM stored_blobs"),
    stmt(ctx.db, "SELECT (SELECT COUNT(*) FROM sales) AS sales, (SELECT COUNT(*) FROM sale_items) AS sale_items, (SELECT COUNT(*) FROM audit_logs) AS audit_logs, (SELECT COUNT(*) FROM sync_logs) AS sync_logs, (SELECT COUNT(*) FROM tenants) AS tenants"),
  ]);
  const b = (blobs.results?.[0] ?? {}) as { n: number; bytes: number };
  // Without the pragma, estimate: blobs plus about 600 bytes per stored row.
  const r = (rows.results?.[0] ?? {}) as Record<string, number>;
  const estimate = b.bytes + 600 * Object.entries(r).filter(([k]) => k !== "tenants").reduce((s, [, x]) => s + (x ?? 0), 0);
  const used = dbBytes ?? estimate;
  return { usedBytes: used, exact: dbBytes !== null, limitBytes: D1_LIMIT_BYTES, percent: Math.round((used / D1_LIMIT_BYTES) * 1000) / 10, blobs: b, rows: r, r2: !!(ctx.env.MEDIA || ctx.env.BACKUPS) };
}

/** Daily: tell the admin when the database passes 80% or when compliance cases are due within 3 days. */
export async function dailyAdminChecks(ctx: Ctx): Promise<void> {
  const u = await storageUsage(ctx);
  if (u.percent >= 80) await notifyAdmin(ctx, "storage", `Database is ${u.percent}% full (${Math.round(u.usedBytes / 1048576)} MB of ${Math.round(u.limitBytes / 1048576)} MB). Turn on R2 for photos and backups, or upgrade the Cloudflare plan.`);
  const due = await all<{ title: string; name: string; due_date: string }>(ctx.db, "SELECT c.title, b.name, c.due_date FROM compliance_cases c JOIN businesses b ON b.tenant_id = c.tenant_id WHERE c.status NOT IN ('done','cancelled','filed','approved') AND c.due_date IS NOT NULL AND c.due_date <= ? ORDER BY c.due_date", new Date(Date.now() + 8 * 3_600_000 + 3 * DAY).toISOString().slice(0, 10));
  if (due.length) await notifyAdmin(ctx, "deadlines", `${due.length} PTU or tax task(s) due within 3 days: ${due.slice(0, 5).map((d) => `${d.name}, ${d.title}, ${d.due_date}`).join("; ")}`);
}

export function registerProviderSuite(r: Router<Ctx>): void {
  // Revenue -----------------------------------------------------------------
  r.get("/api/v1/provider/revenue", async (req, ctx) => {
    requireProvider(ctx, "provider.licenses.manage");
    const months = Math.min(24, Math.max(3, Number(new URL(req.url).searchParams.get("months") ?? 12)));
    const start = new Date(Date.now() + 8 * 3_600_000);
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - (months - 1));
    const from = start.toISOString().slice(0, 7);
    const [paid, firsts, lapsed, signups] = await ctx.db.batch([
      stmt(ctx.db, "SELECT substr(created_at,1,7) AS m, SUM(amount) AS amount, COUNT(*) AS n FROM payments WHERE status = 'completed' AND substr(created_at,1,7) >= ? GROUP BY m", from),
      // A business's first completed payment counts it as a new paying customer that month.
      stmt(ctx.db, "SELECT substr(f,1,7) AS m, COUNT(*) AS n FROM (SELECT MIN(created_at) AS f FROM payments WHERE status = 'completed' GROUP BY tenant_id) WHERE substr(f,1,7) >= ? GROUP BY m", from),
      // A paid license that expired without a newer active one counts as lost that month.
      stmt(ctx.db, "SELECT substr(l.expires_at,1,7) AS m, COUNT(*) AS n FROM license_keys l JOIN subscription_plans p ON p.id = l.plan_id WHERE p.code <> 'trial' AND l.status = 'expired' AND substr(l.expires_at,1,7) >= ? AND NOT EXISTS (SELECT 1 FROM license_keys l2 WHERE l2.tenant_id = l.tenant_id AND l2.status = 'active') GROUP BY m", from),
      stmt(ctx.db, "SELECT substr(created_at,1,7) AS m, COUNT(*) AS n FROM businesses WHERE substr(created_at,1,7) >= ? GROUP BY m", from),
    ]);
    const map = (x: { results?: unknown[] }, k: string) => new Map(((x.results ?? []) as Record<string, any>[]).map((r) => [r.m, r[k] ?? 0]));
    const P = map(paid, "amount"), N = map(paid, "n"), F = map(firsts, "n"), L = map(lapsed, "n"), S = map(signups, "n");
    const out = Array.from({ length: months }, (_, i) => {
      const d = new Date(start);
      d.setUTCMonth(start.getUTCMonth() + i);
      const m = d.toISOString().slice(0, 7);
      return { month: m, collected: P.get(m) ?? 0, payments: N.get(m) ?? 0, newPaying: F.get(m) ?? 0, lost: L.get(m) ?? 0, signups: S.get(m) ?? 0 };
    });
    const mrr = await first<{ v: number }>(ctx.db, "SELECT COALESCE(SUM(CASE p.billing_period WHEN 'yearly' THEN p.price / 12 ELSE p.price END),0) AS v FROM license_keys l JOIN subscription_plans p ON p.id = l.plan_id WHERE l.status = 'active' AND p.code <> 'trial'");
    return json({ months: out, mrr: Math.round(mrr?.v ?? 0) });
  });

  // Trials to follow up -------------------------------------------------------
  r.get("/api/v1/provider/trials", async (_req, ctx) => {
    requireProvider(ctx, "provider.businesses.view");
    const now = new Date().toISOString();
    return json(
      await all(
        ctx.db,
        `SELECT b.tenant_id, b.name, b.owner_name, b.email, b.contact_number, b.industry, b.industry_label, l.id AS license_id, l.expires_at, l.status,
                (SELECT COUNT(*) FROM sales s WHERE s.tenant_id = b.tenant_id) AS sales,
                (SELECT COUNT(*) FROM products pr WHERE pr.tenant_id = b.tenant_id) AS products,
                (SELECT COUNT(*) FROM users u WHERE u.tenant_id = b.tenant_id) AS users,
                (SELECT MAX(s.local_created_at) FROM sales s WHERE s.tenant_id = b.tenant_id) AS last_sale_at
           FROM license_keys l JOIN subscription_plans p ON p.id = l.plan_id JOIN businesses b ON b.tenant_id = l.tenant_id
          WHERE p.code = 'trial' AND l.expires_at BETWEEN ? AND ?
            AND NOT EXISTS (SELECT 1 FROM license_keys l2 JOIN subscription_plans p2 ON p2.id = l2.plan_id WHERE l2.tenant_id = l.tenant_id AND p2.code <> 'trial' AND l2.status = 'active')
          ORDER BY l.expires_at`,
        new Date(Date.now() - 14 * DAY).toISOString(),
        new Date(Date.now() + 14 * DAY).toISOString(),
      ).then((rows) => rows.map((r: any) => ({ ...r, daysLeft: Math.ceil((Date.parse(r.expires_at) - Date.parse(now)) / DAY) }))),
    );
  });

  // Announcements -------------------------------------------------------------
  r.get("/api/v1/provider/announcements", async (_req, ctx) => {
    requireProvider(ctx, "provider.businesses.manage");
    return json(await all(ctx.db, "SELECT a.*, (SELECT COUNT(*) FROM announcement_dismissals d WHERE d.announcement_id = a.id) AS dismissed FROM announcements a ORDER BY created_at DESC LIMIT 100"));
  });
  r.post("/api/v1/provider/announcements", async (req, ctx) => {
    const a = requireProvider(ctx, "provider.businesses.manage");
    const b = await readJson(req);
    const id = uuid();
    const tenants = Array.isArray(b.tenantIds) ? (b.tenantIds as unknown[]).map(String).slice(0, 500) : null;
    const startsAt = v.str(b, "startsAt", { optional: true }) ?? nowIso();
    const endsAt = v.str(b, "endsAt", { optional: true }) ?? null;
    if (endsAt && endsAt <= startsAt) throw badRequest("end must be after start");
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO announcements (id, title, body, tone, audience, starts_at, ends_at, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)", id, v.str(b, "title", { max: 120 }), v.str(b, "body", { max: 1000 }), v.oneOf(b, "tone", ["info", "warning", "new"] as const, { optional: true }) ?? "info", tenants?.length ? JSON.stringify(tenants) : null, startsAt, endsAt, a.userId, nowIso()),
      auditStmt(ctx, "provider.announcement_created", { tenantId: null, type: "announcement", id }),
    ]);
    return json({ id }, 201);
  });
  r.post("/api/v1/provider/announcements/:id/end", async (_req, ctx, p) => {
    requireProvider(ctx, "provider.businesses.manage");
    const res = await stmt(ctx.db, "UPDATE announcements SET ends_at = ? WHERE id = ?", nowIso(), p.id).run();
    if (!res.meta?.changes) throw notFound("announcement");
    return json({ ok: true });
  });
  /** What a signed-in business user sees on top of the dashboard. */
  r.get("/api/v1/announcements", async (_req, ctx) => {
    const a = requireTenant(ctx);
    const now = nowIso();
    const rows = await all<{ audience: string | null }>(ctx.db, "SELECT id, title, body, tone, audience, starts_at FROM announcements a WHERE starts_at <= ? AND (ends_at IS NULL OR ends_at > ?) AND NOT EXISTS (SELECT 1 FROM announcement_dismissals d WHERE d.announcement_id = a.id AND d.user_id = ?) ORDER BY starts_at DESC LIMIT 5", now, now, a.userId);
    return json(rows.filter((r) => !r.audience || (JSON.parse(r.audience) as string[]).includes(a.tenantId)).map(({ audience: _a, ...r }) => r));
  });
  r.post("/api/v1/announcements/:id/dismiss", async (_req, ctx, p) => {
    const a = requireTenant(ctx);
    await stmt(ctx.db, "INSERT OR IGNORE INTO announcement_dismissals (announcement_id, user_id, dismissed_at) VALUES (?,?,?)", p.id, a.userId, nowIso()).run();
    return json({ ok: true });
  });

  // Usage ---------------------------------------------------------------------
  r.get("/api/v1/provider/usage", async (_req, ctx) => {
    requireProvider(ctx, "provider.monitoring.view");
    const [u, alerts] = await Promise.all([storageUsage(ctx), all(ctx.db, "SELECT kind, message, channels, created_at FROM admin_alerts ORDER BY created_at DESC LIMIT 30")]);
    const top = await all(ctx.db, "SELECT b.name, b.tenant_id, COUNT(s.id) AS sales FROM businesses b LEFT JOIN sales s ON s.tenant_id = b.tenant_id GROUP BY b.tenant_id ORDER BY sales DESC LIMIT 10");
    return json({ ...u, top, alerts });
  });

  // PTU and tax service ------------------------------------------------------
  const KINDS = ["ptu", "tax_filing", "bir_registration", "other"] as const;
  const STATES = ["todo", "waiting_documents", "submitted", "approved", "filed", "done", "cancelled"] as const;
  r.get("/api/v1/provider/compliance", async (req, ctx) => {
    requireProvider(ctx, "provider.businesses.view");
    const q = new URL(req.url).searchParams;
    return json(await all(ctx.db, "SELECT c.*, b.name AS business_name, u.full_name AS assignee FROM compliance_cases c JOIN businesses b ON b.tenant_id = c.tenant_id LEFT JOIN users u ON u.id = c.assigned_to WHERE (? IS NULL OR c.tenant_id = ?) AND (? = 'all' OR c.status NOT IN ('done','cancelled')) ORDER BY c.due_date IS NULL, c.due_date, c.created_at DESC LIMIT 300", q.get("tenantId"), q.get("tenantId"), q.get("show") ?? "open"));
  });
  r.post("/api/v1/provider/compliance", async (req, ctx) => {
    const a = requireProvider(ctx, "provider.businesses.manage");
    const b = await readJson(req);
    const tenantId = v.str(b, "tenantId", { max: 100 });
    if (!(await first(ctx.db, "SELECT 1 FROM tenants WHERE id = ?", tenantId))) throw notFound("business");
    const id = uuid();
    const now = nowIso();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO compliance_cases (id, tenant_id, branch_id, kind, title, status, due_date, reference, assigned_to, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", id, tenantId, v.str(b, "branchId", { optional: true }) ?? null, v.oneOf(b, "kind", KINDS), v.str(b, "title", { max: 160 }), v.oneOf(b, "status", STATES, { optional: true }) ?? "todo", v.str(b, "dueDate", { optional: true }) ?? null, v.str(b, "reference", { optional: true, max: 120 }) ?? null, v.str(b, "assignedTo", { optional: true }) ?? a.userId, v.str(b, "note", { optional: true, max: 2000 }) ?? null, now, now),
      auditStmt(ctx, "provider.compliance_created", { tenantId, type: "compliance_case", id }),
    ]);
    return json({ id }, 201);
  });
  r.patch("/api/v1/provider/compliance/:id", async (req, ctx, p) => {
    requireProvider(ctx, "provider.businesses.manage");
    const b = await readJson(req);
    const cur = await first<{ tenant_id: string }>(ctx.db, "SELECT tenant_id FROM compliance_cases WHERE id = ?", p.id);
    if (!cur) throw notFound("case");
    const sets: string[] = [];
    const vals: unknown[] = [];
    if (b.status !== undefined) { sets.push("status = ?"); vals.push(v.oneOf(b, "status", STATES)); }
    for (const [k, col] of [["dueDate", "due_date"], ["reference", "reference"], ["note", "note"], ["title", "title"]] as const) if (b[k] !== undefined) { sets.push(`${col} = ?`); vals.push(b[k] === null ? null : v.str(b, k, { max: 2000 })); }
    if (!sets.length) throw badRequest("nothing to change");
    await ctx.db.batch([
      stmt(ctx.db, `UPDATE compliance_cases SET ${sets.join(", ")}, updated_at = ? WHERE id = ?`, ...vals, nowIso(), p.id),
      auditStmt(ctx, "provider.compliance_updated", { tenantId: cur.tenant_id, type: "compliance_case", id: p.id, after: b }),
    ]);
    return json({ ok: true });
  });
  /** The business sees the status of the work Precodes does for it. */
  r.get("/api/v1/compliance", async (_req, ctx) => {
    const a = requireTenant(ctx);
    return json(await all(ctx.db, "SELECT id, kind, title, status, due_date, reference, updated_at FROM compliance_cases WHERE tenant_id = ? AND status <> 'cancelled' ORDER BY (status IN ('done','filed','approved')), due_date", a.tenantId));
  });

  // Viber ---------------------------------------------------------------------
  /** Sets the bot's webhook and returns a code; the admin sends the code to the bot once. */
  r.post("/api/v1/provider/viber/connect", async (req, ctx) => {
    const a = requireProvider(ctx, "provider.settings.manage");
    const token = await setting(ctx, "viber.bot_token");
    if (!token) throw badRequest("save the Viber bot token first");
    const api = (await setting(ctx, "app.api_url")) ?? new URL(req.url).origin;
    const res = await outbound(ctx)("https://chatapi.viber.com/pa/set_webhook", { method: "POST", headers: { "content-type": "application/json", "X-Viber-Auth-Token": token }, body: JSON.stringify({ url: `${api}/api/v1/webhooks/viber`, event_types: ["message", "subscribed"], send_name: true }) });
    const j = (await res.json().catch(() => ({}))) as { status?: number; status_message?: string };
    if (j.status !== 0) throw badRequest(`Viber refused the webhook: ${j.status_message ?? res.status}`);
    const rand = crypto.getRandomValues(new Uint32Array(1))[0]! % 900_000;
    const code = `AP-${100_000 + rand}`;
    await saveSetting(ctx, "viber.connect_code", `${code}|${Date.now() + 15 * 60_000}`, a.userId);
    return json({ code });
  });
  r.post("/api/v1/provider/viber/test", async (_req, ctx) => {
    requireProvider(ctx, "provider.settings.manage");
    const receiver = await setting(ctx, "viber.receiver_id");
    if (!receiver) throw badRequest("connect Viber first");
    return json({ ok: await viberSend(ctx, receiver, "AsensoPro test alert. Viber alerts are working.") });
  });
  r.post("/api/v1/webhooks/viber", async (req, ctx) => {
    const token = await setting(ctx, "viber.bot_token");
    const raw = await req.text();
    if (raw.length > 256_000) throw badRequest("webhook body too large");
    const sig = (req.headers.get("x-viber-content-signature") ?? "").toLowerCase();
    if (!token || !sig || !timingSafeEqual(await hmacHex(token, raw), sig)) {
      await logSecurityEvent(ctx, {
        kind: "webhook_bad_signature",
        severity: "high",
        ip: ctx.ip,
        method: "POST",
        path: "/api/v1/webhooks/viber",
        summary: "Rejected Viber webhook with invalid or missing HMAC signature",
        detail: { provider: "viber", tokenConfigured: Boolean(token), signaturePresent: Boolean(sig) },
      });
      throw unauthorized("bad signature");
    }
    let e: { event?: string; sender?: { id?: string }; message?: { text?: string } } = {};
    try {
      e = JSON.parse(raw || "{}");
    } catch {
      throw badRequest("body must be JSON");
    }
    if (e.event === "message" && e.sender?.id && e.message?.text) {
      const saved = (await setting(ctx, "viber.connect_code")) ?? "";
      const [code, until] = saved.split("|");
      if (code && Number(until) > Date.now() && e.message.text.trim().toUpperCase() === code) {
        await saveSetting(ctx, "viber.receiver_id", e.sender.id, "viber");
        await saveSetting(ctx, "viber.connect_code", null, "viber");
        await viberSend(ctx, e.sender.id, "Connected. AsensoPro alerts will come here: demo requests, sign-ups, tickets, storage and deadlines.");
      }
    }
    return json({ ok: true });
  });
}

export { notifyAdmin };
