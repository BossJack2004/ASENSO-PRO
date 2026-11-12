/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Plans the owner can switch to at any time, with add-ons for more users,
 * devices, branches or payroll, and the owner's own feature switches.
 *
 * - Upgrades start now. When the business already has a paid period, it pays
 *   only for the days left; otherwise it pays a full month or year.
 * - Moving to a cheaper plan starts when the current paid period ends, so
 *   nothing already paid for is lost.
 * - Libre starts right away and needs no payment.
 */
import { ADDONS, MODULES, PLANS, PLAN_BY_CODE, TOOL_MODULES, TOOL_IDS, cheapestFit, firstPlanWith, generateLicenseKey, limitsFor, prorate, quote, type Addons, type Period, type PlanCode, type Quote } from "@precodes/core";
import { all, first, stmt, uuid, nowIso } from "../db.js";
import { HttpError, badRequest, forbidden, json, readJson, v, type Router } from "../http.js";
import { auditStmt, changeFeedStmt, requireTenant, type Ctx } from "../context.js";
import { clearPlanCache, planAccess } from "../plan-gate.js";
import { clearModuleCache } from "../modules-gate.js";
import { activateLicense } from "./licensing.js";
import { hitpayBase, hitpayConfigured } from "./billing.js";
import { outbound, setting } from "../settings.js";

type Sellable = Exclude<PlanCode, "custom">;
const SELLABLE = ["libre", "tindahan", "negosyo", "asenso", "pro"] as const;

export async function usageOf(ctx: Ctx, tenantId: string) {
  const r = await first<{ users: number; devices: number; branches: number }>(
    ctx.db,
    "SELECT (SELECT COUNT(*) FROM users WHERE tenant_id = ?1 AND status = 'active') AS users, (SELECT COUNT(*) FROM registered_devices WHERE tenant_id = ?1 AND status = 'active') AS devices, (SELECT COUNT(*) FROM branches WHERE tenant_id = ?1 AND archived_at IS NULL) AS branches",
    tenantId,
  );
  return { users: r?.users ?? 0, devices: r?.devices ?? 0, branches: r?.branches ?? 0 };
}

async function current(ctx: Ctx, tenantId: string) {
  const l = await first<{ id: string; code: string; period: string; price: number; status: string; expires_at: string; addons: string | null; max_users: number; max_terminals: number; max_branches: number }>(
    ctx.db,
    "SELECT l.id, p.code, p.billing_period AS period, p.price, l.status, l.expires_at, l.addons, l.max_users, l.max_terminals, l.max_branches FROM license_keys l JOIN subscription_plans p ON p.id = l.plan_id WHERE l.tenant_id = ? ORDER BY (l.status = 'active') DESC, l.updated_at DESC LIMIT 1",
    tenantId,
  );
  if (!l) return null;
  const base = l.code.replace(/_yearly$/, "");
  const isNew = (SELLABLE as readonly string[]).includes(base);
  const addons = (l.addons ? JSON.parse(l.addons) : {}) as Addons;
  // What the business pays per period now, for comparing with a new choice.
  let paying = 0;
  if (isNew && base !== "libre") paying = quote(base as Sellable, l.period === "yearly" ? "yearly" : "monthly", addons).total;
  return { ...l, plan: base, isNew, addons, paying, paidActive: isNew && base !== "libre" && l.status === "active" && Date.parse(l.expires_at) > Date.now() };
}

/** Explains a limit and how to lift it, for the error the app shows. */
export async function planLimit(ctx: Ctx, tenantId: string, kind: "users" | "devices" | "branches", limit: number): Promise<never> {
  const cur = await current(ctx, tenantId);
  const addon = kind === "users" ? "users5" : kind === "devices" ? "device" : "branch";
  const def = ADDONS.find((a) => a.code === addon)!;
  const can = !!cur?.isNew && def.plans.includes(cur.plan as PlanCode);
  const what = kind === "users" ? `${limit} users` : kind === "devices" ? `${limit} device(s)` : `${limit} branch(es)`;
  throw new HttpError(403, "plan_limit", `Your plan allows ${what}. ${can ? `Add ${def.label.toLowerCase()} for ₱${def.monthly / 100} a month` : "Upgrade your plan"} in Subscription.`, { kind, limit, addon: can ? addon : null, monthly: can ? def.monthly : null });
}

