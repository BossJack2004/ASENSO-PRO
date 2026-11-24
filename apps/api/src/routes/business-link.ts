/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Each business's own staff login link and look.
 *
 * asensopro.online/<slug>/login shows the business's name, logo and colors
 * with a small "Powered by AsensoPro". Staff sign in only there. The owner may
 * use the main login too, and Precodes staff use only the main login. The
 * check runs on the server, so it holds for every client.
 */
import { contrastOnWhiteText, slugify, slugProblem, validBrand } from "@precodes/core";
import { first, stmt, nowIso } from "../db.js";
import { badRequest, conflict, forbidden, HttpError, json, notFound, readJson, unauthorized, v, type Router } from "../http.js";
import { auditStmt, changeFeedStmt, requireTenant, type Ctx } from "../context.js";
import { setting } from "../settings.js";

export async function webUrl(ctx: Ctx): Promise<string> {
  return (await setting(ctx, "app.web_url")) ?? "https://asensopro.online";
}

/** Full staff login link of a business, for emails and the Settings page. */
export async function businessLoginUrl(ctx: Ctx, tenantId: string): Promise<string> {
  const b = await first<{ slug: string | null }>(ctx.db, "SELECT slug FROM businesses WHERE tenant_id = ?", tenantId);
  return `${await webUrl(ctx)}/${b?.slug ?? ""}/login`.replace(/\/\/login$/, "/login");
}

/** The first free link name based on the business name: lugawan, lugawan-2, lugawan-3 ... */
export async function uniqueSlug(ctx: Ctx, name: string): Promise<string> {
  const base = slugify(name);
  for (let i = 1; i < 200; i++) {
    const s = i === 1 ? base : `${base.slice(0, 36)}-${i}`;
    if (!(await slugTaken(ctx, s))) return s;
  }
  return `${base.slice(0, 30)}-${Date.now().toString(36)}`;
}

/** The owner's pick from the sign-up form when it is valid and free, otherwise one made from the name. */
export async function slugIfFree(ctx: Ctx, wanted: string | undefined, name: string): Promise<string> {
  const w = wanted?.trim().toLowerCase();
  if (w && !slugProblem(w) && !(await slugTaken(ctx, w))) return w;
  return uniqueSlug(ctx, name);
}

async function slugTaken(ctx: Ctx, s: string, exceptTenant?: string): Promise<boolean> {
  const row = await first<{ tenant_id: string }>(ctx.db, "SELECT tenant_id FROM businesses WHERE slug = ? UNION ALL SELECT tenant_id FROM business_slug_history WHERE slug = ? LIMIT 1", s, s);
  return !!row && row.tenant_id !== exceptTenant;
}

/** Current or old link name to the business. */
async function resolveSlug(ctx: Ctx, s: string): Promise<{ tenantId: string; slug: string; moved: boolean } | null> {
  const cur = await first<{ tenant_id: string; slug: string }>(ctx.db, "SELECT tenant_id, slug FROM businesses WHERE slug = ?", s);
  if (cur) return { tenantId: cur.tenant_id, slug: cur.slug, moved: false };
  const old = await first<{ tenant_id: string; slug: string }>(ctx.db, "SELECT h.tenant_id, b.slug FROM business_slug_history h JOIN businesses b ON b.tenant_id = h.tenant_id WHERE h.slug = ?", s);
  return old ? { tenantId: old.tenant_id, slug: old.slug, moved: true } : null;
}

/**
 * Where this person may sign in. Called after the password (or Google) is
 * checked, so a wrong business link never tells anyone which emails exist.
 */
export async function checkLoginPlace(ctx: Ctx, user: { id: string; tenant_id: string | null }, slug: string | null | undefined): Promise<void> {
  if (!user.tenant_id) {
    if (slug) throw unauthorized("email or password is incorrect");
    return;
  }
  if (slug) {
    const r = await resolveSlug(ctx, slug);
    if (!r || r.tenantId !== user.tenant_id) throw unauthorized("email or password is incorrect");
    return;
  }
  const owner = await first(ctx.db, "SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ? AND r.system_role = 'owner'", user.id);
  if (owner) return;
  const url = await businessLoginUrl(ctx, user.tenant_id);
  throw new HttpError(403, "use_business_link", `staff sign in at ${url.replace(/^https?:\/\//, "")}`, { loginUrl: url, loginPath: new URL(url).pathname });
}

