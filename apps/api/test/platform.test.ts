/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv, client } from "./setup.ts";
import { totpAt } from "../src/totp.ts";
import { hmacHex } from "../src/crypto.ts";
import { clearSettingsCache } from "../src/settings.ts";
import { sendTrialReminders } from "../src/routes/platform.ts";

const { env, d1 } = await makeEnv();
const call = client(env);

// Every call to Google, Brevo or HitPay goes through this fake.
const outbound: { url: string; body: string; headers: Record<string, string> }[] = [];
let brevoFails = false;
env.OUTBOUND_FETCH = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const body = String(init?.body ?? "");
  outbound.push({ url, body, headers: Object.fromEntries(new Headers(init?.headers).entries()) });
  const j = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
  if (url.startsWith("https://api.brevo.com")) return brevoFails ? j({ message: "Key not found" }, 401) : j({ messageId: `<m${outbound.length}@brevo>` }, 201);
  if (url.includes("hit-pay.com/v1/payment-requests")) { const rid = `hp-req-${outbound.length}`; return j({ id: rid, url: `https://securecheckout.sandbox.hit-pay.com/pay/${rid}`, status: "pending" }, 201); }
  if (url === "https://oauth2.googleapis.com/token") {
    const code = new URLSearchParams(body).get("code");
    const claims = code === "new-user" ? { sub: "g-new", email: "newowner@gmail.com", name: "Nora Diaz" } : { sub: "g-ana", email: "ana@shop.ph", name: "Ana" };
    const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
    return j({ id_token: `${enc({ alg: "RS256" })}.${enc({ iss: "https://accounts.google.com", aud: "gid.apps.googleusercontent.com", email_verified: true, exp: Math.floor(Date.now() / 1000) + 600, ...claims })}.sig` });
  }
  return j({ message: "unexpected" }, 500);
}) as typeof fetch;

const sent = (template?: string) => d1.db.prepare(`SELECT * FROM email_log ${template ? "WHERE template = ?" : ""} ORDER BY created_at`).all(...(template ? [template] : [])) as any[];

// Provider admin with 2FA.
await call("POST", "/api/v1/auth/provider-bootstrap", { email: "admin@asensopro.com", fullName: "JP Admin", password: "provider-password-123" });
const l1 = await call("POST", "/api/v1/auth/login", { email: "admin@asensopro.com", password: "provider-password-123" });
const setup = await call("POST", "/api/v1/auth/2fa/setup", {}, l1.data.accessToken);
await call("POST", "/api/v1/auth/2fa/enable", { pending: setup.data.pending, code: await totpAt(setup.data.secret, Date.now()) }, l1.data.accessToken);
const P = (await call("POST", "/api/v1/auth/login", { email: "admin@asensopro.com", password: "provider-password-123", totpCode: await totpAt(setup.data.secret, Date.now()) })).data.accessToken;

test("emails are skipped, not failed, before Brevo is set up", async () => {
  const r = await call("POST", "/api/v1/auth/register", { email: "early@shop.ph", password: "early-pass-1", businessName: "Early", ownerName: "Eli", contactNumber: "1", address: "QC", businessType: "retail" });
  assert.equal(r.status, 201);
  assert.equal(sent("welcome")[0].status, "skipped");
});

