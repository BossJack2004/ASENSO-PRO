/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { generateLicenseKey } from "@precodes/core";
import { all, first, nowIso, stmt, uuid } from "../db.js";
import { badRequest, conflict, json, notFound, readJson, unauthorized, v, type Router } from "../http.js";
import { hmacHex, timingSafeEqual } from "../crypto.js";
import { auditStmt, requireProvider, requireTenant, type Ctx } from "../context.js";
import { outbound, setting } from "../settings.js";
import { sendEmail, sendLater } from "../email.js";
import { activateLicense, notifyActivated } from "./licensing.js";
import { formatPHP, limitsFor } from "@precodes/core";
import { applyPaidChange } from "./plans.js";
import { logSecurityEvent } from "../security-center.js";

/**
 * Online payment for plans through HitPay. The owner picks a plan, pays on
 * HitPay's checkout page (GCash, Maya, cards, online banking), and the
 * webhook creates and activates a license key for the business.
 */

export async function hitpayBase(ctx: Ctx) {
  return (await setting(ctx, "hitpay.mode")) === "live" ? "https://api.hit-pay.com" : "https://api.sandbox.hit-pay.com";
}

export async function hitpayConfigured(ctx: Ctx) {
  return !!(await setting(ctx, "hitpay.api_key")) && !!(await setting(ctx, "hitpay.salt"));
}

/** Completes a payment once: new license key, activation, emails. Safe to call again. */
async function completePayment(ctx: Ctx, paymentId: string, providerPaymentId: string | null) {
  const p = await first<{ id: string; tenant_id: string; plan_id: string; amount: number; status: string; license_id: string | null; details: string | null }>(ctx.db, "SELECT id, tenant_id, plan_id, amount, status, license_id, details FROM payments WHERE id = ?", paymentId);
  if (!p) throw notFound("payment");
  if (p.status === "completed") return { duplicate: true };
  if (p.details) {
    // A plan change from the Subscription page: plan, add-ons and, for a mid-period upgrade, the same end date.
    const claimed = await stmt(ctx.db, "UPDATE payments SET status = 'completed', provider_payment_id = ?, updated_at = ? WHERE id = ? AND status <> 'completed'", providerPaymentId, nowIso(), p.id).run();
    if ((claimed.meta.changes ?? 0) === 0) return { duplicate: true };
    const lic = await applyPaidChange(ctx, p.tenant_id, JSON.parse(p.details));
    await stmt(ctx.db, "UPDATE payments SET license_id = ? WHERE id = ?", lic.id, p.id).run();
    await notifyActivated(ctx, p.tenant_id, lic);
    return { duplicate: false, licenseId: lic.id };
  }
  const plan = await first<{ id: string; name: string; max_branches: number; max_terminals: number; max_users: number }>(ctx.db, "SELECT id, name, max_branches, max_terminals, max_users FROM subscription_plans WHERE id = ?", p.plan_id);
  const planCode = (await first<{ code: string }>(ctx.db, "SELECT code FROM subscription_plans WHERE id = ?", p.plan_id))?.code ?? "";
  const base = planCode.replace(/_yearly$/, "");
  // New plans carry their features on the license; older plans use subscription_features.
  const features = ["libre", "tindahan", "negosyo", "asenso", "pro"].includes(base)
    ? limitsFor(base as "tindahan").modules
    : (await all<{ feature: string }>(ctx.db, "SELECT feature FROM subscription_features WHERE plan_id = ?", p.plan_id)).map((f) => f.feature);
  const now = nowIso();
  const licenseId = uuid();
  // Claim the payment first. A second webhook for the same payment changes 0 rows and stops here.
  const claim = await stmt(ctx.db, "UPDATE payments SET status = 'completed', provider_payment_id = ?, license_id = ?, updated_at = ? WHERE id = ? AND status <> 'completed'", providerPaymentId, licenseId, now, p.id).run();
  if ((claim.meta.changes ?? 0) === 0) return { duplicate: true };
  await stmt(ctx.db, `INSERT INTO license_keys (id, license_key, plan_id, status, max_branches, max_terminals, max_users, features, created_at, updated_at) VALUES (?,?,?, 'unused', ?,?,?,?,?,?)`, licenseId, generateLicenseKey(), p.plan_id, plan!.max_branches, plan!.max_terminals, plan!.max_users, JSON.stringify(features), now, now).run();
  const lic = await activateLicense(ctx, p.tenant_id, licenseId, "billing.payment_completed");
  const b = await first<{ name: string; owner_name: string; email: string }>(ctx.db, "SELECT name, owner_name, email FROM businesses WHERE tenant_id = ?", p.tenant_id);
  if (b) await sendLater(ctx, sendEmail(ctx, { to: b.email, toName: b.owner_name, tenantId: p.tenant_id, template: "payment_received", dedupeKey: `payment:${p.id}`, data: { name: b.owner_name, business: b.name, plan: plan!.name, amount: formatPHP(p.amount), reference: p.id.slice(0, 8).toUpperCase(), until: lic.expires_at.slice(0, 10) } }));
  await notifyActivated(ctx, p.tenant_id, lic);
  return { duplicate: false, licenseId };
}

