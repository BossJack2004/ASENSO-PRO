/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { generateLicenseKey, PROVIDER_PERMISSIONS } from "@precodes/core";
import { all, first, stmt, uuid, nowIso } from "../db.js";
import { badRequest, json, notFound, readJson, v, type Router } from "../http.js";
import { hashPassword } from "../crypto.js";
import { auditStmt, requireProvider, type Ctx } from "../context.js";
import { securityOverviewCounts } from "../security-center.js";

/**
 * Precodes provider administration. These routes never return sales,
 * customers, or other business records. Support staff see that data only
 * through a support ticket with an active, owner-granted access window.
 */
export function registerProviderRoutes(r: Router<Ctx>) {
  r.get("/api/v1/provider/overview", async (_req, ctx) => {
    requireProvider(ctx, "provider.monitoring.view");
    const row = await first(
      ctx.db,
      `SELECT
        (SELECT COUNT(*) FROM tenants) AS businesses_total,
        (SELECT COUNT(*) FROM demo_requests WHERE status = 'new') AS demo_requests_new,
        (SELECT COUNT(*) FROM tenants WHERE status = 'active') AS businesses_active,
        (SELECT COUNT(*) FROM tenants WHERE status = 'suspended') AS businesses_suspended,
        (SELECT COUNT(*) FROM license_keys WHERE status = 'active') AS licenses_active,
        (SELECT COUNT(*) FROM license_keys WHERE status = 'expired' OR (status = 'active' AND expires_at < ?1)) AS licenses_expired,
        (SELECT COUNT(*) FROM license_keys WHERE status = 'unused') AS licenses_unused,
        (SELECT COUNT(*) FROM registered_devices WHERE status = 'active') AS terminals_active,
        (SELECT COUNT(*) FROM branches WHERE archived_at IS NULL) AS branches,
        (SELECT COALESCE(SUM(p.price), 0) FROM subscriptions s JOIN subscription_plans p ON p.id = s.plan_id WHERE s.status = 'active' AND p.billing_period = 'monthly') AS monthly_recurring_revenue,
        (SELECT COUNT(*) FROM integration_webhooks WHERE status IN ('failed','dead_letter')) AS failed_webhooks,
        (SELECT COUNT(*) FROM integration_jobs WHERE status IN ('failed','dead_letter')) AS failed_integration_jobs,
        (SELECT COUNT(*) FROM sync_logs WHERE level = 'error' AND created_at > ?2) AS sync_errors_24h,
        (SELECT COUNT(*) FROM support_tickets WHERE status IN ('open','in_progress')) AS open_tickets,
        (SELECT COUNT(*) FROM subscriptions WHERE status = 'trial' AND current_period_end >= ?1) AS trials_active,
        (SELECT COUNT(DISTINCT s.tenant_id) FROM subscriptions s JOIN subscription_plans p ON p.id = s.plan_id WHERE s.status = 'active' AND p.code <> 'trial') AS paying_businesses,
        (SELECT COUNT(*) FROM businesses WHERE created_at > ?3) AS signups_7d,
        (SELECT COUNT(*) FROM businesses WHERE created_at > ?4) AS signups_30d`,
      nowIso(),
      new Date(Date.now() - 86_400_000).toISOString(),
      new Date(Date.now() - 7 * 86_400_000).toISOString(),
      new Date(Date.now() - 30 * 86_400_000).toISOString(),
    );
    // Trials that end in the next 7 days or ended in the last 7: the people to call this week.
    const trialsEnding = await all(
      ctx.db,
      `SELECT b.tenant_id, b.name, b.owner_name, b.email, b.contact_number, b.business_type, b.industry, b.industry_label, l.id AS license_id, l.expires_at
         FROM license_keys l JOIN subscription_plans p ON p.id = l.plan_id JOIN businesses b ON b.tenant_id = l.tenant_id
        WHERE p.code = 'trial' AND l.status IN ('active','expired') AND l.expires_at BETWEEN ?1 AND ?2
          AND NOT EXISTS (SELECT 1 FROM license_keys x JOIN subscription_plans xp ON xp.id = x.plan_id WHERE x.tenant_id = l.tenant_id AND xp.code <> 'trial' AND x.status = 'active')
        ORDER BY l.expires_at LIMIT 50`,
      new Date(Date.now() - 7 * 86_400_000).toISOString(),
      new Date(Date.now() + 7 * 86_400_000).toISOString(),
    );
    const recent = await all(ctx.db, "SELECT tenant_id, name, owner_name, business_type, industry, industry_label, website, created_at FROM businesses ORDER BY created_at DESC LIMIT 8");
    const byType = await all(ctx.db, "SELECT COALESCE(industry, business_type) AS business_type, MAX(industry_label) AS industry_label, COUNT(*) AS n FROM businesses GROUP BY COALESCE(industry, business_type) ORDER BY n DESC");
    const sec = await securityOverviewCounts(ctx);
    return json({ ...row, ...sec, trials_ending: trialsEnding, recent_signups: recent, by_type: byType });
  });

  r.get("/api/v1/provider/businesses", async (req, ctx) => {
    requireProvider(ctx, "provider.businesses.view");
    const q = new URL(req.url).searchParams.get("q");
    return json(
      await all(
        ctx.db,
        `SELECT t.id AS tenant_id, t.status, b.name, b.owner_name, b.email, b.contact_number, b.website, b.address, b.business_type, b.industry, b.industry_label, b.deployment_mode, b.created_at,
                (SELECT p.code FROM license_keys l JOIN subscription_plans p ON p.id = l.plan_id WHERE l.tenant_id = t.id ORDER BY (l.status = 'active') DESC, l.updated_at DESC LIMIT 1) AS plan_code,
                (SELECT l.expires_at FROM license_keys l WHERE l.tenant_id = t.id ORDER BY (l.status = 'active') DESC, l.updated_at DESC LIMIT 1) AS license_expires_at,
                (SELECT l.id FROM license_keys l WHERE l.tenant_id = t.id ORDER BY (l.status = 'active') DESC, l.updated_at DESC LIMIT 1) AS license_id,
                (SELECT COUNT(*) FROM branches WHERE tenant_id = t.id AND archived_at IS NULL) AS branches,
                (SELECT COUNT(*) FROM registered_devices WHERE tenant_id = t.id AND status = 'active') AS terminals,
                (SELECT status FROM license_keys WHERE tenant_id = t.id ORDER BY (status = 'active') DESC, updated_at DESC LIMIT 1) AS license_status
           FROM tenants t JOIN businesses b ON b.tenant_id = t.id
          WHERE (?1 IS NULL OR b.name LIKE '%' || ?1 || '%' OR b.email LIKE '%' || ?1 || '%')
          ORDER BY b.created_at DESC LIMIT 200`,
        q,
      ),
    );
  });

  r.post("/api/v1/provider/businesses/:tenantId/status", async (req, ctx, p) => {
    requireProvider(ctx, "provider.businesses.manage");
    const b = await readJson(req);
    const status = v.oneOf(b, "status", ["active", "suspended"] as const);
    const reason = v.str(b, "reason", { max: 500 });
    const res = await ctx.db.batch([
      stmt(ctx.db, "UPDATE tenants SET status = ? WHERE id = ?", status, p.tenantId),
      auditStmt(ctx, `provider.business_${status}`, { tenantId: p.tenantId, type: "tenant", id: p.tenantId, after: { reason } }),
    ]);
    if (!res[0].meta.changes) throw notFound("business");
    return json({ ok: true });
  });

  // Plans
  r.get("/api/v1/provider/plans", async (_req, ctx) => {
    requireProvider(ctx, "provider.plans.manage");
    const plans = await all<{ id: string }>(ctx.db, "SELECT * FROM subscription_plans ORDER BY price");
    const feats = await all<{ plan_id: string; feature: string }>(ctx.db, "SELECT plan_id, feature FROM subscription_features");
    return json(plans.map((pl) => ({ ...pl, features: feats.filter((f) => f.plan_id === pl.id).map((f) => f.feature) })));
  });

  r.post("/api/v1/provider/plans", async (req, ctx) => {
    requireProvider(ctx, "provider.plans.manage");
    const b = await readJson(req);
    const id = uuid();
    const features = (b.features ?? []) as string[];
    await ctx.db.batch([
      stmt(
        ctx.db,
        "INSERT INTO subscription_plans (id, code, name, billing_period, price, max_branches, max_terminals, max_users, trial_days, renewal_grace_days, offline_grace_days, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        id,
        v.str(b, "code", { max: 40 }),
        v.str(b, "name", { max: 80 }),
        v.oneOf(b, "billingPeriod", ["monthly", "yearly", "trial", "custom"] as const),
        v.int(b, "price", { min: 0 }),
        v.int(b, "maxBranches", { min: 1 }),
        v.int(b, "maxTerminals", { min: 1 }),
        v.int(b, "maxUsers", { min: 1 }),
        v.int(b, "trialDays", { optional: true, min: 0 }) ?? 0,
        v.int(b, "renewalGraceDays", { optional: true, min: 0 }) ?? 7,
        v.int(b, "offlineGraceDays", { optional: true, min: 1, max: 60 }) ?? 7,
        nowIso(),
      ),
      ...features.map((f) => stmt(ctx.db, "INSERT INTO subscription_features (plan_id, feature) VALUES (?,?)", id, f)),
      auditStmt(ctx, "provider.plan_created", { tenantId: null, type: "plan", id }),
    ]);
    return json({ id }, 201);
  });

  // Licenses
  r.post("/api/v1/provider/licenses", async (req, ctx) => {
    requireProvider(ctx, "provider.licenses.manage");
    const b = await readJson(req);
    const planId = v.str(b, "planId");
    const plan = await first<{ max_branches: number; max_terminals: number; max_users: number }>(ctx.db, "SELECT max_branches, max_terminals, max_users FROM subscription_plans WHERE id = ?", planId);
    if (!plan) throw notFound("plan");
    const features = (await all<{ feature: string }>(ctx.db, "SELECT feature FROM subscription_features WHERE plan_id = ?", planId)).map((f) => f.feature);
    const count = v.int(b, "count", { optional: true, min: 1, max: 100 }) ?? 1;
    const expiresAt = v.str(b, "expiresAt", { optional: true });
    const now = nowIso();
    const created: { id: string; licenseKey: string }[] = [];
    const stmts = [];
    for (let i = 0; i < count; i++) {
      const id = uuid();
      const key = generateLicenseKey();
      created.push({ id, licenseKey: key });
      stmts.push(
        stmt(
          ctx.db,
          "INSERT INTO license_keys (id, license_key, plan_id, status, max_branches, max_terminals, max_users, features, expires_at, created_by, created_at, updated_at) VALUES (?,?,?, 'unused', ?,?,?,?,?,?,?,?)",
          id,
          key,
          planId,
          plan.max_branches,
          plan.max_terminals,
          plan.max_users,
          JSON.stringify(features),
          expiresAt,
          ctx.auth!.userId,
          now,
          now,
        ),
      );
    }
    stmts.push(auditStmt(ctx, "provider.licenses_generated", { tenantId: null, type: "license", after: { planId, count } }));
    await ctx.db.batch(stmts);
    return json(created, 201);
  });

  r.get("/api/v1/provider/licenses", async (req, ctx) => {
    requireProvider(ctx, "provider.licenses.manage");
    const status = new URL(req.url).searchParams.get("status");
    return json(
      await all(
        ctx.db,
        `SELECT l.*, p.code AS plan_code, b.name AS business_name FROM license_keys l
           JOIN subscription_plans p ON p.id = l.plan_id LEFT JOIN businesses b ON b.tenant_id = l.tenant_id
          WHERE (?1 IS NULL OR l.status = ?1) ORDER BY l.created_at DESC LIMIT 500`,
        status,
      ),
    );
  });

  /**
   * One endpoint for every license control in PRD 7.3. Each action is audited.
   * Suspending a license never deletes data; devices drop to restricted mode
   * at their next heartbeat or when their offline grace runs out.
   */
  r.post("/api/v1/provider/licenses/:id/actions", async (req, ctx, p) => {
    requireProvider(ctx, "provider.licenses.manage");
    const b = await readJson(req);
    const action = v.oneOf(b, "action", ["suspend", "reactivate", "extend", "change_plan", "set_limits", "revoke"] as const);
    const lic = await first<{ id: string; tenant_id: string | null; status: string; expires_at: string | null }>(ctx.db, "SELECT id, tenant_id, status, expires_at FROM license_keys WHERE id = ?", p.id);
    if (!lic) throw notFound("license");
    const now = nowIso();
    let sql: string;
    let params: unknown[];
    switch (action) {
      case "suspend":
        sql = "UPDATE license_keys SET status = 'suspended', updated_at = ? WHERE id = ?";
        params = [now, p.id];
        break;
      case "reactivate":
        if (!lic.tenant_id) throw badRequest("an unused license is activated by registering a business with it");
        sql = "UPDATE license_keys SET status = 'active', updated_at = ? WHERE id = ?";
        params = [now, p.id];
        break;
      case "extend": {
        const days = v.int(b, "days", { min: 1, max: 3660 });
        const base = Math.max(Date.now(), lic.expires_at ? Date.parse(lic.expires_at) : Date.now());
        sql = "UPDATE license_keys SET expires_at = ?, status = CASE WHEN status = 'expired' THEN 'active' ELSE status END, updated_at = ? WHERE id = ?";
        params = [new Date(base + days * 86_400_000).toISOString(), now, p.id];
        break;
      }
      case "change_plan": {
        const planId = v.str(b, "planId");
        const plan = await first<{ max_branches: number; max_terminals: number; max_users: number }>(ctx.db, "SELECT max_branches, max_terminals, max_users FROM subscription_plans WHERE id = ?", planId);
        if (!plan) throw notFound("plan");
        const feats = (await all<{ feature: string }>(ctx.db, "SELECT feature FROM subscription_features WHERE plan_id = ?", planId)).map((f) => f.feature);
        sql = "UPDATE license_keys SET plan_id = ?, max_branches = ?, max_terminals = ?, max_users = ?, features = ?, updated_at = ? WHERE id = ?";
        params = [planId, plan.max_branches, plan.max_terminals, plan.max_users, JSON.stringify(feats), now, p.id];
        break;
      }
      case "set_limits":
        sql = "UPDATE license_keys SET max_branches = COALESCE(?, max_branches), max_terminals = COALESCE(?, max_terminals), max_users = COALESCE(?, max_users), updated_at = ? WHERE id = ?";
        params = [v.int(b, "maxBranches", { optional: true, min: 1 }), v.int(b, "maxTerminals", { optional: true, min: 1 }), v.int(b, "maxUsers", { optional: true, min: 1 }), now, p.id];
        break;
      case "revoke":
        sql = "UPDATE license_keys SET status = 'cancelled', updated_at = ? WHERE id = ?";
        params = [now, p.id];
        break;
    }
    await ctx.db.batch([
      stmt(ctx.db, sql, ...params),
      auditStmt(ctx, `provider.license_${action}`, { tenantId: lic.tenant_id, type: "license", id: p.id, before: lic, after: b }),
    ]);
    return json(await first(ctx.db, "SELECT * FROM license_keys WHERE id = ?", p.id));
  });

  // Devices across all tenants
  r.get("/api/v1/provider/devices", async (_req, ctx) => {
    requireProvider(ctx, "provider.devices.manage");
    return json(
      await all(
        ctx.db,
        "SELECT d.id, d.tenant_id, b.name AS business_name, d.terminal_code, d.name, d.platform, d.app_version, d.status, d.last_seen_at FROM registered_devices d JOIN businesses b ON b.tenant_id = d.tenant_id ORDER BY d.last_seen_at DESC LIMIT 500",
      ),
    );
  });

  r.post("/api/v1/provider/devices/:id/status", async (req, ctx, p) => {
    requireProvider(ctx, "provider.devices.manage");
    const status = v.oneOf(await readJson(req), "status", ["active", "revoked"] as const);
    const dev = await first<{ tenant_id: string }>(ctx.db, "SELECT tenant_id FROM registered_devices WHERE id = ?", p.id);
    if (!dev) throw notFound("device");
    const stmts = [stmt(ctx.db, "UPDATE registered_devices SET status = ? WHERE id = ?", status, p.id), auditStmt(ctx, `provider.device_${status}`, { tenantId: dev.tenant_id, type: "device", id: p.id })];
    if (status === "revoked") stmts.push(stmt(ctx.db, "UPDATE sessions SET revoked_at = ? WHERE device_id = ? AND revoked_at IS NULL", nowIso(), p.id));
    await ctx.db.batch(stmts);
    return json({ ok: true });
  });

  // Integration and sync health
  r.get("/api/v1/provider/monitoring/integrations", async (_req, ctx) => {
    requireProvider(ctx, "provider.monitoring.view");
    return json({
      connectors: await all(ctx.db, "SELECT i.tenant_id, b.name AS business_name, i.platform, i.environment, i.status, i.last_error, i.updated_at FROM integrations i JOIN businesses b ON b.tenant_id = i.tenant_id ORDER BY i.updated_at DESC"),
      failedWebhooks: await all(ctx.db, "SELECT id, platform, environment, event_id, tenant_id, status, attempts, last_error, received_at FROM integration_webhooks WHERE status IN ('failed','dead_letter','rejected') ORDER BY received_at DESC LIMIT 100"),
      failedJobs: await all(ctx.db, "SELECT id, tenant_id, kind, status, attempts, last_error, updated_at FROM integration_jobs WHERE status IN ('failed','dead_letter') ORDER BY updated_at DESC LIMIT 100"),
    });
  });

  r.get("/api/v1/provider/monitoring/sync", async (_req, ctx) => {
    requireProvider(ctx, "provider.monitoring.view");
    return json(await all(ctx.db, "SELECT tenant_id, device_id, level, entity, message, created_at FROM sync_logs WHERE level IN ('error','warn') ORDER BY created_at DESC LIMIT 200"));
  });

  r.get("/api/v1/provider/audit", async (_req, ctx) => {
    requireProvider(ctx, "provider.audit.view");
    return json(await all(ctx.db, "SELECT id, tenant_id, actor_user_id, action, entity_type, entity_id, created_at FROM audit_logs WHERE actor_type = 'provider' ORDER BY created_at DESC LIMIT 500"));
  });

  // Provider staff
  r.post("/api/v1/provider/staff", async (req, ctx) => {
    requireProvider(ctx, "provider.staff.manage");
    const b = await readJson(req);
    const perms = (b.permissions ?? []) as string[];
    for (const x of perms) if (!(PROVIDER_PERMISSIONS as readonly string[]).includes(x)) throw badRequest(`unknown provider permission ${x}`);
    const now = nowIso();
    const userId = uuid();
    const roleId = uuid();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO users (id, tenant_id, email, full_name, password_hash, created_at, updated_at) VALUES (?,NULL,?,?,?,?,?)", userId, v.email(b, "email"), v.str(b, "fullName"), await hashPassword(v.str(b, "password", { min: 12 })), now, now),
      stmt(ctx.db, "INSERT INTO roles (id, tenant_id, name, system_role, created_at) VALUES (?,NULL,?,'provider_support',?)", roleId, `staff:${userId}`, now),
      ...perms.map((x) => stmt(ctx.db, "INSERT INTO role_permissions (role_id, permission_code) VALUES (?,?)", roleId, x)),
      stmt(ctx.db, "INSERT INTO user_roles (user_id, role_id) VALUES (?,?)", userId, roleId),
      auditStmt(ctx, "provider.staff_created", { tenantId: null, type: "user", id: userId, after: { perms } }),
    ]);
    return json({ id: userId }, 201);
  });

  // Application versions for the download center and update checks
  r.post("/api/v1/provider/versions", async (req, ctx) => {
    requireProvider(ctx, "provider.versions.manage");
    const b = await readJson(req);
    const id = uuid();
    await ctx.db.batch([
      stmt(
        ctx.db,
        "INSERT INTO application_versions (id, platform, version, min_supported, download_url, release_notes, released_at) VALUES (?,?,?,?,?,?,?)",
        id,
        v.oneOf(b, "platform", ["android", "ios", "windows", "macos", "linux"] as const),
        v.str(b, "version", { max: 30 }),
        v.str(b, "minSupported", { max: 30 }),
        v.str(b, "downloadUrl", { optional: true, max: 500 }),
        v.str(b, "releaseNotes", { max: 5000 }),
        nowIso(),
      ),
      auditStmt(ctx, "provider.version_published", { tenantId: null, type: "app_version", id }),
    ]);
    return json({ id }, 201);
  });
}