test("provider saves keys; secrets are encrypted and never returned", async () => {
  const save = await call("PUT", "/api/v1/provider/settings", {
    "app.web_url": "https://app.asensopro.com",
    "app.api_url": "https://api.asensopro.com",
    "brevo.api_key": "xkeysib-secret-1234",
    "brevo.sender_email": "hello@asensopro.com",
    "google.client_id": "gid.apps.googleusercontent.com",
    "google.client_secret": "GOCSPX-secret-9876",
    "hitpay.api_key": "hp-key-5555",
    "hitpay.salt": "hp-salt-0001",
    "hitpay.mode": "sandbox",
  }, P);
  assert.equal(save.status, 200, JSON.stringify(save.data));
  assert.equal((await call("PUT", "/api/v1/provider/settings", { "hitpay.mode": "prod" }, P)).status, 400);
  assert.equal((await call("PUT", "/api/v1/provider/settings", { "nope": "x" }, P)).status, 400);

  const row = d1.db.prepare("SELECT value, value_enc FROM platform_settings WHERE key = 'brevo.api_key'").get() as any;
  assert.equal(row.value, null);
  assert.ok(!String(row.value_enc).includes("xkeysib"));

  const get = await call("GET", "/api/v1/provider/settings", undefined, P);
  const brevo = get.data.items.find((i: any) => i.key === "brevo.api_key");
  assert.equal(brevo.value, null);
  assert.equal(brevo.hint, "ends in 1234");
  assert.ok(!JSON.stringify(get.data).includes("xkeysib-secret"));
  assert.deepEqual(get.data.status, { google: true, brevo: true, hitpay: true, alerts: false });
  assert.equal(get.data.copy.hitpayWebhook, "https://api.asensopro.com/api/v1/billing/webhooks/hitpay");
  assert.equal(get.data.copy.googleRedirectUri, "https://app.asensopro.com/api/auth/google/callback");

  const owner = await call("POST", "/api/v1/auth/login", { email: "early@shop.ph", password: "early-pass-1" });
  assert.equal((await call("GET", "/api/v1/provider/settings", undefined, owner.data.accessToken)).status, 403, "business owners cannot read platform keys");
});

test("test email goes through Brevo, and a bad key is reported", async () => {
  const ok = await call("POST", "/api/v1/provider/settings/test-email", {}, P);
  assert.equal(ok.data.status, "sent");
  const req = outbound.find((o) => o.url.includes("brevo"))!;
  assert.equal(req.headers["api-key"], "xkeysib-secret-1234");
  assert.equal(JSON.parse(req.body).sender.email, "hello@asensopro.com");
  brevoFails = true;
  const bad = await call("POST", "/api/v1/provider/settings/test-email", {}, P);
  assert.equal(bad.data.status, "failed");
  assert.match(bad.data.error, /401/);
  brevoFails = false;
});

let ownerToken = "";
let tenantId = "";
test("sign-up sends the welcome email", async () => {
  const r = await call("POST", "/api/v1/auth/register", { email: "ana@shop.ph", password: "ana-pass-123", businessName: "Ana Shop", ownerName: "Ana Reyes", contactNumber: "0917", address: "Pasig", businessType: "grocery" });
  ownerToken = r.data.accessToken;
  tenantId = r.data.tenantId;
  const w = sent("welcome").find((e) => e.to_email === "ana@shop.ph");
  assert.equal(w.status, "sent");
});

test("Google sign-in links an existing owner, and starts sign-up for a new email", async () => {
  const opts = await call("GET", "/api/v1/auth/options");
  assert.equal(opts.data.google, true);
  const u = await call("GET", "/api/v1/auth/google/url?next=/sales", undefined);
  const url = new URL(u.data.url);
  assert.equal(url.searchParams.get("redirect_uri"), "https://app.asensopro.com/api/auth/google/callback");
  const state = url.searchParams.get("state")!;

  const known = await call("POST", "/api/v1/auth/google", { code: "ana", state });
  assert.equal(known.status, 200, JSON.stringify(known.data));
  assert.ok(known.data.accessToken);
  assert.equal(known.data.next, "/sales");
  assert.equal((d1.db.prepare("SELECT google_sub FROM users WHERE email = 'ana@shop.ph'").get() as any).google_sub, "g-ana");

  assert.equal((await call("POST", "/api/v1/auth/google", { code: "ana", state: state + "x" })).status, 401, "tampered state is refused");

  const fresh = await call("POST", "/api/v1/auth/google", { code: "new-user", state });
  assert.ok(fresh.data.signupToken);
  assert.equal(fresh.data.email, "newowner@gmail.com");
  const reg = await call("POST", "/api/v1/auth/register", { googleToken: fresh.data.signupToken, businessName: "Nora Cafe", ownerName: "Nora Diaz", contactNumber: "0918", address: "Cebu", businessType: "cafe" });
  assert.equal(reg.status, 201, JSON.stringify(reg.data));
  const nu = d1.db.prepare("SELECT email, google_sub FROM users WHERE id = ?").get(reg.data.userId) as any;
  assert.deepEqual({ ...nu }, { email: "newowner@gmail.com", google_sub: "g-new" });
  assert.equal((await call("POST", "/api/v1/auth/register", { googleToken: "forged.token", businessName: "X", ownerName: "X", contactNumber: "1", address: "x", businessType: "cafe" })).status, 400);
});

