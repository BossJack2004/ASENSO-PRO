/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { first, nowIso, stmt, uuid } from "./db.js";
import { isUniqueViolation } from "./db.js";
import { outbound, setting } from "./settings.js";
import type { Ctx } from "./context.js";

/** Transactional emails sent through Brevo (https://api.brevo.com/v3/smtp/email). */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, body: string, cta?: { label: string; url: string }) {
  return `<!doctype html><html><body style="margin:0;background:#f2f4f8;font-family:Arial,Helvetica,sans-serif;color:#02205f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px">
<tr><td style="padding:28px 32px 8px;font-size:22px;font-weight:bold">Asenso<span style="color:#fc5e00">Pro</span></td></tr>
<tr><td style="padding:8px 32px;font-size:20px;font-weight:bold">${esc(title)}</td></tr>
<tr><td style="padding:8px 32px 8px;font-size:15px;line-height:1.6;color:#33415c">${body}</td></tr>
${cta ? `<tr><td style="padding:16px 32px 8px"><a href="${esc(cta.url)}" style="display:inline-block;background:#02205f;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">${esc(cta.label)}</a></td></tr>` : ""}
<tr><td style="padding:24px 32px 28px;font-size:12px;color:#6b7690">AsensoPro by Precodes IT Solutions. You get this email because of your AsensoPro account.</td></tr>
</table></td></tr></table></body></html>`;
}

type Templates = {
  welcome: { name: string; business: string; trialEnds: string };
  trial_ending: { name: string; business: string; daysLeft: number; endsOn: string };
  trial_ended: { name: string; business: string };
  license_activated: { name: string; business: string; plan: string; until: string };
  payment_received: { name: string; business: string; plan: string; amount: string; reference: string; until: string };
  password_reset: { name: string; minutes: number };
  staff_invite: { name: string; business: string; role: string; email: string; tempPassword: string; branches: string; by: string; loginUrl: string };
  palista_reminder: { name: string; business: string; balance: string; contact: string };
  admin_alert: { kind: string; message: string };
  support_reply: { name: string; subject: string; body: string; url: string };
  staff_password: { name: string; business: string; email: string; tempPassword: string; by: string; loginUrl: string };
  daily_summary: { name: string; business: string; day: string; sales: string; count: number; average: string; voids: number; payments: { label: string; amount: string }[]; top: { name: string; qty: string; amount: string }[] };
  test: Record<string, never>;
};
export type TemplateName = keyof Templates;