export function registerBusinessLinkRoutes(r: Router<Ctx>): void {
  /** What the branded login page shows. No sign-in needed. */
  r.get("/api/v1/public/business/:slug", async (_req, ctx, p) => {
    const found = await resolveSlug(ctx, p.slug.toLowerCase());
    if (!found) throw notFound("business");
    const b = await first<{ name: string; brand: string | null; status: string }>(ctx.db, "SELECT b.name, b.brand, t.status FROM businesses b JOIN tenants t ON t.id = b.tenant_id WHERE b.tenant_id = ?", found.tenantId);
    if (!b || b.status !== "active") throw notFound("business");
    const brand = validBrand(b.brand ? JSON.parse(b.brand) : {});
    return json({ slug: found.slug, moved: found.moved, name: brand.displayName ?? b.name, brand });
  });

  /** The business's logo as an image file, for emails and other places that cannot show data: URLs. */
  r.get("/api/v1/public/business/:slug/logo", async (_req, ctx, p) => {
    const found = await resolveSlug(ctx, p.slug.toLowerCase());
    if (!found) throw notFound("logo");
    const b = await first<{ brand: string | null }>(ctx.db, "SELECT brand FROM businesses WHERE tenant_id = ?", found.tenantId);
    const logo = validBrand(b?.brand ? JSON.parse(b.brand) : {}).logo;
    const m = logo ? /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(logo) : null;
    if (!m) throw notFound("logo");
    const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    return new Response(bytes, { headers: { "content-type": m[1], "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" } });
  });

  r.get("/api/v1/business/link", async (_req, ctx) => {
    const a = requireTenant(ctx);
    const b = await first<{ slug: string; brand: string | null; brand_locked: number; name: string }>(ctx.db, "SELECT slug, brand, brand_locked, name FROM businesses WHERE tenant_id = ?", a.tenantId);
    if (!b) throw notFound("business");
    return json({ slug: b.slug, loginUrl: await businessLoginUrl(ctx, a.tenantId), name: b.name, brand: b.brand ? JSON.parse(b.brand) : {}, brandLocked: !!b.brand_locked });
  });

  r.put("/api/v1/business/link", async (req, ctx) => {
    const a = requireTenant(ctx, "settings.manage");
    if (!a.isOwner) throw forbidden("only the owner changes the login link");
    const slug = v.str(await readJson(req), "slug", { max: 40 }).trim().toLowerCase();
    const problem = slugProblem(slug);
    if (problem) throw badRequest(problem);
    const cur = await first<{ slug: string }>(ctx.db, "SELECT slug FROM businesses WHERE tenant_id = ?", a.tenantId);
    if (cur?.slug === slug) return json({ slug, loginUrl: await businessLoginUrl(ctx, a.tenantId) });
    if (await slugTaken(ctx, slug, a.tenantId)) throw conflict("another business already uses that name");
    const now = nowIso();
    await ctx.db.batch([
      // Taking back one of your own old names removes it from the history.
      stmt(ctx.db, "DELETE FROM business_slug_history WHERE slug = ? AND tenant_id = ?", slug, a.tenantId),
      ...(cur?.slug ? [stmt(ctx.db, "INSERT OR REPLACE INTO business_slug_history (slug, tenant_id, replaced_at) VALUES (?,?,?)", cur.slug, a.tenantId, now)] : []),
      stmt(ctx.db, "UPDATE businesses SET slug = ?, updated_at = ? WHERE tenant_id = ?", slug, now, a.tenantId),
      auditStmt(ctx, "business.link_changed", { type: "business", id: a.tenantId, before: { slug: cur?.slug }, after: { slug } }),
    ]);
    return json({ slug, loginUrl: await businessLoginUrl(ctx, a.tenantId) });
  });

  /** The owner's own logo, name and colors, unless Precodes locked them. */
  r.put("/api/v1/business/brand", async (req, ctx) => {
    const a = requireTenant(ctx, "settings.manage");
    if (!a.isOwner) throw forbidden("only the owner changes the logo and colors");
    const b = await first<{ brand_locked: number }>(ctx.db, "SELECT brand_locked FROM businesses WHERE tenant_id = ?", a.tenantId);
    if (b?.brand_locked) throw forbidden("your logo and colors are managed by Precodes; contact support to change them");
    const body = await readJson(req);
    const raw = (body.brand ?? {}) as Record<string, unknown>;
    const brand = validBrand(raw);
    if (typeof raw.logo === "string" && raw.logo && !brand.logo) throw badRequest("logo must be a PNG, JPEG or WebP image under 200 KB");
    if (brand.primary && contrastOnWhiteText(brand.primary) < 3) throw badRequest("that main color is too light for white text; pick a darker one");
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE businesses SET brand = ?, updated_at = ? WHERE tenant_id = ?", JSON.stringify(brand), nowIso(), a.tenantId),
      // Tablets pull the new look on their next sync.
      changeFeedStmt(ctx, a.tenantId, "business", a.tenantId),
      auditStmt(ctx, "business.brand_changed", { type: "business", id: a.tenantId, after: { ...brand, logo: brand.logo ? "set" : undefined } }),
    ]);
    return json({ brand });
  });
}
