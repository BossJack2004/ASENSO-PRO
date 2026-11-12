/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Tools for the Precodes admin console that were missing: one business's
 * full picture, the Precodes staff list, follow-up on website demo requests,
 * and a conversation on support tickets for both sides.
 */
import { all, first, stmt, uuid, nowIso } from "../db.js";
import { badRequest, forbidden, json, notFound, readJson, v, type Router } from "../http.js";
import { auditStmt, requireProvider, requireTenant, type Ctx } from "../context.js";
import { emailConfigured, sendEmail, sendLater } from "../email.js";
import { businessLoginUrl, webUrl } from "./business-link.js";

const daysAgo = (n: number) => new Date(Date.now() + 8 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);

export function registerProviderTools(r: Router<Ctx>): void {
  /** Everything about one business on one screen. Sales totals only, never line items. */
  r.get("/api/v1/provider/businesses/:tenantId", async (_req, ctx, p) => {
    requireProvider(ctx, "provider.businesses.view");
    const biz = await first<Record<string, unknown>>(ctx.db, "SELECT t.id AS tenant_id, t.status, b.name, b.owner_name, b.email, b.contact_number, b.address, b.website, b.industry, b.industry_label, b.deployment_mode, b.vat_registered, b.tin, b.slug, b.created_at FROM tenants t JOIN businesses b ON b.tenant_id = t.id WHERE t.id = ?", p.tenantId);
    if (!biz) throw notFound("business");
    const [license, branches, staff, devices, sales, tickets, payments, lastSync] = await ctx.db.batch([
      stmt(ctx.db, "SELECT l.id, l.status, l.expires_at, l.activated_at, sp.code AS plan_code, sp.name AS plan_name FROM license_keys l LEFT JOIN subscription_plans sp ON sp.id = l.plan_id WHERE l.tenant_id = ? ORDER BY (l.status = 'active') DESC, l.updated_at DESC LIMIT 1", p.tenantId),
      stmt(ctx.db, "SELECT id, name, address FROM branches WHERE tenant_id = ? AND archived_at IS NULL ORDER BY name", p.tenantId),
      stmt(ctx.db, "SELECT u.id, u.full_name, u.email, u.status, (SELECT MAX(s.created_at) FROM sessions s WHERE s.user_id = u.id) AS last_login_at, (SELECT GROUP_CONCAT(r.name, ', ') FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id) AS roles FROM users u WHERE u.tenant_id = ? ORDER BY u.created_at", p.tenantId),
      stmt(ctx.db, "SELECT id, terminal_code, platform, app_version, status, last_seen_at FROM registered_devices WHERE tenant_id = ? ORDER BY last_seen_at DESC", p.tenantId),
      stmt(ctx.db, "SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS total, MAX(local_created_at) AS last_sale_at FROM sales WHERE tenant_id = ? AND status <> 'voided' AND substr(local_created_at,1,10) >= ?", p.tenantId, daysAgo(30)),
      stmt(ctx.db, "SELECT id, subject, status, created_at FROM support_tickets WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 10", p.tenantId),
      stmt(ctx.db, "SELECT id, amount, status, created_at FROM payments WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 10", p.tenantId),
      stmt(ctx.db, "SELECT MAX(created_at) AS at, SUM(level = 'error') AS errors FROM sync_logs WHERE tenant_id = ? AND created_at >= ?", p.tenantId, daysAgo(7)),
    ]);
    const rows = (x: { results?: unknown[] }) => (x.results ?? []) as Record<string, unknown>[];
    await auditStmt(ctx, "provider.business_viewed", { tenantId: p.tenantId, type: "business", id: p.tenantId }).run();
    return json({
      ...biz,
      loginUrl: await businessLoginUrl(ctx, p.tenantId),
      license: rows(license)[0] ?? null,
      branches: rows(branches),
      staff: rows(staff),
      devices: rows(devices),
      sales30d: rows(sales)[0],
      tickets: rows(tickets),
      payments: rows(payments),
      sync7d: rows(lastSync)[0],
    });
  });

  r.get("/api/v1/provider/staff", async (_req, ctx) => {
    requireProvider(ctx, "provider.staff.manage");
    const rows = await all<Record<string, unknown>>(
      ctx.db,
      `SELECT u.id, u.full_name, u.email, u.status, (SELECT MAX(s.created_at) FROM sessions s WHERE s.user_id = u.id) AS last_login_at, (u.totp_secret_enc IS NOT NULL) AS has_2fa, r.system_role,
              (SELECT GROUP_CONCAT(rp.permission_code, ',') FROM role_permissions rp WHERE rp.role_id = r.id) AS permissions
         FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
        WHERE u.tenant_id IS NULL ORDER BY u.created_at`,
    );
    return json(rows.map((x) => ({ ...x, permissions: x.permissions ? String(x.permissions).split(",") : [] })));
  });

  r.post("/api/v1/provider/staff/:id/status", async (req, ctx, p) => {
    const a = requireProvider(ctx, "provider.staff.manage");
    const status = v.oneOf(await readJson(req), "status", ["active", "disabled"] as const);
    if (p.id === a.userId) throw badRequest("you cannot disable your own account");
    const u = await first<{ system_role: string }>(ctx.db, "SELECT r.system_role FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id WHERE u.id = ? AND u.tenant_id IS NULL", p.id);
    if (!u) throw notFound("staff");
    if (u.system_role === "provider_admin") throw forbidden("the main admin account cannot be disabled here");
    const now = nowIso();
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE users SET status = ?, updated_at = ? WHERE id = ?", status, now, p.id),
      ...(status === "disabled" ? [stmt(ctx.db, "UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL", now, p.id)] : []),
      auditStmt(ctx, "provider.staff_status", { tenantId: null, type: "user", id: p.id, after: { status } }),
    ]);
    return json({ status });
  });

  r.post("/api/v1/provider/demo-requests/:id", async (req, ctx, p) => {
    requireProvider(ctx, "provider.businesses.manage");
    const b = await readJson(req);
    const status = v.oneOf(b, "status", ["new", "contacted", "demo_done", "signed_up", "not_interested"] as const);
    const note = v.str(b, "note", { optional: true, max: 1000 }) ?? null;
    const res = await stmt(ctx.db, "UPDATE demo_requests SET status = ?, note = COALESCE(?, note), updated_at = ? WHERE id = ?", status, note, nowIso(), p.id).run();
    if (!res.meta?.changes) throw notFound("demo request");
    return json({ status });
  });

  // Ticket conversation -----------------------------------------------------

  r.get("/api/v1/support/tickets/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx);
    const t = await first(ctx.db, "SELECT id, subject, body, status, access_granted_until, created_at, updated_at FROM support_tickets WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!t) throw notFound("ticket");
    return json({ ...t, messages: await thread(ctx, p.id) });
  });

  r.post("/api/v1/support/tickets/:id/messages", async (req, ctx, p) => {
    const a = requireTenant(ctx);
    const t = await first<{ status: string }>(ctx.db, "SELECT status FROM support_tickets WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!t) throw notFound("ticket");
    const body = v.str(await readJson(req), "body", { max: 5000 });
    const now = nowIso();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO support_messages (id, ticket_id, author_id, from_provider, body, created_at) VALUES (?,?,?,0,?,?)", uuid(), p.id, a.userId, body, now),
      // A customer reply reopens a ticket that was waiting on them or resolved.
      stmt(ctx.db, "UPDATE support_tickets SET status = CASE WHEN status IN ('waiting_customer','resolved') THEN 'open' ELSE status END, updated_at = ? WHERE id = ?", now, p.id),
    ]);
    return json({ ok: true }, 201);
  });

  r.post("/api/v1/provider/support/tickets/:id/messages", async (req, ctx, p) => {
    const a = requireProvider(ctx, "provider.support.manage");
    const t = await first<{ tenant_id: string; subject: string; opened_by: string }>(ctx.db, "SELECT tenant_id, subject, opened_by FROM support_tickets WHERE id = ?", p.id);
    if (!t) throw notFound("ticket");
    const b = await readJson(req);
    const body = v.str(b, "body", { max: 5000 });
    const next = v.oneOf(b, "status", ["in_progress", "waiting_customer", "resolved"] as const, { optional: true }) ?? "waiting_customer";
    const now = nowIso();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO support_messages (id, ticket_id, author_id, from_provider, body, created_at) VALUES (?,?,?,1,?,?)", uuid(), p.id, a.userId, body, now),
      stmt(ctx.db, "UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ?", next, now, p.id),
      auditStmt(ctx, "provider.support_replied", { tenantId: t.tenant_id, type: "support_ticket", id: p.id, after: { status: next } }),
    ]);
    const to = await first<{ email: string; full_name: string }>(ctx.db, "SELECT email, full_name FROM users WHERE id = ?", t.opened_by);
    let emailed = false;
    if (to && (await emailConfigured(ctx))) {
      emailed = true;
      await sendLater(ctx, sendEmail(ctx, { to: to.email, toName: to.full_name, tenantId: t.tenant_id, template: "support_reply", data: { name: to.full_name, subject: t.subject, body, url: `${await webUrl(ctx)}/support` } }));
    }
    return json({ ok: true, emailed }, 201);
  });
}

export async function thread(ctx: Ctx, ticketId: string) {
  return all(ctx.db, "SELECT m.id, m.body, m.from_provider, m.created_at, u.full_name AS author FROM support_messages m LEFT JOIN users u ON u.id = m.author_id WHERE m.ticket_id = ? ORDER BY m.created_at", ticketId);
}