test("password reset by email: one use, signs out old sessions", async () => {
  assert.equal((await call("POST", "/api/v1/auth/password/forgot", { email: "nobody@x.ph" })).status, 200, "same answer for unknown emails");
  await call("POST", "/api/v1/auth/password/forgot", { email: "ana@shop.ph" });
  const mail = outbound.filter((o) => o.url.includes("brevo")).at(-1)!;
  const token = /reset\?token=([A-Za-z0-9_\-+/=]+)/.exec(JSON.parse(mail.body).textContent)![1];
  assert.equal((await call("POST", "/api/v1/auth/password/reset", { token, password: "short" })).status, 400);
  assert.equal((await call("POST", "/api/v1/auth/password/reset", { token, password: "brand-new-pass-1" })).status, 200);
  assert.equal((await call("POST", "/api/v1/auth/password/reset", { token, password: "again-pass-123" })).status, 400, "link works once");
  assert.equal((await call("GET", "/api/v1/auth/me", undefined, ownerToken)).status, 401, "old session ended");
  const l = await call("POST", "/api/v1/auth/login", { email: "ana@shop.ph", password: "brand-new-pass-1" });
  assert.equal(l.status, 200);
  ownerToken = l.data.accessToken;
});

test("HitPay: checkout, signed webhook activates a new license once", async () => {
  const plans = await call("GET", "/api/v1/billing/plans", undefined, ownerToken);
  assert.equal(plans.data.onlinePayment, true);
  const starter = plans.data.plans.find((p: any) => p.code === "tindahan");
  const co = await call("POST", "/api/v1/billing/checkout", { planId: starter.id }, ownerToken);
  assert.equal(co.status, 201, JSON.stringify(co.data));
  assert.match(co.data.url, /hit-pay\.com/);
  const req = outbound.find((o) => o.url.includes("payment-requests"))!;
  assert.equal(req.headers["x-business-api-key"], "hp-key-5555");
  const form = new URLSearchParams(req.body);
  assert.equal(form.get("amount"), (starter.price / 100).toFixed(2));
  assert.equal(form.get("reference_number"), co.data.paymentId);

  const payload = JSON.stringify({ id: "hp-req-1", status: "completed", reference_number: co.data.paymentId, amount: (starter.price / 100).toFixed(2), currency: "PHP", payments: [{ id: "hp-pay-9", status: "succeeded" }] });
  const hook = (body: string, sig: string) => call("POST", "/api/v1/billing/webhooks/hitpay", body, undefined, { "hitpay-signature": sig });
  assert.equal((await hook(payload, "bad")).status, 401);
  const wrongAmount = JSON.stringify({ ...JSON.parse(payload), amount: "1.00" });
  assert.equal((await hook(wrongAmount, await hmacHex("hp-salt-0001", wrongAmount))).status, 409);

  const sig = await hmacHex("hp-salt-0001", payload);
  const ok = await hook(payload, sig);
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.duplicate, false);
  assert.equal((await hook(payload, sig)).data.duplicate, true, "HitPay retries do not make a second license");

  const lic = await call("GET", "/api/v1/licenses/current", undefined, ownerToken);
  assert.equal(lic.data.plan_code, "tindahan");
  assert.equal(lic.data.status, "active");
  const pays = await call("GET", "/api/v1/billing/payments", undefined, ownerToken);
  assert.equal(pays.data[0].status, "completed");
  assert.ok(sent("payment_received").some((e) => e.status === "sent"));
  assert.ok(sent("license_activated").some((e) => e.status === "sent"));
  assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM license_keys WHERE tenant_id = ? AND status = 'active'").get(tenantId)!.n, 1);
});

