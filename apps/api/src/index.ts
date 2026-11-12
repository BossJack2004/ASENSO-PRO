import { stmt, nowIso } from "./db.js";
import type { Env } from "./env.js";
import { HttpError, Router, json } from "./http.js";
import { loadAuth, type Ctx } from "./context.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerOrgRoutes } from "./routes/org.js";
import { registerLicensingRoutes } from "./routes/licensing.js";
import { registerProviderRoutes } from "./routes/provider.js";
import { registerCatalogRoutes } from "./routes/catalog.js";
import { registerInventoryRoutes } from "./routes/inventory.js";
import { registerSalesRoutes } from "./routes/sales.js";
import { registerReportRoutes } from "./routes/reports.js";
import { registerSyncRoutes } from "./routes/sync.js";
import { registerIntegrationRoutes } from "./routes/integrations.js";
import { registerSystemRoutes } from "./routes/system.js";
import { registerMediaRoutes } from "./routes/media.js";
import { registerIndustryRoutes } from "./routes/industry.js";
import { registerAccountRoutes } from "./routes/account.js";
import { registerBillingRoutes } from "./routes/billing.js";
import { registerPlatformRoutes, sendTrialReminders } from "./routes/platform.js";
import { registerBuilderRoutes } from "./routes/builder.js";
import { registerPeopleRoutes } from "./routes/people.js";
import { registerKioskRoutes } from "./routes/kiosk.js";
import { registerStaffPasswordRoutes } from "./routes/org.js";
import { registerBusinessLinkRoutes } from "./routes/business-link.js";
import { registerInsightRoutes } from "./routes/insights.js";
import { registerProviderTools } from "./routes/provider-tools.js";
import { planGate } from "./plan-gate.js";
import { registerPlanRoutes } from "./routes/plans.js";
import { registerBusinessExtras } from "./routes/business-extras.js";
import { registerCodesAndJobs } from "./routes/codes-jobs.js";
import { registerDepositsAndMembers } from "./routes/deposits-members.js";
import { registerQuotesAndBookings } from "./routes/quotes-bookings.js";
import { registerPacks } from "./routes/packs.js";
import { registerMenu } from "./routes/menu.js";
import { dailyAdminChecks, registerProviderSuite } from "./routes/provider-suite.js";
import { retryFailedWebhooks, runIntegrationJobs } from "./integrations/service.js";

const router = new Router<Ctx>();
registerAuthRoutes(router);
registerOrgRoutes(router);
registerLicensingRoutes(router);
registerProviderRoutes(router);
registerCatalogRoutes(router);
registerInventoryRoutes(router);
registerSalesRoutes(router);
registerReportRoutes(router);
registerIntegrationRoutes(router);
registerSystemRoutes(router);
registerMediaRoutes(router);
registerIndustryRoutes(router);
registerAccountRoutes(router);
registerBillingRoutes(router);
registerPlatformRoutes(router);
registerBuilderRoutes(router);
registerPeopleRoutes(router);
registerStaffPasswordRoutes(router);
registerBusinessLinkRoutes(router);
registerInsightRoutes(router);
registerProviderTools(router);
registerBusinessExtras(router);
registerCodesAndJobs(router);
registerDepositsAndMembers(router);
registerMenu(router);
registerQuotesAndBookings(router);
registerPacks(router);
registerPlanRoutes(router);
registerProviderSuite(router);
registerSyncRoutes(router, (req, ctx) => dispatch(req, ctx));
registerKioskRoutes(router, (req, ctx) => dispatch(req, ctx));

