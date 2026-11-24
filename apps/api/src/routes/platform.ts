/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { all, first, nowIso } from "../db.js";
import { badRequest, json, readJson, v, type Router } from "../http.js";
import { auditStmt, requireProvider, type Ctx } from "../context.js";
import { SETTINGS, loadSettings, saveSetting, setting, type SettingKey } from "../settings.js";
import { sendEmail } from "../email.js";

/** Provider console: API keys for Google sign-in, Brevo and HitPay. */
export function registerPlatformRoutes(r: Router<Ctx>) {
  r.get("/api/v1/provider/settings", async (_req, ctx) => {
    requireProvider(ctx, "provider.settings.manage");
    const saved = await loadSettings(ctx);
    const rows = await all<{ key: string; updated_at: string }>(ctx.db, "SELECT key, updated_at FROM platform_settings");
    const items = await Promise.all(
      (Object.keys(SETTINGS) as SettingKey[]).map(async (key) => {
        const def = SETTINGS[key];
        const value = saved.get(key);
        const effective = await setting(ctx, key);
        return {
          key,
          label: def.label,
          secret: def.secret,
          example: def.example,
          set: !!effective,
          source: value ? "console" : effective ? "environment" : null,
          // Secrets never leave the server. The console sees the last four characters only.
          value: def.secret ? null : (effective ?? ""),
          hint: def.secret && effective ? `ends in ${effective.slice(-4)}` : null,
          updatedAt: rows.find((x) => x.key === key)?.updated_at ?? null,
        };
      }),
    );
    const web = (await setting(ctx, "app.web_url")) ?? "https://asensopro.online";
    const api = (await setting(ctx, "app.api_url")) ?? "https://asensopro.online";
    return json({
      items,
      status: {
        google: !!(await setting(ctx, "google.client_id")) && !!(await setting(ctx, "google.client_secret")),
        brevo: !!(await setting(ctx, "brevo.api_key")) && !!(await setting(ctx, "brevo.sender_email")),
        hitpay: !!(await setting(ctx, "hitpay.api_key")) && !!(await setting(ctx, "hitpay.salt")),
        alerts: !!(await setting(ctx, "viber.receiver_id")) || !!(await setting(ctx, "notify.email")),
      },
      // Values to paste into each provider's dashboard.
      copy: {
        googleRedirectUri: `${web.replace(/\/+$/, "")}/api/auth/google/callback`,
        googleOrigin: web.replace(/\/+$/, ""),
        hitpayWebhook: `${api.replace(/\/+$/, "")}/api/v1/billing/webhooks/hitpay`,
      },
    });
  });

  r.put("/api/v1/provider/settings", async (req, ctx) => {
    const a = requireProvider(ctx, "provider.settings.manage");
    const b = await readJson<Record<string, unknown>>(req);
    const changed: string[] = [];
    for (const [key, raw] of Object.entries(b)) {
      if (!(key in SETTINGS)) throw badRequest(`unknown setting ${key}`);
      if (raw !== null && typeof raw !== "string") throw badRequest(`${key} must be text`);
      const value = (raw as string | null)?.trim() ?? null;
      if (key === "hitpay.mode" && value && !["sandbox", "live"].includes(value)) throw badRequest("hitpay.mode must be sandbox or live");
      if ((key === "app.web_url" || key === "app.api_url") && value && !/^https?:\/\/[^\s]+$/.test(value)) throw badRequest(`${key} must start with http:// or https://`);
      if (key === "brevo.sender_email" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw badRequest("sender email is not valid");
      await saveSetting(ctx, key as SettingKey, value, a.userId);
      changed.push(key);
    }
    // Audit names the keys that changed, never their values.
    await ctx.db.batch([auditStmt(ctx, "provider.settings_updated", { tenantId: null, type: "platform_settings", after: { keys: changed } })]);
    return json({ ok: true, changed });
  });

  r.post("/api/v1/provider/settings/test-email", async (req, ctx) => {
    const a = requireProvider(ctx, "provider.settings.manage");
    const b = await readJson(req);
    const me = await first<{ email: string; full_name: string }>(ctx.db, "SELECT email, full_name FROM users WHERE id = ?", a.userId);
    const to = typeof b.to === "string" && b.to ? v.email(b, "to") : me!.email;
    const status = await sendEmail(ctx, { to, toName: me!.full_name, template: "test", data: {} });
    const last = await first<{ error: string | null }>(ctx.db, "SELECT error FROM email_log WHERE to_email = ? AND template = 'test' ORDER BY created_at DESC LIMIT 1", to);
    return json({ status, to, error: last?.error ?? null, hint: status === "sent" ? null : emailHint(last?.error ?? "") });
  });

  r.get("/api/v1/provider/emails", async (_req, ctx) => {
    requireProvider(ctx, "provider.settings.manage");
    return json(await all(ctx.db, "SELECT e.id, e.to_email, e.template, e.status, e.error, e.created_at, b.name AS business_name FROM email_log e LEFT JOIN businesses b ON b.tenant_id = e.tenant_id ORDER BY e.created_at DESC LIMIT 100"));
  });
}

/** What to do about a failed test email, from Brevo's answer. */
export function emailHint(error: string): string {
  const e = error.toLowerCase();
  if (e.includes("not set up")) return "Paste the Brevo API key in Email (Brevo) above and save.";
  if (e.startsWith("401") || e.includes("key not found") || e.includes("unauthorized")) return "Brevo did not accept the API key. Make a new one in Brevo (SMTP & API, API keys) and paste it again.";
  if (e.includes("sender") || e.includes("not valid") || e.includes("domain")) return "The sender address is not verified. In Brevo, open Senders, Domains, add the domain and add its DNS records in Cloudflare.";
  if (e.includes("ip") && e.includes("authorised")) return "Brevo blocks unknown IP addresses on this key. In Brevo, Security, Authorised IPs, turn the IP restriction off.";
  if (e.startsWith("402") || e.includes("credit")) return "The Brevo account has no email credits left for today.";
  return "Check the Brevo dashboard (Transactional, Logs) for the reason.";
}

/**
 * Daily at 09:00 Manila (cron "0 1 * * *"): trial reminders 3 days and 1 day
 * before the end, and once after it ends. dedupe_key keeps each to one send.
 */
export async function sendTrialReminders(ctx: Ctx, now = Date.now()): Promise<number> {
  const rows = await all<{ tenant_id: string; name: string; owner_name: string; email: string; expires_at: string }>(
    ctx.db,
    `SELECT b.tenant_id, b.name, b.owner_name, b.email, l.expires_at
       FROM license_keys l JOIN subscription_plans p ON p.id = l.plan_id JOIN businesses b ON b.tenant_id = l.tenant_id
      WHERE p.code = 'trial' AND l.expires_at BETWEEN ?1 AND ?2
        AND NOT EXISTS (SELECT 1 FROM license_keys x JOIN subscription_plans xp ON xp.id = x.plan_id WHERE x.tenant_id = l.tenant_id AND xp.code <> 'trial' AND x.status = 'active')`,
    new Date(now - 2 * 86_400_000).toISOString(),
    new Date(now + 4 * 86_400_000).toISOString(),
  );
  let sent = 0;
  for (const r of rows) {
    const days = Math.ceil((Date.parse(r.expires_at) - now) / 86_400_000);
    const first = r.owner_name.split(" ")[0];
    let st: string;
    if (days <= 0) st = await sendEmail(ctx, { to: r.email, toName: r.owner_name, tenantId: r.tenant_id, template: "trial_ended", dedupeKey: `trial_ended:${r.tenant_id}`, data: { name: first, business: r.name } });
    else if (days === 1 || days === 3) st = await sendEmail(ctx, { to: r.email, toName: r.owner_name, tenantId: r.tenant_id, template: "trial_ending", dedupeKey: `trial_ending_${days}:${r.tenant_id}`, data: { name: first, business: r.name, daysLeft: days, endsOn: r.expires_at.slice(0, 10) } });
    else continue;
    if (st === "sent") sent++;
  }
  return sent;
}

export const _now = nowIso;