test("trial reminders go out once per stage", async () => {
  const t = (d1.db.prepare("SELECT tenant_id FROM users WHERE email = 'newowner@gmail.com'").get() as any).tenant_id;
  d1.db.prepare("UPDATE license_keys SET expires_at = ? WHERE tenant_id = ?").run(new Date(Date.now() + 2.5 * 86_400_000).toISOString(), t);
  clearSettingsCache();
  const ctx = { env, db: env.DB, ip: "cron" } as any;
  assert.equal(await sendTrialReminders(ctx), 1);
  assert.equal(await sendTrialReminders(ctx), 0, "same day again sends nothing");
  d1.db.prepare("UPDATE license_keys SET expires_at = ? WHERE tenant_id = ?").run(new Date(Date.now() - 3_600_000).toISOString(), t);
  assert.equal(await sendTrialReminders(ctx), 1);
  assert.equal(sent("trial_ended").length, 1);
});

test("admin console: every provider screen answers, and the new tools work", async () => {
  const biz = await call("POST", "/api/v1/auth/register", { email: "console@shop.ph", password: "console-pass-1", businessName: "Console Shop", ownerName: "Cora", contactNumber: "1", address: "QC", businessType: "retail" });
  assert.equal(biz.status, 201, JSON.stringify(biz.data));
  const owner = biz.data.accessToken as string;
  // Every page of the admin console loads.
  for (const path of ["overview", "businesses", "licenses", "plans", "devices", "monitoring/integrations", "monitoring/sync", "support/tickets", "payments", "settings", "audit", "templates", "emails", "demo-requests", "staff"]) {
    const r = await call("GET", `/api/v1/provider/${path}`, undefined, P);
    assert.equal(r.status, 200, `${path}: ${JSON.stringify(r.data)}`);
  }
  assert.equal((await call("GET", "/api/v1/app/versions/history", undefined, P)).status, 200);
  // Business detail.
  const d = await call("GET", `/api/v1/provider/businesses/${biz.data.tenantId}`, undefined, P);
  assert.equal(d.status, 200, JSON.stringify(d.data));
  assert.equal(d.data.name, "Console Shop");
  assert.ok(d.data.staff.length >= 1);
  assert.match(d.data.loginUrl, /\/console-shop\/login$/);
  // Demo request from the website, then follow-up.
  const dr = await call("POST", "/api/v1/public/demo-requests", { name: "Ben", businessName: "Ben Bakery", businessType: "Bakery", contact: "0917" });
  assert.equal(dr.status, 201);
  assert.ok((await call("GET", "/api/v1/provider/overview", undefined, P)).data.demo_requests_new >= 1);
  assert.equal((await call("POST", `/api/v1/provider/demo-requests/${dr.data.id}`, { status: "contacted", note: "Called, demo Friday" }, P)).status, 200);
  assert.equal((await call("GET", "/api/v1/provider/demo-requests", undefined, P)).data.find((x: any) => x.id === dr.data.id).status, "contacted");
  // Ticket conversation both ways.
  const t = await call("POST", "/api/v1/support/tickets", { subject: "Printer", body: "Not printing" }, owner);
  const rep = await call("POST", `/api/v1/provider/support/tickets/${t.data.id}/messages`, { body: "Please restart the printer" }, P);
  assert.equal(rep.status, 201);
  const mine = await call("GET", `/api/v1/support/tickets/${t.data.id}`, undefined, owner);
  assert.equal(mine.data.status, "waiting_customer");
  assert.equal(mine.data.messages.length, 1);
  await call("POST", `/api/v1/support/tickets/${t.data.id}/messages`, { body: "Works now, thanks" }, owner);
  const seen = await call("GET", `/api/v1/provider/support/tickets/${t.data.id}`, undefined, P);
  assert.equal(seen.data.messages.length, 2);
  assert.equal(seen.data.status, "open");
  // Another business cannot read the ticket.
  assert.equal((await call("GET", `/api/v1/support/tickets/${t.data.id}`, undefined, (await call("POST", "/api/v1/auth/register", { email: "x@y.ph", password: "xy-pass-123", businessName: "XY", ownerName: "X", contactNumber: "1", address: "QC", businessType: "retail" })).data.accessToken)).status, 404);
  // Precodes staff list and disabling.
  const s = await call("POST", "/api/v1/provider/staff", { email: "help@asensopro.com", fullName: "Help Desk", password: "help-desk-pass-1", permissions: ["provider.support.manage"] }, P);
  assert.equal(s.status, 201);
  assert.ok((await call("GET", "/api/v1/provider/staff", undefined, P)).data.some((x: any) => x.email === "help@asensopro.com"));
  assert.equal((await call("POST", `/api/v1/provider/staff/${s.data.id}/status`, { status: "disabled" }, P)).status, 200);
  assert.equal((await call("POST", "/api/v1/auth/login", { email: "help@asensopro.com", password: "help-desk-pass-1" })).status, 401);
});