function render<T extends TemplateName>(t: T, d: Templates[T], web: string): { subject: string; html: string; text: string } {
  const p = (s: string) => `<p style="margin:0 0 12px">${s}</p>`;
  switch (t) {
    case "welcome": {
      const x = d as Templates["welcome"];
      return { subject: `Welcome to AsensoPro, ${x.name}`, text: `Your 14-day trial for ${x.business} runs until ${x.trialEnds}. Sign in at ${web}/login`, html: layout(`Welcome, ${x.name}`, p(`${esc(x.business)} is set up on AsensoPro. Your free trial runs until <b>${esc(x.trialEnds)}</b>, and every feature is on until then.`) + p("Start with the checklist on your dashboard: add your products, create a cashier login, then ring up a test sale."), { label: "Open your dashboard", url: `${web}/` }) };
    }
    case "trial_ending": {
      const x = d as Templates["trial_ending"];
      return { subject: `Your AsensoPro trial ends in ${x.daysLeft} day${x.daysLeft === 1 ? "" : "s"}`, text: `The trial for ${x.business} ends on ${x.endsOn}. Choose a plan at ${web}/subscription`, html: layout(`${x.daysLeft} day${x.daysLeft === 1 ? "" : "s"} left on your trial`, p(`The free trial for ${esc(x.business)} ends on <b>${esc(x.endsOn)}</b>. After that, selling pauses until a plan is active. Your products, sales and reports stay saved.`) + p("You can pay online with GCash, Maya, cards or online banking."), { label: "Choose a plan", url: `${web}/subscription` }) };
    }
    case "trial_ended": {
      const x = d as Templates["trial_ended"];
      return { subject: "Your AsensoPro trial has ended", text: `Selling is paused for ${x.business}. Choose a plan at ${web}/subscription`, html: layout("Your trial has ended", p(`Selling is paused for ${esc(x.business)}. Your records are safe and you can still open your reports.`) + p("Pick a plan to start selling again. It activates as soon as the payment goes through."), { label: "Choose a plan", url: `${web}/subscription` }) };
    }
    case "license_activated": {
      const x = d as Templates["license_activated"];
      return { subject: `AsensoPro ${x.plan} is active`, text: `${x.business} is on ${x.plan} until ${x.until}.`, html: layout("Your plan is active", p(`${esc(x.business)} is on <b>${esc(x.plan)}</b> until <b>${esc(x.until)}</b>. Every device can sell again.`), { label: "Open your dashboard", url: `${web}/` }) };
    }
    case "payment_received": {
      const x = d as Templates["payment_received"];
      return { subject: `Payment received: ${x.amount}`, text: `We received ${x.amount} for ${x.plan}. Reference ${x.reference}.`, html: layout("Payment received", p(`We received <b>${esc(x.amount)}</b> from ${esc(x.business)} for <b>${esc(x.plan)}</b>.`) + p(`Reference: ${esc(x.reference)}<br>Active until: ${esc(x.until)}`) + p("This is an acknowledgement of payment, not an official receipt."), { label: "See your subscription", url: `${web}/subscription` }) };
    }
    case "staff_invite": {
      const x = d as Templates["staff_invite"];
      return {
        subject: `Your ${x.business} account on AsensoPro`,
        text: `Hi ${x.name}, ${x.by} made your account at ${x.business}. Role: ${x.role}. Branch: ${x.branches}. Sign in at ${x.loginUrl} (your ${x.business} login page) with ${x.email} and the temporary password ${x.tempPassword}. You will choose your own password after signing in.`,
        html: layout(`Welcome to ${esc(x.business)}`, p(`Hi ${esc(x.name)}, ${esc(x.by)} made your AsensoPro account.`) + p(`Role: <b>${esc(x.role)}</b><br>Branch: <b>${esc(x.branches)}</b>`) + p(`Email: <b>${esc(x.email)}</b><br>Temporary password: <b style="font-family:monospace;font-size:16px">${esc(x.tempPassword)}</b>`) + p(`Always sign in at your ${esc(x.business)} login page: <a href="${esc(x.loginUrl)}">${esc(x.loginUrl.replace(/^https?:\/\//, ""))}</a>. The main AsensoPro login is for owners only.`) + p("After you sign in, you will be asked to choose your own password. On My work you can see your schedule, time record, leave and payslips."), { label: "Open my login page", url: x.loginUrl }),
      };
    }
    case "palista_reminder": {
      const x = d as Templates["palista_reminder"];
      return { subject: `Balance at ${x.business}`, text: `Hi ${x.name}, a reminder from ${x.business}: your balance is ${x.balance}. ${x.contact}`, html: layout(`Your balance at ${esc(x.business)}`, p(`Hi ${esc(x.name)}, a friendly reminder: your balance is <b>${esc(x.balance)}</b>.`) + p(`Questions? Call ${esc(x.business)} at ${esc(x.contact)}.`)) };
    }
    case "admin_alert": {
      const x = d as Templates["admin_alert"];
      return { subject: `AsensoPro alert: ${x.kind}`, text: x.message, html: layout(`Alert: ${esc(x.kind)}`, p(esc(x.message)), { label: "Open the admin console", url: `${web}/provider` }) };
    }
    case "support_reply": {
      const x = d as Templates["support_reply"];
      return {
        subject: `Re: ${x.subject}`,
        text: `Hi ${x.name}, Precodes support replied to your ticket "${x.subject}":\n\n${x.body}\n\nReply at ${x.url}`,
        html: layout(`Reply to "${esc(x.subject)}"`, p(`Hi ${esc(x.name)}, Precodes support replied:`) + `<blockquote style="margin:0 0 16px;padding:12px 16px;border-left:3px solid #FC5E00;background:#F2F4F8;white-space:pre-wrap">${esc(x.body)}</blockquote>`, { label: "Open the ticket", url: x.url }),
      };
    }
    case "staff_password": {
      const x = d as Templates["staff_password"];
      return {
        subject: `Your ${x.business} password was reset`,
        text: `Hi ${x.name}, ${x.by} reset your AsensoPro password. Sign in at ${x.loginUrl} with ${x.email} and the temporary password ${x.tempPassword}, then choose a new one.`,
        html: layout("Your password was reset", p(`Hi ${esc(x.name)}, ${esc(x.by)} reset your password for ${esc(x.business)}. You were signed out on every device.`) + p(`Temporary password: <b style="font-family:monospace;font-size:16px">${esc(x.tempPassword)}</b>`) + p(`Sign in at <a href="${esc(x.loginUrl)}">${esc(x.loginUrl.replace(/^https?:\/\//, ""))}</a> and choose a new password right away. If you did not expect this, tell your manager.`), { label: "Open my login page", url: x.loginUrl }),
      };
    }
    case "password_reset": {
      const x = d as Templates["password_reset"] & { url?: string };
      return { subject: "Reset your AsensoPro password", text: `Open this link within ${x.minutes} minutes: ${x.url}`, html: layout("Reset your password", p(`Hi ${esc(x.name)}, use the button below within ${x.minutes} minutes to choose a new password. If you did not ask for this, ignore this email; your password stays the same.`), { label: "Choose a new password", url: x.url! }) };
    }
    case "daily_summary": {
      const x = d as Templates["daily_summary"];
      const rows = (r: [string, string][]) =>
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;font-size:14px">${r
          .map(([a, b]) => `<tr><td style="padding:4px 0;border-bottom:1px solid #eef1f6">${esc(a)}</td><td align="right" style="padding:4px 0;border-bottom:1px solid #eef1f6;font-weight:bold">${esc(b)}</td></tr>`)
          .join("")}</table>`;
      const body =
        p(`Hi ${esc(x.name)}, here is ${esc(x.business)} on ${esc(x.day)}.`) +
        `<p style="margin:0 0 4px;font-size:30px;font-weight:bold;color:#02205f">${esc(x.sales)}</p>` +
        p(`${x.count} sale${x.count === 1 ? "" : "s"}, ${esc(x.average)} on average${x.voids ? `, ${x.voids} voided` : ""}.`) +
        (x.payments.length ? `<p style="margin:12px 0 4px;font-weight:bold">How customers paid</p>` + rows(x.payments.map((y) => [y.label, y.amount])) : "") +
        (x.top.length ? `<p style="margin:12px 0 4px;font-weight:bold">Best sellers</p>` + rows(x.top.map((y) => [`${y.name} x ${y.qty}`, y.amount])) : "") +
        p(`<span style="font-size:12px;color:#6b7690">Turn this email off in Settings, Daily summary.</span>`);
      return {
        subject: `${x.business}: ${x.sales} on ${x.day}`,
        text: `${x.business} on ${x.day}: ${x.sales} from ${x.count} sales. Best sellers: ${x.top.map((y) => `${y.name} x${y.qty}`).join(", ")}`,
        html: layout(`Yesterday at ${esc(x.business)}`, body, { label: "Open your dashboard", url: `${web}/` }),
      };
    }
    default:
      return { subject: "AsensoPro test email", text: "Brevo is connected.", html: layout("Brevo is connected", p("This test email came from the AsensoPro provider console.")) };
  }
}

export async function emailConfigured(ctx: Ctx): Promise<boolean> {
  return !!(await setting(ctx, "brevo.api_key")) && !!(await setting(ctx, "brevo.sender_email"));
}

/**
 * Sends one email and logs it. Never throws: a failed email must not fail
 * the sign-up or payment that triggered it. Returns the log status.
 */
export async function sendEmail<T extends TemplateName>(
  ctx: Ctx,
  o: { to: string; toName?: string; template: T; data: Templates[T] & { url?: string }; tenantId?: string | null; dedupeKey?: string },
): Promise<"sent" | "failed" | "skipped" | "duplicate"> {
  const id = uuid();
  const log = (status: "sent" | "failed" | "skipped", messageId?: string, error?: string) =>
    stmt(ctx.db, "INSERT INTO email_log (id, tenant_id, to_email, template, dedupe_key, status, provider_message_id, error, created_at) VALUES (?,?,?,?,?,?,?,?,?)", id, o.tenantId ?? null, o.to, o.template, o.dedupeKey ?? null, status, messageId ?? null, error ?? null, nowIso()).run();
  if (o.dedupeKey && (await first(ctx.db, "SELECT id FROM email_log WHERE dedupe_key = ?", o.dedupeKey))) return "duplicate";
  const key = await setting(ctx, "brevo.api_key");
  const sender = await setting(ctx, "brevo.sender_email");
  try {
    // Staff with a PIN only have a placeholder address that cannot receive mail.
    if (/\.invalid$/i.test(o.to)) {
      await log("skipped", undefined, "no real email address");
      return "skipped";
    }
    if (!key || !sender) {
      await log("skipped", undefined, "Brevo is not set up");
      return "skipped";
    }
    const web = (await setting(ctx, "app.web_url")) ?? "https://asensopro.online";
    const m = render(o.template, o.data, web);
    const res = await outbound(ctx)("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: { email: sender, name: (await setting(ctx, "brevo.sender_name")) ?? "AsensoPro" }, replyTo: { email: (await setting(ctx, "notify.email")) ?? sender }, to: [{ email: o.to, name: o.toName ?? o.to }], subject: m.subject, htmlContent: m.html, textContent: m.text, tags: [o.template] }),
    });
    const body = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string };
    if (!res.ok) {
      await log("failed", undefined, `${res.status} ${body.message ?? ""}`.trim());
      return "failed";
    }
    await log("sent", body.messageId);
    return "sent";
  } catch (e) {
    if (isUniqueViolation(e)) return "duplicate";
    try {
      await log("failed", undefined, String((e as Error).message ?? e).slice(0, 300));
    } catch {
      /* logging failed too; the caller still succeeds */
    }
    return "failed";
  }
}

/** Runs the email after the response when the runtime allows it. */
export async function sendLater(ctx: Ctx, p: Promise<unknown>): Promise<void> {
  if (ctx.waitUntil) ctx.waitUntil(p);
  else await p;
}
