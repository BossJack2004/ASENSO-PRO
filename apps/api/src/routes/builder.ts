/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { MODULE_BY_ID, TAB_LABELS, resolveTabs, validBrand } from "@precodes/core";
import { all, first, nowIso, stmt, uuid, isUniqueViolation } from "../db.js";
import { badRequest, conflict, json, notFound, readJson, type Router } from "../http.js";
import { auditStmt, changeFeedStmt, requireProvider, type Ctx } from "../context.js";
import { clearModuleCache } from "../modules-gate.js";

/**
 * Business Builder. Precodes picks a business's modules, arranges its tablet
 * tabs, sets its white-label name, colors and logo, and saves setups as
 * templates to reuse on other businesses.
 */

function cleanModules(v: unknown): string[] {
  if (!Array.isArray(v)) throw badRequest("modules must be a list");
  const out = [...new Set(v.map(String))];
  const bad = out.filter((m) => !MODULE_BY_ID[m]);
  if (bad.length) throw badRequest(`unknown module: ${bad.join(", ")}`);
  return out;
}

function cleanLayout(v: unknown): string[] | null {
  if (v === null || v === undefined) return null;
  if (!Array.isArray(v)) throw badRequest("tabletLayout must be a list");
  const out = [...new Set(v.map(String))];
  const bad = out.filter((t) => !(t in TAB_LABELS));
  if (bad.length) throw badRequest(`unknown tab: ${bad.join(", ")}`);
  return out;
}

async function configOf(ctx: Ctx, tenantId: string) {
  const b = await first<{ name: string; business_type: string; industry: string | null; industry_label: string | null; enabled_modules: string | null; tablet_layout: string | null; brand: string | null; brand_locked: number; slug: string | null }>(
    ctx.db,
    "SELECT name, business_type, industry, industry_label, enabled_modules, tablet_layout, brand, brand_locked, slug FROM businesses WHERE tenant_id = ?",
    tenantId,
  );
  if (!b) throw notFound("business");
  const modules = JSON.parse(b.enabled_modules || "[]") as string[];
  const layout = b.tablet_layout ? (JSON.parse(b.tablet_layout) as string[]) : null;
  return {
    business: { name: b.name, businessType: b.business_type, industry: b.industry, industryLabel: b.industry_label },
    modules,
    tabletLayout: layout,
    tabs: resolveTabs(modules, layout),
    brand: b.brand ? JSON.parse(b.brand) : {},
    brandLocked: !!b.brand_locked,
    slug: b.slug,
  };
}

export function registerBuilderRoutes(r: Router<Ctx>) {
  r.get("/api/v1/provider/businesses/:tenantId/config", async (_req, ctx, p) => {
    requireProvider(ctx, "provider.builder.manage");
    return json(await configOf(ctx, p.tenantId));
  });

  r.put("/api/v1/provider/businesses/:tenantId/config", async (req, ctx, p) => {
    requireProvider(ctx, "provider.builder.manage");
    const b = await readJson(req);
    const before = await configOf(ctx, p.tenantId);
    const sets: string[] = [];
    const vals: unknown[] = [];
    if ("modules" in b) {
      sets.push("enabled_modules = ?");
      vals.push(JSON.stringify(cleanModules(b.modules)));
    }
    if ("tabletLayout" in b) {
      const l = cleanLayout(b.tabletLayout);
      sets.push("tablet_layout = ?");
      vals.push(l ? JSON.stringify(l) : null);
    }
    if ("brand" in b) {
      const br = validBrand(b.brand);
      if (b.brand && typeof b.brand === "object" && typeof (b.brand as { logo?: unknown }).logo === "string" && (b.brand as { logo: string }).logo && !br.logo) throw badRequest("logo must be a PNG, JPEG or WebP image under 200 KB");
      sets.push("brand = ?");
      vals.push(Object.keys(br).length ? JSON.stringify(br) : null);
    }
    if ("brandLocked" in b) {
      sets.push("brand_locked = ?");
      vals.push(b.brandLocked ? 1 : 0);
    }
    if (!sets.length) throw badRequest("nothing to change");
    const res = await ctx.db.batch([
      stmt(ctx.db, `UPDATE businesses SET ${sets.join(", ")}, updated_at = ? WHERE tenant_id = ?`, ...vals, nowIso(), p.tenantId),
      // The change feed tells the business's tablets to pull the new setup.
      changeFeedStmt(ctx, p.tenantId, "business", p.tenantId),
      auditStmt(ctx, "provider.business_configured", { tenantId: p.tenantId, type: "business", id: p.tenantId, before: { modules: before.modules, tabletLayout: before.tabletLayout }, after: { modules: b.modules, tabletLayout: b.tabletLayout, brandChanged: "brand" in b } }),
    ]);
    if (!res[0].meta.changes) throw notFound("business");
    clearModuleCache(p.tenantId);
    return json(await configOf(ctx, p.tenantId));
  });

  r.get("/api/v1/provider/templates", async (_req, ctx) => {
    requireProvider(ctx, "provider.builder.manage");
    const rows = await all<{ modules: string; tablet_layout: string | null }>(ctx.db, "SELECT * FROM pos_templates ORDER BY name");
    return json(rows.map((t) => ({ ...t, modules: JSON.parse(t.modules), tablet_layout: t.tablet_layout ? JSON.parse(t.tablet_layout) : null })));
  });

  r.post("/api/v1/provider/templates", async (req, ctx) => {
    const a = requireProvider(ctx, "provider.builder.manage");
    const b = await readJson(req);
    const name = String(b.name ?? "").trim();
    if (name.length < 2 || name.length > 60) throw badRequest("name must be 2 to 60 characters");
    const id = uuid();
    const now = nowIso();
    try {
      await stmt(ctx.db, "INSERT INTO pos_templates (id, name, description, industry, modules, tablet_layout, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)", id, name, typeof b.description === "string" ? b.description.slice(0, 200) : null, typeof b.industry === "string" ? b.industry : null, JSON.stringify(cleanModules(b.modules)), JSON.stringify(cleanLayout(b.tabletLayout)), a.userId, now, now).run();
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("a template with this name already exists");
      throw e;
    }
    return json({ id }, 201);
  });

  r.delete("/api/v1/provider/templates/:id", async (_req, ctx, p) => {
    requireProvider(ctx, "provider.builder.manage");
    const res = await stmt(ctx.db, "DELETE FROM pos_templates WHERE id = ?", p.id).run();
    if (!res.meta.changes) throw notFound("template");
    return json({ ok: true });
  });
}