test("admin suite: revenue, trials, announcements, usage, PTU and tax tracker, Viber alerts", async () => {
  // Viber: token saved, connect sets the webhook, sending the code links the chat.
  const viber: any[] = [];
  const prev = env.OUTBOUND_FETCH!;
  env.OUTBOUND_FETCH = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("https://chatapi.viber.com")) { viber.push({ url, body: JSON.parse(String(init?.body)) }); return new Response(JSON.stringify({ status: 0 }), { status: 200 }); }
    return prev(input, init);
  }) as typeof fetch;
  assert.equal((await call("POST", "/api/v1/provider/viber/connect", {}, P)).status, 400);
  await call("PUT", "/api/v1/provider/settings", { "viber.bot_token": "vb-token-1", "notify.email": "jp@precodes.ph" }, P);
  const c = await call("POST", "/api/v1/provider/viber/connect", {}, P);
  assert.equal(c.status, 200, JSON.stringify(c.data));
  assert.ok(viber.some((x) => x.url.endsWith("/set_webhook")));
  const hook = async (body: unknown, sig?: string) => {
    const raw = JSON.stringify(body);
    return (await (await import("../src/index.js")).default.fetch(new Request("http://x/api/v1/webhooks/viber", { method: "POST", body: raw, headers: { "x-viber-content-signature": sig ?? (await hmacHex("vb-token-1", raw)), "cf-connecting-ip": "9.9.9.9" } }), env as any, { waitUntil() {} } as any)).status;
  };
  assert.equal(await hook({ event: "message", sender: { id: "x" }, message: { text: c.data.code } }, "bad"), 401);
  assert.equal(await hook({ event: "message", sender: { id: "jp-viber-id" }, message: { text: c.data.code } }), 200);
  clearSettingsCache();
  const before = viber.length;
  await call("POST", "/api/v1/public/demo-requests", { name: "Ana", businessName: "Ana Store", businessType: "Retail", contact: "0917" });
  assert.ok(viber.slice(before).some((x) => x.body.receiver === "jp-viber-id" && /Ana Store/.test(x.body.text)), "demo request sent to Viber");
  assert.equal((await call("POST", "/api/v1/provider/viber/test", {}, P)).data.ok, true);
  env.OUTBOUND_FETCH = prev;

  for (const path of ["revenue", "trials", "announcements", "usage", "compliance"]) assert.equal((await call("GET", `/api/v1/provider/${path}`, undefined, P)).status, 200, path);
  const rev = await call("GET", "/api/v1/provider/revenue?months=6", undefined, P);
  assert.equal(rev.data.months.length, 6);
  const usage = await call("GET", "/api/v1/provider/usage", undefined, P);
  assert.ok(usage.data.usedBytes > 0);
  assert.ok(usage.data.alerts.some((a: any) => a.kind === "demo request"));

  const shop = await call("POST", "/api/v1/auth/register", { email: "ann@shop.ph", password: "ann-pass-123", businessName: "Ann Shop", ownerName: "Ann", contactNumber: "1", address: "QC", businessType: "retail" });
  const O = shop.data.accessToken;
  assert.ok((await call("GET", "/api/v1/provider/trials", undefined, P)).data.some((t: any) => t.tenant_id === shop.data.tenantId && t.daysLeft >= 13));
  // Announcement to everyone, seen once, dismissed.
  const an = await call("POST", "/api/v1/provider/announcements", { title: "Maintenance Sunday", body: "2 to 3 AM", tone: "warning" }, P);
  assert.equal(an.status, 201);
  assert.ok((await call("GET", "/api/v1/announcements", undefined, O)).data.some((x: any) => x.id === an.data.id));
  await call("POST", `/api/v1/announcements/${an.data.id}/dismiss`, {}, O);
  assert.ok(!(await call("GET", "/api/v1/announcements", undefined, O)).data.some((x: any) => x.id === an.data.id));
  // Targeted announcement is not shown to others.
  const t2 = await call("POST", "/api/v1/provider/announcements", { title: "Only for one", body: "x", tenantIds: ["someone-else"] }, P);
  assert.ok(!(await call("GET", "/api/v1/announcements", undefined, O)).data.some((x: any) => x.id === t2.data.id));
  // PTU case visible to the business.
  const cc = await call("POST", "/api/v1/provider/compliance", { tenantId: shop.data.tenantId, kind: "ptu", title: "PTU for T01", dueDate: "2026-12-01" }, P);
  assert.equal(cc.status, 201, JSON.stringify(cc.data));
  assert.equal((await call("PATCH", `/api/v1/provider/compliance/${cc.data.id}`, { status: "submitted", reference: "OCN-123" }, P)).status, 200);
  const mine = await call("GET", "/api/v1/compliance", undefined, O);
  assert.equal(mine.data[0].status, "submitted");
  assert.equal(mine.data[0].reference, "OCN-123");
  assert.equal((await call("GET", "/api/v1/provider/compliance", undefined, O)).status, 403);
});

