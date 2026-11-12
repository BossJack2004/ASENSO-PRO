/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { MODULE_BY_ID } from "@precodes/core";
import { first } from "./db.js";
import { forbidden } from "./http.js";
import type { Ctx } from "./context.js";
import { planAccess } from "./plan-gate.js";

// Enabled modules change only from the Business Builder or Settings. Each
// Worker instance keeps them for 30 seconds to save a D1 read per request.
const cache = new Map<string, { at: number; mods: Set<string> }>();
const TTL = 30_000;

export function clearModuleCache(tenantId?: string) {
  if (tenantId) cache.delete(tenantId);
  else cache.clear();
}

export async function enabledModules(ctx: Ctx, tenantId: string): Promise<Set<string>> {
  const hit = cache.get(tenantId);
  if (hit && Date.now() - hit.at < TTL) return hit.mods;
  const row = await first<{ enabled_modules: string | null }>(ctx.db, "SELECT enabled_modules FROM businesses WHERE tenant_id = ?", tenantId);
  const mods = new Set<string>(JSON.parse(row?.enabled_modules || "[]") as string[]);
  cache.set(tenantId, { at: Date.now(), mods });
  return mods;
}

/** Refuses the request unless the business has at least one of these modules. */
export async function requireModule(ctx: Ctx, tenantId: string, ...anyOf: string[]): Promise<void> {
  const mods = await enabledModules(ctx, tenantId);
  const plan = await planAccess(ctx, tenantId);
  if (anyOf.some((m) => mods.has(m) && plan.allowed.has(m))) return;
  if (anyOf.some((m) => mods.has(m))) throw forbidden(`${MODULE_BY_ID[anyOf[0]]?.label ?? anyOf[0]} is not in your plan. Upgrade in Subscription.`);
  throw forbidden(`${MODULE_BY_ID[anyOf[0]]?.label ?? anyOf[0]} is not switched on for this business. Turn it on in Settings, Features.`);
}