async function writeLicense(ctx: Ctx, tenantId: string, q: Quote, opts: { until?: string; audit: string }) {
  const planId = `plan_${q.plan}${q.period === "yearly" && q.plan !== "libre" ? "_yearly" : ""}`;
  const l = q.limits;
  const id = uuid();
  const now = nowIso();
  await stmt(ctx.db, "INSERT INTO license_keys (id, license_key, plan_id, status, max_branches, max_terminals, max_users, features, addons, created_at, updated_at) VALUES (?,?,?, 'unused', ?,?,?,?,?,?,?)", id, generateLicenseKey(), planId, l.branches, l.devices, l.users ?? 100000, JSON.stringify(l.modules), JSON.stringify(q.addons), now, now).run();
  const lic = await activateLicense(ctx, tenantId, id, opts.audit);
  const until = q.plan === "libre" ? new Date(Date.now() + 100 * 365 * 86_400_000).toISOString() : opts.until;
  if (until) await stmt(ctx.db, "UPDATE license_keys SET expires_at = ? WHERE id = ?", until, id).run();
  await stmt(ctx.db, "UPDATE businesses SET pending_plan = NULL WHERE tenant_id = ?", tenantId).run();
  clearPlanCache(tenantId);
  clearModuleCache(tenantId);
  return lic;
}

/** Called by the HitPay webhook when a plan change is paid. */
export async function applyPaidChange(ctx: Ctx, tenantId: string, details: { plan: Sellable; period: Period; addons: Addons; until?: string }) {
  return writeLicense(ctx, tenantId, quote(details.plan, details.period, details.addons), { until: details.until, audit: "billing.plan_changed" });
}

function readChoice(b: Record<string, unknown>) {
  const plan = v.oneOf(b, "plan", SELLABLE);
  const period = v.oneOf(b, "period", ["monthly", "yearly"] as const, { optional: true }) ?? "monthly";
  const addons: Addons = {};
  for (const a of ADDONS) {
    const n = Number((b.addons as Record<string, unknown> | undefined)?.[a.code] ?? 0);
    if (!Number.isInteger(n) || n < 0 || n > 200) throw badRequest(`${a.code} must be a whole number from 0 to 200`);
    if (n) addons[a.code] = n;
  }
  try {
    return quote(plan, period, addons);
  } catch (e) {
    throw badRequest((e as Error).message);
  }
}

async function priceNow(ctx: Ctx, tenantId: string, q: Quote) {
  const cur = await current(ctx, tenantId);
  const use = await usageOf(ctx, tenantId);
  const short: string[] = [];
  if (q.limits.users !== null && use.users > q.limits.users) short.push(`${use.users} active users, the choice allows ${q.limits.users}`);
  if (use.devices > q.limits.devices) short.push(`${use.devices} devices, the choice allows ${q.limits.devices}`);
  if (use.branches > q.limits.branches) short.push(`${use.branches} branches, the choice allows ${q.limits.branches}`);
  let due = q.total;
  let starts: "now" | "renewal" = "now";
  let until: string | undefined;
  if (q.plan === "libre") due = 0;
  else if (cur?.paidActive && cur.period === q.period) {
    if (q.total <= cur.paying) {
      due = 0;
      starts = "renewal";
    } else {
      // Pay only the difference for the days left; the period end stays the same.
      due = prorate(q.total - cur.paying, new Date(), new Date(cur.expires_at), q.period === "yearly" ? 365 : 30);
      until = cur.expires_at;
    }
  }
  const best = cheapestFit({ users: use.users, devices: use.devices, branches: use.branches, modules: [] }, q.period);
  return { quote: q, dueNow: due, starts, until, short, usage: use, current: cur ? { plan: cur.plan, period: cur.period, paying: cur.paying, expires_at: cur.expires_at, status: cur.status } : null, cheaper: best && best.total < q.total && best.plan !== q.plan ? best : null };
}

