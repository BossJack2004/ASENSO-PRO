/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * What a business's plan lets it use. The free trial and older plans allow
 * everything; the new plans allow the modules stored on their license.
 */
import { MODULES, TOOL_IDS } from "@precodes/core";
import { first } from "./db.js";
import { HttpError } from "./http.js";
import type { Ctx } from "./context.js";

const NEW_PLANS = /^(libre|tindahan|negosyo|asenso|pro|custom)(_yearly)?$/;
const ALL = new Set([...MODULES.map((m) => m.id), ...TOOL_IDS]);
const cache = new Map<string, { at: number; allowed: Set<string>; hidden: Set<string>; plan: string; trial: boolean }>();

export function clearPlanCache(tenantId?: string) {
  if (tenantId) cache.delete(tenantId);
  else cache.clear();
}

export async function planAccess(ctx: Ctx, tenantId: string) {
  const hit = cache.get(tenantId);
  if (hit && Date.now() - hit.at < 30_000) return hit;
  const row = await first<{ code: string; features: string | null; hidden: string | null }>(
    ctx.db,
    `SELECT p.code, l.features, b.hidden_tools AS hidden FROM businesses b
       LEFT JOIN license_keys l ON l.id = (SELECT id FROM license_keys WHERE tenant_id = b.tenant_id ORDER BY (status = 'active') DESC, updated_at DESC LIMIT 1)
       LEFT JOIN subscription_plans p ON p.id = l.plan_id WHERE b.tenant_id = ?`,
    tenantId,
  );
  const code = row?.code ?? "trial";
  let allowed = ALL;
  if (NEW_PLANS.test(code)) {
    try {
      const f = JSON.parse(row?.features || "[]");
      allowed = new Set(Array.isArray(f) ? (f as string[]) : []);
    } catch {
      allowed = new Set();
    }
  }
  const v = { at: Date.now(), allowed, hidden: new Set<string>(JSON.parse(row?.hidden || "[]") as string[]), plan: code.replace(/_yearly$/, ""), trial: code === "trial" };
  cache.set(tenantId, v);
  return v;
}

/** Business tools by URL. Staff's own /me pages stay open on every plan. */
const TOOL_PATHS: [RegExp, string][] = [
  [/^\/api\/v1\/payroll\//, "payroll"],
  [/^\/api\/v1\/people(\/|$)/, "staff_hr"],
  [/^\/api\/v1\/tax\//, "taxes"],
  [/^\/api\/v1\/expenses(\/|$)/, "expenses"],
  [/^\/api\/v1\/insights$/, "reports_pro"],
];

export async function planGate(ctx: Ctx, path: string): Promise<void> {
  const tenantId = ctx.auth?.tenantId;
  if (!tenantId) return;
  const hit = TOOL_PATHS.find(([re]) => re.test(path));
  if (!hit) return;
  const acc = await planAccess(ctx, tenantId);
  if (!acc.allowed.has(hit[1])) throw new HttpError(403, "plan_feature", `${label(hit[1])} is not in your plan. Upgrade or add it in Subscription.`, { module: hit[1] });
  if (acc.hidden.has(hit[1])) throw new HttpError(403, "feature_off", `${label(hit[1])} is switched off. Turn it on in Settings, Features.`, { module: hit[1] });
}

const label = (id: string) => ({ payroll: "Payroll", staff_hr: "Staff schedules and attendance", taxes: "Taxes", expenses: "Expenses", reports_pro: "Owner dashboard" })[id] ?? id;