export function registerBillingRoutes(r: Router<Ctx>) {
  /** Plans an owner can buy, and whether online payment is switched on. */
  r.get("/api/v1/billing/plans", async (_req, ctx) => {
    requireTenant(ctx);
    const plans = await all(ctx.db, "SELECT id, code, name, billing_period, price, max_branches, max_terminals, CASE WHEN max_users >= 100000 THEN NULL ELSE max_users END AS max_users FROM subscription_plans WHERE active = 1 AND code <> 'trial' AND price > 0 ORDER BY billing_period, price");
    return json({ onlinePayment: await hitpayConfigured(ctx), plans });
  });

  r.post("/api/v1/billing/checkout", async (req, ctx) => {
    const a = requireTenant(ctx, "subscriptions.manage");
    if (!(await hitpayConfigured(ctx))) throw badRequest("online payment is not set up yet; contact Precodes IT Solutions for a license key");
    const planId = v.str(await readJson(req), "planId");
    const plan = await first<{ id: string; name: string; price: number }>(ctx.db, "SELECT id, name, price FROM subscription_plans WHERE id = ? AND active = 1 AND code <> 'trial' AND price > 0", planId);
    if (!plan) throw notFound("plan");
    const b = await first<{ name: string; owner_name: string; email: string }>(ctx.db, "SELECT name, owner_name, email FROM businesses WHERE tenant_id = ?", a.tenantId);
    const id = uuid();
    const now = nowIso();
    const web = (await setting(ctx, "app.web_url")) ?? "https://app.asensopro.com";
    const form = new URLSearchParams({
      amount: (plan.price / 100).toFixed(2),
      currency: "PHP",
      email: b!.email,
      name: b!.owner_name,
      purpose: `AsensoPro ${plan.name} for ${b!.name}`,
      reference_number: id,
      redirect_url: `${web}/subscription?payment=${id}`,
    });
    const res = await outbound(ctx)(`${await hitpayBase(ctx)}/v1/payment-requests`, {
      method: "POST",
      headers: { "X-BUSINESS-API-KEY": (await setting(ctx, "hitpay.api_key"))!, "content-type": "application/x-www-form-urlencoded", "X-Requested-With": "XMLHttpRequest" },
      body: form.toString(),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; url?: string; message?: string };
    if (!res.ok || !data.id || !data.url) throw badRequest(`HitPay did not accept the payment request${data.message ? `: ${data.message}` : ""}`);
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO payments (id, tenant_id, plan_id, amount, currency, provider, provider_request_id, checkout_url, status, created_by, created_at, updated_at) VALUES (?,?,?,?, 'PHP', 'hitpay', ?,?, 'pending', ?,?,?)", id, a.tenantId, plan.id, plan.price, data.id, data.url, a.userId, now, now),
      auditStmt(ctx, "billing.checkout_started", { type: "payment", id, after: { plan: plan.id, amount: plan.price } }),
    ]);
    return json({ paymentId: id, url: data.url }, 201);
  });

  r.get("/api/v1/billing/payments", async (_req, ctx) => {
    const a = requireTenant(ctx, "subscriptions.manage");
    return json(await all(ctx.db, "SELECT p.id, p.amount, p.status, p.created_at, p.updated_at, s.name AS plan_name FROM payments p JOIN subscription_plans s ON s.id = p.plan_id WHERE p.tenant_id = ? ORDER BY p.created_at DESC LIMIT 50", a.tenantId));
  });

  r.get("/api/v1/billing/payments/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "subscriptions.manage");
    const row = await first(ctx.db, "SELECT p.id, p.amount, p.status, p.created_at, s.name AS plan_name FROM payments p JOIN subscription_plans s ON s.id = p.plan_id WHERE p.id = ? AND p.tenant_id = ?", p.id, a.tenantId);
    if (!row) throw notFound("payment");
    return json(row);
  });

  /**
   * HitPay webhook (Dashboard > Developers > Webhook Endpoints, event
   * payment_request.completed). Hitpay-Signature is HMAC-SHA256 of the raw
   * JSON body with the salt.
   */
  r.post("/api/v1/billing/webhooks/hitpay", async (req, ctx) => {
    const raw = await req.text();
    const salt = await setting(ctx, "hitpay.salt");
    const sig = req.headers.get("hitpay-signature") ?? "";
    if (!salt || !sig || !timingSafeEqual(await hmacHex(salt, raw), sig.toLowerCase())) {
      await logSecurityEvent(ctx, {
        kind: "webhook_bad_signature",
        severity: "high",
        ip: ctx.ip,
        method: "POST",
        path: "/api/v1/billing/webhooks/hitpay",
        summary: "Rejected HitPay payment webhook with invalid or missing HMAC signature",
        detail: { provider: "hitpay", saltConfigured: Boolean(salt), signaturePresent: Boolean(sig) },
      });
      throw unauthorized("signature does not match");
    }
    let body: { id?: string; status?: string; reference_number?: string; amount?: string | number; payments?: { id?: string; status?: string }[] };
    try {
      body = JSON.parse(raw);
    } catch {
      throw badRequest("body must be JSON");
    }
    const pay = await first<{ id: string; amount: number; status: string }>(ctx.db, "SELECT id, amount, status FROM payments WHERE id = ? OR provider_request_id = ?", body.reference_number ?? "", body.id ?? "");
    if (!pay) throw notFound("payment");
    if (Math.round(Number(body.amount) * 100) !== pay.amount) throw conflict("amount does not match the plan price");
    if (body.status !== "completed") {
      if (body.status === "failed" || body.status === "expired") await stmt(ctx.db, "UPDATE payments SET status = ?, updated_at = ? WHERE id = ? AND status = 'pending'", body.status, nowIso(), pay.id).run();
      return json({ ok: true, ignored: body.status });
    }
    const done = await completePayment(ctx, pay.id, body.payments?.[0]?.id ?? null);
    return json({ ok: true, ...done });
  });

  r.get("/api/v1/provider/payments", async (_req, ctx) => {
    requireProvider(ctx, "provider.licenses.manage");
    return json(await all(ctx.db, "SELECT p.id, p.amount, p.status, p.created_at, p.provider_payment_id, s.name AS plan_name, b.name AS business_name FROM payments p JOIN subscription_plans s ON s.id = p.plan_id JOIN businesses b ON b.tenant_id = p.tenant_id ORDER BY p.created_at DESC LIMIT 200"));
  });
}