/** Per-IP limits for unauthenticated endpoints. Counts live in D1 (fixed one-minute windows). */
const LIMITS: [RegExp, number][] = [
  [/^\/api\/v1\/auth\/(login|register|refresh|provider-bootstrap|google)$/, 20],
  [/^\/api\/v1\/auth\/password\//, 5],
  [/^\/api\/v1\/public\/demo-requests\/?$/, 5],
  [/^\/api\/v1\/public\/menu\/[^/]+\/orders\/?$/, 15],
  [/^\/api\/v1\/public\//, 120],
  // PIN guesses on a shared tablet.
  [/^\/api\/v1\/kiosk\//, 30],
  [/^\/api\/v1\/billing\/webhooks\//, 120],
  [/^\/api\/v1\/webhooks\/viber/, 60],
  [/^\/api\/v1\/integrations\/webhooks\//, 600],
];

async function rateLimited(env: Env, ip: string, path: string): Promise<boolean> {
  const rule = LIMITS.find(([re]) => re.test(path));
  if (!rule) return false;
  const window = Math.floor(Date.now() / 60_000);
  const bucket = `${rule[0].source}|${ip}`;
  const row = await stmt(
    env.DB,
    `INSERT INTO rate_limits (bucket, count, window_start) VALUES (?, 1, ?)
     ON CONFLICT (bucket) DO UPDATE SET count = CASE WHEN window_start = excluded.window_start THEN count + 1 ELSE 1 END, window_start = excluded.window_start
     RETURNING count`,
    bucket,
    window,
  ).first<{ count: number }>();
  return (row?.count ?? 0) > rule[1];
}

function corsHeaders(env: Env, origin: string | null): Record<string, string> {
  const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-headers": "authorization, content-type, idempotency-key, x-sha256",
    "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "access-control-max-age": "600",
    vary: "origin",
  };
}

/** Runs one request through the router. Sync push calls this for each offline operation. */
async function dispatch(req: Request, ctx: Ctx): Promise<Response> {
  const url = new URL(req.url);
  try {
    const m = router.match(req.method, url.pathname);
    if (m === null) throw new HttpError(404, "not_found", "route not found");
    if (m === "method_not_allowed") throw new HttpError(405, "method_not_allowed", "method not allowed");
    await planGate(ctx, url.pathname);
    return await m.handler(req, ctx, m.params);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: { code: e.code, message: e.message, details: e.details } }, e.status);
    console.error("unhandled", url.pathname, e);
    return json({ error: { code: "internal", message: "something went wrong on the server" } }, 500);
  }
}

export default {
  async fetch(req: Request, env: Env, execCtx?: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    const url = new URL(req.url);
    const cors = corsHeaders(env, req.headers.get("origin"));
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const ip = req.headers.get("cf-connecting-ip") ?? "unknown";

    let res: Response;
    try {
      if (await rateLimited(env, ip, url.pathname)) {
        res = json({ error: { code: "rate_limited", message: "too many requests; wait a minute" } }, 429, { "retry-after": "60" });
      } else {
        const ctx: Ctx = { env, db: env.DB, ip, waitUntil: execCtx ? (p) => execCtx.waitUntil(p) : undefined };
        ctx.auth = await loadAuth(req, env);
        res = await dispatch(req, ctx);
      }
    } catch (e) {
      res = e instanceof HttpError ? json({ error: { code: e.code, message: e.message } }, e.status) : json({ error: { code: "internal", message: "something went wrong on the server" } }, 500);
      if (!(e instanceof HttpError)) console.error(e);
    }
    const headers = new Headers(res.headers);
    for (const [k, val] of Object.entries(cors)) headers.set(k, val);
    headers.set("x-content-type-options", "nosniff");
    headers.set("x-frame-options", "DENY");
    headers.set("referrer-policy", "no-referrer");
    headers.set("strict-transport-security", "max-age=31536000; includeSubDomains; preload");
    if (!headers.has("cache-control")) headers.set("cache-control", "no-store");
    return new Response(res.body, { status: res.status, headers });
  },

  /** Cron trigger (see wrangler.toml): integration retries and license expiry. */
  async scheduled(event: { cron?: string } | undefined, env: Env): Promise<void> {
    const ctx: Ctx = { env, db: env.DB, ip: "cron" };
    if (event?.cron === "0 1 * * *") {
      await sendTrialReminders(ctx);
      await dailyAdminChecks(ctx);
      return;
    }
    await runIntegrationJobs(ctx, 50);
    await retryFailedWebhooks(ctx, 50);
    await env.DB.batch([
      stmt(env.DB, "UPDATE license_keys SET status = 'expired', updated_at = ? WHERE status = 'active' AND expires_at < ?", nowIso(), nowIso()),
      stmt(env.DB, "UPDATE subscriptions SET status = 'expired' WHERE status IN ('active','trial') AND current_period_end < ?", nowIso()),
      stmt(env.DB, "DELETE FROM rate_limits WHERE window_start < ?", Math.floor(Date.now() / 60_000) - 5),
      stmt(env.DB, "DELETE FROM sessions WHERE expires_at < ?", new Date(Date.now() - 7 * 86_400_000).toISOString()),
    ]);
  },
};