test("plans: change any time, add-ons, prorated upgrade, scheduled downgrade, features by plan", async () => {
  const r = await call("POST", "/api/v1/auth/register", { email: "plans@shop.ph", password: "plans-pass-1", businessName: "Plan Shop", ownerName: "Pia", contactNumber: "1", address: "QC", businessType: "retail", setup: { branches: "1", staff: "6-20", sellHow: ["counter", "tables"], devices: ["android"], payments: ["cash", "gcash"], focus: "staff" }, modules: ["tables", "kitchen_tickets"] });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const O = r.data.accessToken;
  const pub = await call("GET", "/api/v1/public/plans");
  assert.equal(pub.data.plans.length, 5);
  // During the trial everything is open.
  let s = await call("GET", "/api/v1/billing/summary", undefined, O);
  assert.equal(s.data.trial, true);
  assert.ok(s.data.allowed.includes("payroll"));
  assert.equal((await call("GET", "/api/v1/payroll/runs", undefined, O)).status, 200);
  // Owner's choices from sign-up are saved.
  const feats = await call("GET", "/api/v1/business/features", undefined, O);
  assert.ok(feats.data.items.find((i: any) => i.id === "tables").on);
  // Quote: Negosyo + 5 users + 1 device = 677.
  const q = await call("POST", "/api/v1/billing/quote", { plan: "negosyo", addons: { users5: 1, device: 1 } }, O);
  assert.equal(q.data.quote.total, 67700);
  assert.equal(q.data.dueNow, 67700);
  assert.equal((await call("POST", "/api/v1/billing/quote", { plan: "asenso", addons: { payroll: 1 } }, O)).status, 400);
  // Pay for Negosyo; the webhook applies plan and add-ons.
  const ch = await call("POST", "/api/v1/billing/change", { plan: "negosyo", addons: { users5: 1, device: 1 } }, O);
  assert.equal(ch.status, 201, JSON.stringify(ch.data));
  const pay = (id: string, amount: number) => {
    const body = JSON.stringify({ id: "x", reference_number: id, status: "completed", amount: (amount / 100).toFixed(2), payments: [{ id: `hp-${id}` }] });
    return hmacHex("hp-salt-0001", body).then((sig) => call("POST", "/api/v1/billing/webhooks/hitpay", body, undefined, { "hitpay-signature": sig }));
  };
  assert.equal((await pay(ch.data.paymentId, ch.data.amount)).status, 200);
  s = await call("GET", "/api/v1/billing/summary", undefined, O);
  assert.equal(s.data.current.plan, "negosyo");
  assert.equal(s.data.current.limits.users, 15);
  assert.equal(s.data.current.limits.devices, 4);
  assert.equal(s.data.trial, false);
  // Payroll is not in Negosyo: the API says so; adding the payroll add-on is a prorated upgrade.
  const blocked = await call("GET", "/api/v1/payroll/runs", undefined, O);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.error.code, "plan_feature");
  const up = await call("POST", "/api/v1/billing/quote", { plan: "negosyo", addons: { users5: 1, device: 1, payroll: 1 } }, O);
  assert.ok(up.data.dueNow > 0 && up.data.dueNow <= 14900, `prorated ${up.data.dueNow}`);
  const ch2 = await call("POST", "/api/v1/billing/change", { plan: "negosyo", addons: { users5: 1, device: 1, payroll: 1 } }, O);
  await pay(ch2.data.paymentId, ch2.data.amount);
  assert.equal((await call("GET", "/api/v1/payroll/runs", undefined, O)).status, 200);
  const after = await call("GET", "/api/v1/billing/summary", undefined, O);
  assert.equal(after.data.current.expiresAt, s.data.current.expiresAt, "mid-period upgrade keeps the end date");
  // A cheaper choice waits for the renewal.
  const down = await call("POST", "/api/v1/billing/change", { plan: "tindahan" }, O);
  assert.equal(down.data.scheduled, true);
  assert.equal((await call("GET", "/api/v1/billing/summary", undefined, O)).data.pending.plan, "tindahan");
  // Owner hides a tool; the API follows.
  const on = (await call("GET", "/api/v1/business/features", undefined, O)).data.items.filter((i: any) => i.on && i.id !== "expenses").map((i: any) => i.id);
  assert.equal((await call("PUT", "/api/v1/business/features", { on }, O)).status, 200);
  assert.equal((await call("GET", "/api/v1/expenses", undefined, O)).data.error.code, "feature_off");
  assert.equal((await call("PUT", "/api/v1/business/features", { on: [...on, "delivery_platforms"] }, O)).status, 403);
});

