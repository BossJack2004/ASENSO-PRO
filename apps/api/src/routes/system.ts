/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { all, first, stmt, uuid, nowIso } from "../db.js";
import { d1Bucket } from "../d1-bucket.js";
import { thread } from "./provider-tools.js";
import { notifyAdmin } from "../notify.js";
import { sendLater } from "../email.js";
import { badRequest, forbidden, json, notFound, readJson, v, type Router } from "../http.js";
import { sha256Hex, redact } from "../crypto.js";
import { auditStmt, requireProvider, requireTenant, type Ctx } from "../context.js";

const MAX_BACKUP_BYTES = 95 * 1024 * 1024; // under the Workers request body limit
const MAX_D1_BACKUP_BYTES = 1_800_000; // safe D1 statement limit when R2 is not bound

export function registerSystemRoutes(r: Router<Ctx>) {
  r.get("/api/v1/health", async (_req, ctx) => {
    const ok = await first<{ one: number }>(ctx.db, "SELECT 1 AS one");
    return json({ ok: ok?.one === 1, time: nowIso() });
  });

  /** Public: latest version per platform, for update checks and the download center. */
  r.get("/api/v1/app/versions/latest", async (req, ctx) => {
    const platform = new URL(req.url).searchParams.get("platform");
    return json(
      await all(
        ctx.db,
        `SELECT platform, version, min_supported, download_url, release_notes, released_at FROM application_versions a
          WHERE (? IS NULL OR platform = ?) AND released_at = (SELECT MAX(released_at) FROM application_versions b WHERE b.platform = a.platform)`,
        platform,
        platform,
      ),
    );
  });
  r.get("/api/v1/app/versions/history", async (req, ctx) => {
    const platform = new URL(req.url).searchParams.get("platform");
    return json(await all(ctx.db, "SELECT platform, version, min_supported, release_notes, released_at FROM application_versions WHERE (? IS NULL OR platform = ?) ORDER BY released_at DESC LIMIT 100", platform, platform));
  });

  /** Public redirect to the latest downloadable installer for a platform. */
  r.get("/api/v1/public/download/:platform", async (req, ctx, p) => {
    const platform = p.platform.toLowerCase();
    const row = await first<{ download_url: string | null }>(
      ctx.db,
      "SELECT download_url FROM application_versions WHERE platform = ? ORDER BY released_at DESC LIMIT 1",
      platform,
    );
    if (!row?.download_url) throw notFound("installer");
    const base = (ctx.env.WEB_URL ?? new URL(req.url).origin).replace(/\/+$/, "");
    const target = row.download_url.startsWith("http") ? row.download_url : `${base}${row.download_url.startsWith("/") ? "" : "/"}${row.download_url}`;
    return new Response(null, { status: 302, headers: { location: target } });
  });

  // Backups ---------------------------------------------------------------
  /**
   * A device uploads its SQLite file. The body is the raw file. The checksum
   * header must match what the server computes, so a truncated upload is
   * rejected instead of stored.
   */
  r.post("/api/v1/backups", async (req, ctx) => {
    const a = requireTenant(ctx, "backups.manage");
    const store = ctx.env.BACKUPS ?? d1Bucket(ctx.db);
    const maxBytes = ctx.env.BACKUPS ? MAX_BACKUP_BYTES : MAX_D1_BACKUP_BYTES;
    const deviceId = new URL(req.url).searchParams.get("deviceId");
    const claimed = req.headers.get("x-sha256");
    if (!claimed) throw badRequest("x-sha256 header is required");
    const buf = await req.arrayBuffer();
    if (buf.byteLength === 0) throw badRequest("empty backup");
    if (buf.byteLength > maxBytes) throw badRequest("backup is too large; enable R2 storage for large backups");
    const digest = await sha256Hex(new Uint8Array(buf));
    if (digest !== claimed.toLowerCase()) throw badRequest("checksum mismatch; upload was incomplete");
    const id = uuid();
    const key = `tenants/${a.tenantId}/backups/${id}.sqlite`;
    await store.put(key, buf);
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO backups (id, tenant_id, device_id, kind, r2_key, size_bytes, sha256, status, created_at) VALUES (?,?,?, 'device_upload', ?,?,?, 'verified', ?)", id, a.tenantId, deviceId, key, buf.byteLength, digest, nowIso()),
      auditStmt(ctx, "backup.uploaded", { type: "backup", id, after: { size: buf.byteLength } }),
    ]);
    return json({ id, sha256: digest, size: buf.byteLength }, 201);
  });

  r.get("/api/v1/backups", async (_req, ctx) => {
    const a = requireTenant(ctx, "backups.manage");
    return json(await all(ctx.db, "SELECT id, device_id, kind, size_bytes, sha256, status, created_at FROM backups WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 100", a.tenantId));
  });

  r.get("/api/v1/backups/:id/download", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "backups.manage");
    const store = ctx.env.BACKUPS ?? d1Bucket(ctx.db);
    const row = await first<{ r2_key: string; sha256: string }>(ctx.db, "SELECT r2_key, sha256 FROM backups WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!row) throw notFound("backup");
    const obj = await store.get(row.r2_key);
    if (!obj) throw notFound("backup file");
    await auditStmt(ctx, "backup.downloaded", { type: "backup", id: p.id }).run();
    return new Response(await obj.arrayBuffer(), { headers: { "content-type": "application/vnd.sqlite3", "x-sha256": row.sha256 } });
  });

  /** Public demo request form on the marketing website. */
  r.post("/api/v1/public/demo-requests", async (req, ctx) => {
    const b = await readJson(req);
    const id = uuid();
    await stmt(
      ctx.db,
      "INSERT INTO demo_requests (id, name, business_name, business_type, contact, status, created_at) VALUES (?,?,?,?,?, 'new', ?)",
      id,
      v.str(b, "name", { max: 120 }),
      v.str(b, "businessName", { max: 140 }),
      v.str(b, "businessType", { max: 80 }),
      v.str(b, "contact", { max: 160 }),
      nowIso(),
    ).run();
    await sendLater(ctx, notifyAdmin(ctx, "demo request", `New demo request: ${b.name} of ${b.businessName} (${b.businessType}), ${b.contact}`));
    return json({ id, ok: true }, 201);
  });

  r.get("/api/v1/provider/demo-requests", async (_req, ctx) => {
    requireProvider(ctx, "provider.businesses.view");
    return json(await all(ctx.db, "SELECT id, name, business_name, business_type, contact, status, created_at FROM demo_requests ORDER BY created_at DESC LIMIT 200"));
  });

  // Support ---------------------------------------------------------------
  r.post("/api/v1/support/tickets", async (req, ctx) => {
    const a = requireTenant(ctx);
    const b = await readJson(req);
    const id = uuid();
    await stmt(
      ctx.db,
      "INSERT INTO support_tickets (id, tenant_id, opened_by, subject, body, status, device_id, diagnostics, created_at, updated_at) VALUES (?,?,?,?,?, 'open', ?,?,?,?)",
      id,
      a.tenantId,
      a.userId,
      v.str(b, "subject", { max: 200 }),
      v.str(b, "body", { max: 5000 }),
      v.str(b, "deviceId", { optional: true }),
      // Diagnostics are redacted before storage: app version, sync queue counts, last errors.
      b.diagnostics ? JSON.stringify(redact(b.diagnostics)) : null,
      nowIso(),
      nowIso(),
    ).run();
    const biz = await first<{ name: string }>(ctx.db, "SELECT name FROM businesses WHERE tenant_id = ?", a.tenantId);
    await sendLater(ctx, notifyAdmin(ctx, "support ticket", `New ticket from ${biz?.name ?? "a business"}: ${b.subject}`));
    return json({ id }, 201);
  });

  r.get("/api/v1/support/tickets", async (_req, ctx) => {
    const a = requireTenant(ctx);
    return json(await all(ctx.db, "SELECT id, subject, status, access_granted_until, created_at, updated_at FROM support_tickets WHERE tenant_id = ? ORDER BY created_at DESC", a.tenantId));
  });

  /** The owner lets Precodes support read diagnostics for a limited time. */
  r.post("/api/v1/support/tickets/:id/grant-access", async (req, ctx, p) => {
    const a = requireTenant(ctx, "business.manage");
    const hours = v.int(await readJson(req), "hours", { min: 1, max: 72 });
    const until = new Date(Date.now() + hours * 3_600_000).toISOString();
    const res = await ctx.db.batch([
      stmt(ctx.db, "UPDATE support_tickets SET access_granted_until = ?, updated_at = ? WHERE id = ? AND tenant_id = ?", until, nowIso(), p.id, a.tenantId),
      auditStmt(ctx, "support.access_granted", { type: "support_ticket", id: p.id, after: { until } }),
    ]);
    if (!res[0].meta.changes) throw notFound("ticket");
    return json({ accessGrantedUntil: until });
  });

  r.get("/api/v1/provider/support/tickets", async (_req, ctx) => {
    requireProvider(ctx, "provider.support.manage");
    return json(await all(ctx.db, "SELECT t.id, t.tenant_id, b.name AS business_name, t.subject, t.status, t.access_granted_until, t.created_at FROM support_tickets t JOIN businesses b ON b.tenant_id = t.tenant_id ORDER BY t.created_at DESC LIMIT 200"));
  });

  /** Diagnostics only while the owner's grant is active. Every read is audited. */
  r.get("/api/v1/provider/support/tickets/:id", async (_req, ctx, p) => {
    requireProvider(ctx, "provider.support.manage");
    const t = await first<{ tenant_id: string; access_granted_until: string | null; device_id: string | null }>(ctx.db, "SELECT * FROM support_tickets WHERE id = ?", p.id);
    if (!t) throw notFound("ticket");
    const granted = !!t.access_granted_until && Date.parse(t.access_granted_until) > Date.now();
    await auditStmt(ctx, "provider.support_ticket_viewed", { tenantId: t.tenant_id, type: "support_ticket", id: p.id, after: { granted } }).run();
    const messages = await thread(ctx, p.id);
    if (!granted) return json({ ...t, messages, diagnostics: null, syncLogs: null, note: "the business has not granted access to diagnostics" });
    return json({
      ...t,
      messages,
      syncLogs: await all(ctx.db, "SELECT level, entity, message, created_at FROM sync_logs WHERE tenant_id = ? AND (? IS NULL OR device_id = ?) ORDER BY created_at DESC LIMIT 100", t.tenant_id, t.device_id, t.device_id),
      device: t.device_id ? await first(ctx.db, "SELECT terminal_code, platform, app_version, status, last_seen_at FROM registered_devices WHERE id = ?", t.device_id) : null,
    });
  });

  r.post("/api/v1/provider/support/tickets/:id/status", async (req, ctx, p) => {
    requireProvider(ctx, "provider.support.manage");
    const status = v.oneOf(await readJson(req), "status", ["open", "in_progress", "waiting_customer", "resolved", "closed"] as const);
    const t = await first<{ tenant_id: string }>(ctx.db, "SELECT tenant_id FROM support_tickets WHERE id = ?", p.id);
    if (!t) throw notFound("ticket");
    await ctx.db.batch([stmt(ctx.db, "UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ?", status, nowIso(), p.id), auditStmt(ctx, "provider.support_status", { tenantId: t.tenant_id, type: "support_ticket", id: p.id, after: { status } })]);
    return json({ ok: true });
  });

  r.get("/api/v1/notifications", async (req, ctx) => {
    const a = requireTenant(ctx);
    const branchId = new URL(req.url).searchParams.get("branchId");
    if (branchId && a.branches !== "all" && !a.branches.has(branchId)) throw forbidden();
    return json(await all(ctx.db, "SELECT id, branch_id, kind, message, read_at, created_at FROM notifications WHERE tenant_id = ? AND (? IS NULL OR branch_id = ?) AND read_at IS NULL ORDER BY created_at DESC LIMIT 100", a.tenantId, branchId, branchId));
  });
}