export function registerPlanRoutes(r: Router<Ctx>): void {
  /** For the website, sign-up and the Subscription page. */
  r.get("/api/v1/public/plans", async () =>
    json({
      plans: PLANS.map((p) => ({ ...p, yearly: p.monthly * 10 })),
      addons: ADDONS,
      tools: TOOL_MODULES,
      modules: MODULES.map(({ id, label, description, group, tab }) => ({ id, label, description, group, tab, firstPlan: firstPlanWith(id)?.code ?? "pro" })),
      trialDays: 14,
    }),
  );

  r.get("/api/v1/billing/summary", async (_req, ctx) => {
    const a = requireTenant(ctx);
    const [cur, use, acc, biz] = await Promise.all([current(ctx, a.tenantId), usageOf(ctx, a.tenantId), planAccess(ctx, a.tenantId), first<{ pending_plan: string | null }>(ctx.db, "SELECT pending_plan FROM businesses WHERE tenant_id = ?", a.tenantId)]);
    const fit = cheapestFit({ ...use, modules: [] });
    return json({
      current: cur ? { plan: cur.plan, period: cur.period, status: cur.status, expiresAt: cur.expires_at, addons: cur.addons, paying: cur.paying, legacy: !cur.isNew && cur.plan !== "trial", limits: { users: cur.max_users >= 100000 ? null : cur.max_users, devices: cur.max_terminals, branches: cur.max_branches } } : null,
      trial: acc.trial,
      usage: use,
      allowed: [...acc.allowed],
      pending: biz?.pending_plan ? JSON.parse(biz.pending_plan) : null,
      suggested: fit,
      onlinePayment: await hitpayConfigured(ctx),
    });
  });

  r.post("/api/v1/billing/quote", async (req, ctx) => {
    const a = requireTenant(ctx);
    return json(await priceNow(ctx, a.tenantId, readChoice(await readJson(req))));
  });

  /** Change plan or add-ons. Works any time: during the trial, on a paid plan, or after it ended. */
  r.post("/api/v1/billing/change", async (req, ctx) => {
    const a = requireTenant(ctx, "subscriptions.manage");
    const q = readChoice(await readJson(req));
    const p = await priceNow(ctx, a.tenantId, q);
    if (p.short.length) throw new HttpError(409, "over_limit", `This choice is too small for what you use now: ${p.short.join("; ")}. Add more, or disable staff or devices first.`, { short: p.short });
    const choice = { plan: q.plan, period: q.period, addons: q.addons };
    if (p.dueNow === 0 && p.starts === "renewal") {
      await ctx.db.batch([
        stmt(ctx.db, "UPDATE businesses SET pending_plan = ? WHERE tenant_id = ?", JSON.stringify({ ...choice, startsAt: p.current!.expires_at }), a.tenantId),
        auditStmt(ctx, "billing.downgrade_scheduled", { type: "business", id: a.tenantId, after: choice }),
      ]);
      return json({ applied: false, scheduled: true, startsAt: p.current!.expires_at });
    }
    if (p.dueNow === 0) {
      await writeLicense(ctx, a.tenantId, q, { audit: "billing.plan_changed" });
      return json({ applied: true });
    }
    if (!(await hitpayConfigured(ctx))) throw badRequest("online payment is not set up yet; contact Precodes IT Solutions to change your plan");
    const b = await first<{ name: string; owner_name: string; email: string }>(ctx.db, "SELECT name, owner_name, email FROM businesses WHERE tenant_id = ?", a.tenantId);
    const id = uuid();
    const now = nowIso();
    const web = (await setting(ctx, "app.web_url")) ?? "https://app.asensopro.com";
    const planRow = `plan_${q.plan}${q.period === "yearly" ? "_yearly" : ""}`;
    const res = await outbound(ctx)(`${await hitpayBase(ctx)}/v1/payment-requests`, {
      method: "POST",
      headers: { "X-BUSINESS-API-KEY": (await setting(ctx, "hitpay.api_key"))!, "content-type": "application/x-www-form-urlencoded", "X-Requested-With": "XMLHttpRequest" },
      body: new URLSearchParams({ amount: (p.dueNow / 100).toFixed(2), currency: "PHP", email: b!.email, name: b!.owner_name, purpose: `AsensoPro ${PLAN_BY_CODE[q.plan as Sellable].name} for ${b!.name}`, reference_number: id, redirect_url: `${web}/subscription?payment=${id}` }).toString(),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; url?: string; message?: string };
    if (!res.ok || !data.id || !data.url) throw badRequest(`HitPay did not accept the payment request${data.message ? `: ${data.message}` : ""}`);
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO payments (id, tenant_id, plan_id, amount, currency, provider, provider_request_id, checkout_url, status, created_by, details, created_at, updated_at) VALUES (?,?,?,?, 'PHP', 'hitpay', ?,?, 'pending', ?,?,?,?)", id, a.tenantId, planRow, p.dueNow, data.id, data.url, a.userId, JSON.stringify({ ...choice, until: p.until }), now, now),
      auditStmt(ctx, "billing.checkout_started", { type: "payment", id, after: { ...choice, amount: p.dueNow } }),
    ]);
    return json({ paymentId: id, url: data.url, amount: p.dueNow }, 201);
  });

  // Owner's feature switches ----------------------------------------------------
  r.get("/api/v1/business/features", async (_req, ctx) => {
    const a = requireTenant(ctx);
    const [acc, b] = await Promise.all([planAccess(ctx, a.tenantId), first<{ enabled_modules: string | null }>(ctx.db, "SELECT enabled_modules FROM businesses WHERE tenant_id = ?", a.tenantId)]);
    const enabled = new Set<string>(JSON.parse(b?.enabled_modules || "[]"));
    const item = (id: string, label: string, description: string, group: string, isTool: boolean) => ({
      id, label, description, group,
      on: isTool ? !acc.hidden.has(id) && acc.allowed.has(id) : enabled.has(id) && acc.allowed.has(id),
      inPlan: acc.allowed.has(id),
      firstPlan: firstPlanWith(id)?.code ?? "pro",
    });
    return json({
      plan: acc.plan,
      trial: acc.trial,
      items: [...TOOL_MODULES.map((t) => item(t.id, t.label, t.description, "Business tools", true)), ...MODULES.map((m) => item(m.id, m.label, m.description, m.group, false))],
    });
  });

  r.put("/api/v1/business/features", async (req, ctx) => {
    const a = requireTenant(ctx, "settings.manage");
    if (!a.isOwner) throw forbidden("only the owner switches features");
    const want = (await readJson(req)).on;
    if (!Array.isArray(want) || want.some((x) => typeof x !== "string")) throw badRequest("on must be a list of feature IDs");
    const acc = await planAccess(ctx, a.tenantId);
    const on = new Set(want as string[]);
    const notInPlan = [...on].filter((m) => !acc.allowed.has(m));
    if (notInPlan.length) throw new HttpError(403, "plan_feature", `Not in your plan: ${notInPlan.join(", ")}. Upgrade in Subscription.`, { modules: notInPlan });
    const modules = MODULES.map((m) => m.id).filter((m) => on.has(m));
    const hidden = TOOL_IDS.filter((t) => !on.has(t));
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE businesses SET enabled_modules = ?, hidden_tools = ?, updated_at = ? WHERE tenant_id = ?", JSON.stringify(modules), JSON.stringify(hidden), nowIso(), a.tenantId),
      changeFeedStmt(ctx, a.tenantId, "business", a.tenantId),
      auditStmt(ctx, "business.features_changed", { type: "business", id: a.tenantId, after: { modules, hidden } }),
    ]);
    clearPlanCache(a.tenantId);
    clearModuleCache(a.tenantId);
    return json({ modules, hidden });
  });
}

export { limitsFor };