test("Brevo: only the API key is needed; placeholder addresses are never mailed; failures say what to do", async () => {
  const { emailHint } = await import("../src/routes/platform.ts");
  assert.match(emailHint("401 Key not found"), /did not accept the API key/);
  assert.match(emailHint("400 Sender is not valid"), /not verified/);
  assert.match(emailHint("Brevo is not set up"), /Paste the Brevo API key/);
  const pinOnly = await import("../src/email.ts").then((m) => m.sendEmail({ env, db: d1, ip: "t" } as never, { to: "abc@pin-only.asensopro.invalid", template: "test", data: {} }));
  assert.equal(pinOnly, "skipped");
});

test("emails: dates read like dates, app buttons go through sign-in, staff and customer emails carry the business name", async () => {
  const { render, prettyDate } = await import("../src/email.ts");
  assert.equal(prettyDate("2026-12-08"), "December 8, 2026");
  assert.equal(prettyDate("tomorrow"), "tomorrow");
  const w = render("welcome", { name: "Mia", business: "Kapehan", trialEnds: "2026-12-08" }, "https://asensopro.online");
  assert.match(w.html, /December 8, 2026/);
  assert.match(w.html, /href="https:\/\/asensopro\.online\/login\?next=%2F"/);
  assert.ok(!w.html.includes("cashier login"));
  const r = render("palista_reminder", { name: "Nena", business: "Kapehan", balance: "₱1,250.00", contact: "0917" }, "https://asensopro.online", { name: "Kapehan sa Kanto", primary: "#5B3A29" });
  assert.match(r.html, /Kapehan sa Kanto/);
  assert.match(r.html, /Powered by AsensoPro/);
  assert.match(r.html, /#5B3A29/);
  assert.ok(!r.html.includes("your AsensoPro account"));
  // A bad color from the builder falls back to navy rather than breaking the email.
  assert.ok(!render("palista_reminder", { name: "N", business: "B", balance: "₱1", contact: "" }, "https://x", { name: "B", primary: "red;background:url(x)" }).html.includes("url(x)"));
});
