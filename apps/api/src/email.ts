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

/** "2026-12-06" or an ISO time becomes "December 6, 2026"; anything else is left as written. */
export function prettyDate(s: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return s;
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${months[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

/** The business an email speaks for, when it goes to its staff or customers. */
export interface EmailBrand {
  name: string;
  primary?: string;
  /** A normal https image address (mail apps block data: images). */
  logoUrl?: string;
}

const NAVY = "#02205F";
const ORANGE = "#FC5E00";
const safeColor = (c: string | undefined, fallback: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback);

/**
 * One layout for every email: a header (AsensoPro, or the business's name in
 * its own color with "Powered by AsensoPro"), a title, the message, one clear
 * button with the link written out below it for clients that hide buttons,
 * and a footer that says why the person got it. Flat colors, 600 px wide,
 * readable on phones; tables because email clients need them.
 */
function layout(o: { web: string; preheader: string; title: string; body: string; cta?: { label: string; url: string }; brand?: EmailBrand; reason: string }) {
  const accent = o.brand ? safeColor(o.brand.primary, NAVY) : NAVY;
  const header = o.brand
    ? `<tr><td style="background:${accent};padding:22px 32px;border-radius:16px 16px 0 0">
         <table role="presentation" cellpadding="0" cellspacing="0"><tr>
           ${o.brand.logoUrl ? `<td style="padding-right:14px"><img src="${esc(o.brand.logoUrl)}" width="48" height="48" alt="" style="display:block;width:48px;height:48px;border-radius:10px;background:#ffffff;object-fit:contain"></td>` : ""}
           <td><div style="font-size:22px;font-weight:bold;color:#ffffff;line-height:1.2">${esc(o.brand.name)}</div>
           <div style="font-size:12px;color:#ffffff;opacity:0.75;padding-top:4px">Powered by AsensoPro</div></td>
         </tr></table>
       </td></tr>`
    : `<tr><td style="background:${NAVY};padding:20px 32px;border-radius:16px 16px 0 0">
         <div style="font-size:24px;font-weight:bold;color:#ffffff;letter-spacing:-0.3px">Asenso<span style="color:${ORANGE}">Pro</span></div>
       </td></tr>`;
  const button = o.cta
    ? `<tr><td style="padding:8px 32px 4px">
         <a href="${esc(o.cta.url)}" style="display:inline-block;background:${o.brand ? accent : ORANGE};color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 24px;border-radius:10px">${esc(o.cta.label)}</a>
       </td></tr>
       <tr><td style="padding:8px 32px 0;font-size:12px;color:#6b7690">Button not working? Open this link: <a href="${esc(o.cta.url)}" style="color:#6b7690;word-break:break-all">${esc(o.cta.url.replace(/^https?:\/\//, "").replace(/\?next=.*$/, ""))}</a></td></tr>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(o.title)}</title></head>
<body style="margin:0;padding:0;background:#f2f4f8;font-family:Arial,Helvetica,sans-serif;color:${NAVY}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f8"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:16px;border:1px solid #d5dbe6">
${header}
<tr><td style="padding:28px 32px 4px;font-size:22px;font-weight:bold;line-height:1.3;color:${NAVY}">${esc(o.title)}</td></tr>
<tr><td style="padding:12px 32px 8px;font-size:16px;line-height:1.6;color:#33415c">${o.body}</td></tr>
${button}
<tr><td style="padding:28px 32px 26px"><div style="border-top:1px solid #e6e9f0;padding-top:16px;font-size:12px;line-height:1.6;color:#6b7690">${o.reason}</div></td></tr>
</table>
<div style="padding:14px 12px 0;font-size:11px;color:#8a93a8">AsensoPro by Precodes IT Solutions · <a href="${esc(o.web)}" style="color:#8a93a8">${esc(o.web.replace(/^https?:\/\//, ""))}</a></div>
</td></tr></table></body></html>`;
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

/** Emails that go to a business's own staff or customers carry that business's name and color. */
const BUSINESS_BRANDED: ReadonlySet<TemplateName> = new Set(["staff_invite", "staff_password", "palista_reminder", "daily_summary"]);
export const isBusinessBranded = (t: TemplateName) => BUSINESS_BRANDED.has(t);

export function render<T extends TemplateName>(t: T, d: Templates[T], web: string, brand?: EmailBrand): { subject: string; html: string; text: string } {
  const p = (s: string) => `<p style="margin:0 0 14px">${s}</p>`;
  const b = (s: string) => `<b style="color:${NAVY}">${esc(s)}</b>`;
  // Signed-out people land on the website at "/", so every app link goes through sign-in.
  const app = (path: string) => `${web}/login?next=${encodeURIComponent(path)}`;
  const box = (rows: [string, string][]) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 16px;background:#f5f7fb;border-radius:12px">${rows
      .map(([k, v]) => `<tr><td style="padding:10px 16px;font-size:14px;color:#6b7690">${esc(k)}</td><td align="right" style="padding:10px 16px;font-size:15px;font-weight:bold;color:${NAVY}">${v}</td></tr>`)
      .join("")}</table>`;
  const ownerReason = (business: string) => `You get this email because you own ${esc(business)} on AsensoPro.`;

  switch (t) {
    case "welcome": {
      const x = d as Templates["welcome"];
      const until = prettyDate(x.trialEnds);
      return {
        subject: `Welcome to AsensoPro, ${x.name}`,
        text: `Hi ${x.name}, ${x.business} is ready on AsensoPro. Your free trial runs until ${until}. Next: add your products, add your staff with a PIN, and connect your tablet or computer. Sign in: ${app("/")}`,
        html: layout({
          web, preheader: `Your free trial runs until ${until}. Three quick steps to your first sale.`, title: `Welcome, ${x.name}`,
          body: p(`${b(x.business)} is ready. Your free trial runs until ${b(until)}, and every feature is on until then.`) +
            p("Three steps to your first sale:") +
            `<ol style="margin:0 0 14px;padding-left:20px"><li style="margin-bottom:6px">Add what you sell and the price.</li><li style="margin-bottom:6px">Add your staff with a name and a 6-digit PIN.</li><li>Install the app on your tablet or computer and connect it.</li></ol>` +
            p("The list on your dashboard ticks each step for you."),
          cta: { label: "Go to my dashboard", url: app("/") }, reason: ownerReason(x.business),
        }),
      };
    }
    case "trial_ending": {
      const x = d as Templates["trial_ending"];
      const days = `${x.daysLeft} day${x.daysLeft === 1 ? "" : "s"}`;
      const on = prettyDate(x.endsOn);
      return {
        subject: `${days} left on your AsensoPro trial`,
        text: `Hi ${x.name}, the free trial for ${x.business} ends on ${on}. After that, selling stops until you choose a plan. Your products, sales and reports stay saved. Choose a plan: ${app("/subscription")}`,
        html: layout({
          web, preheader: `Your trial ends on ${on}. Your records stay saved.`, title: `${days} left on your trial`,
          body: p(`Hi ${esc(x.name)}, the free trial for ${b(x.business)} ends on ${b(on)}.`) +
            p("After that, your devices stop taking sales until you choose a plan. Nothing is deleted: your products, sales and reports stay saved.") +
            p("You can pay online with GCash, Maya, a card or online banking."),
          cta: { label: "Choose a plan", url: app("/subscription") }, reason: ownerReason(x.business),
        }),
      };
    }
    case "trial_ended": {
      const x = d as Templates["trial_ended"];
      return {
        subject: "Your AsensoPro trial has ended",
        text: `Hi ${x.name}, the free trial for ${x.business} has ended, so selling is stopped. Your records are safe. Choose a plan to sell again: ${app("/subscription")}`,
        html: layout({
          web, preheader: "Selling is stopped. Your records are safe.", title: "Your free trial has ended",
          body: p(`Hi ${esc(x.name)}, selling is stopped for ${b(x.business)}. Your products, sales and reports are safe, and you can still open them.`) +
            p("Choose a plan to start selling again. It turns on as soon as your payment goes through."),
          cta: { label: "Choose a plan", url: app("/subscription") }, reason: ownerReason(x.business),
        }),
      };
    }
    case "license_activated": {
      const x = d as Templates["license_activated"];
      const until = prettyDate(x.until);
      return {
        subject: `Your ${x.plan} plan is on`,
        text: `Hi ${x.name}, ${x.business} is on the ${x.plan} plan until ${until}. Every device can sell.`,
        html: layout({
          web, preheader: `${x.plan} plan until ${until}.`, title: "Your plan is on",
          body: p(`Hi ${esc(x.name)}, every device of ${b(x.business)} can sell.`) + box([["Plan", esc(x.plan)], ["Good until", esc(until)]]),
          cta: { label: "Go to my dashboard", url: app("/") }, reason: ownerReason(x.business),
        }),
      };
    }
    case "payment_received": {
      const x = d as Templates["payment_received"];
      const until = prettyDate(x.until);
      return {
        subject: `We received your payment of ${x.amount}`,
        text: `Hi ${x.name}, we received ${x.amount} from ${x.business} for the ${x.plan} plan. Reference ${x.reference}. Good until ${until}. This confirms your payment; it is not an official receipt.`,
        html: layout({
          web, preheader: `${x.amount} for the ${x.plan} plan. Thank you.`, title: "Payment received. Thank you!",
          body: p(`Hi ${esc(x.name)}, here are the details of your payment for ${b(x.business)}.`) +
            box([["Amount", esc(x.amount)], ["Plan", esc(x.plan)], ["Good until", esc(until)], ["Reference", esc(x.reference)]]) +
            p(`<span style="font-size:13px;color:#6b7690">This confirms we received your payment. It is not an official receipt.</span>`),
          cta: { label: "See my plan", url: app("/subscription") }, reason: ownerReason(x.business),
        }),
      };
    }
    case "staff_invite": {
      const x = d as Templates["staff_invite"];
      return {
        subject: `${x.business}: your sign-in details`,
        text: `Hi ${x.name}, ${x.by} added you to ${x.business} as ${x.role} (${x.branches}). Sign in at ${x.loginUrl} with ${x.email} and the temporary password ${x.tempPassword}. You will choose your own password after signing in.`,
        html: layout({
          web, brand, preheader: `${x.by} added you as ${x.role}. Here is how to sign in.`, title: `Welcome to the team, ${x.name}`,
          body: p(`${esc(x.by)} added you to ${b(x.business)}.`) +
            box([["Your job", esc(x.role)], ["Branch", esc(x.branches)], ["Email", esc(x.email)], ["Temporary password", `<span style="font-family:Consolas,monospace;font-size:17px;letter-spacing:1px">${esc(x.tempPassword)}</span>`]]) +
            p("Sign in with the button below. You will then choose your own password.") +
            p(`<span style="font-size:13px;color:#6b7690">On the shop's tablet or computer you sign in with your PIN, not this password. Ask ${esc(x.by)} for it.</span>`),
          cta: { label: `Sign in to ${x.business}`, url: x.loginUrl }, reason: `You get this email because ${esc(x.by)} added you to ${esc(x.business)}. If this is a mistake, you can ignore it.`,
        }),
      };
    }
    case "staff_password": {
      const x = d as Templates["staff_password"];
      return {
        subject: `${x.business}: your password was reset`,
        text: `Hi ${x.name}, ${x.by} reset your password for ${x.business}. Sign in at ${x.loginUrl} with ${x.email} and the temporary password ${x.tempPassword}, then choose a new one.`,
        html: layout({
          web, brand, preheader: "Sign in with the temporary password, then choose a new one.", title: "Your password was reset",
          body: p(`Hi ${esc(x.name)}, ${esc(x.by)} reset your password for ${b(x.business)}. You were signed out everywhere.`) +
            box([["Email", esc(x.email)], ["Temporary password", `<span style="font-family:Consolas,monospace;font-size:17px;letter-spacing:1px">${esc(x.tempPassword)}</span>`]]) +
            p("Sign in and choose a new password right away. If you did not expect this, tell your manager."),
          cta: { label: "Sign in", url: x.loginUrl }, reason: `You get this email because you work at ${esc(x.business)}.`,
        }),
      };
    }
    case "password_reset": {
      const x = d as Templates["password_reset"] & { url?: string };
      return {
        subject: "Reset your AsensoPro password",
        text: `Hi ${x.name}, open this link within ${x.minutes} minutes to choose a new password: ${x.url}. If you did not ask for this, ignore this email.`,
        html: layout({
          web, preheader: `The link works for ${x.minutes} minutes.`, title: "Choose a new password",
          body: p(`Hi ${esc(x.name)}, someone asked to reset your password. If it was you, press the button within ${b(`${x.minutes} minutes`)}.`) +
            p("If it was not you, ignore this email. Your password stays the same."),
          cta: { label: "Choose a new password", url: x.url! }, reason: "You get this email because a password reset was asked for your AsensoPro account.",
        }),
      };
    }
    case "palista_reminder": {
      const x = d as Templates["palista_reminder"];
      return {
        subject: `${x.business}: your balance is ${x.balance}`,
        text: `Hi ${x.name}, a friendly reminder from ${x.business}: your balance is ${x.balance}.${x.contact ? ` Questions? Call ${x.contact}.` : ""}`,
        html: layout({
          web, brand, preheader: `A friendly reminder from ${x.business}.`, title: `Hi ${x.name}, a friendly reminder`,
          body: p(`Your balance at ${b(x.business)}:`) + `<p style="margin:0 0 14px;font-size:30px;font-weight:bold;color:${NAVY}">${esc(x.balance)}</p>` +
            p("You can pay at the store on your next visit.") + (x.contact ? p(`Questions? Call or text ${b(x.contact)}.`) : ""),
          reason: `You get this email because you have a balance at ${esc(x.business)}.`,
        }),
      };
    }
    case "admin_alert": {
      const x = d as Templates["admin_alert"];
      return {
        subject: `AsensoPro: ${x.kind}`,
        text: x.message,
        html: layout({ web, preheader: x.message.slice(0, 90), title: x.kind.charAt(0).toUpperCase() + x.kind.slice(1), body: p(esc(x.message)), cta: { label: "Open the admin console", url: app("/provider") }, reason: "You get this email because it is set as the alerts email in the AsensoPro admin console." }),
      };
    }
    case "support_reply": {
      const x = d as Templates["support_reply"];
      return {
        subject: `Re: ${x.subject}`,
        text: `Hi ${x.name}, AsensoPro support replied to "${x.subject}":\n\n${x.body}\n\nReply here: ${x.url}`,
        html: layout({
          web, preheader: x.body.slice(0, 90), title: `We replied to "${x.subject}"`,
          body: p(`Hi ${esc(x.name)}, here is our reply:`) + `<div style="margin:0 0 16px;padding:14px 16px;border-left:4px solid ${ORANGE};background:#f5f7fb;border-radius:0 10px 10px 0;white-space:pre-wrap">${esc(x.body)}</div>`,
          cta: { label: "Reply or see the ticket", url: x.url }, reason: "You get this email because you asked AsensoPro support for help.",
        }),
      };
    }
    case "daily_summary": {
      const x = d as Templates["daily_summary"];
      const day = prettyDate(x.day);
      const rows = (r: [string, string][]) => box(r.map(([k, v]) => [k, esc(v)]));
      const body =
        p(`Hi ${esc(x.name)}, here is ${b(x.business)} on ${esc(day)}.`) +
        `<p style="margin:0 0 4px;font-size:13px;color:#6b7690">Total sales</p><p style="margin:0 0 6px;font-size:32px;font-weight:bold;color:${NAVY}">${esc(x.sales)}</p>` +
        p(`${x.count} sale${x.count === 1 ? "" : "s"}, ${esc(x.average)} each on average${x.voids ? `, ${x.voids} cancelled` : ""}.`) +
        (x.payments.length ? `<p style="margin:8px 0 4px;font-weight:bold">How customers paid</p>` + rows(x.payments.map((y) => [y.label, y.amount])) : "") +
        (x.top.length ? `<p style="margin:8px 0 4px;font-weight:bold">Best sellers</p>` + rows(x.top.map((y) => [`${y.name} × ${y.qty}`, y.amount])) : "");
      return {
        subject: `${x.business}: ${x.sales} on ${day}`,
        text: `${x.business} on ${day}: ${x.sales} from ${x.count} sales. Best sellers: ${x.top.map((y) => `${y.name} x${y.qty}`).join(", ")}`,
        html: layout({ web, brand, preheader: `${x.sales} from ${x.count} sales.`, title: `Your sales yesterday`, body, cta: { label: "See full reports", url: app("/reports") }, reason: `You get this email because the daily summary is on for ${esc(x.business)}. Turn it off in Settings, Daily summary.` }),
      };
    }
    default:
      return {
        subject: "AsensoPro test email",
        text: "Email is working. This test came from the AsensoPro admin console.",
        html: layout({ web, preheader: "Email is working.", title: "Email is working", body: p("This test came from the AsensoPro admin console. Emails to business owners, staff and customers will look like this."), cta: { label: "Open the admin console", url: app("/provider/settings") }, reason: "You get this email because you pressed Send test email." }),
      };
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
    const web = ((await setting(ctx, "app.web_url")) ?? "https://asensopro.online").replace(/\/+$/, "");
    // Emails to a business's staff and customers speak in the business's name and color.
    let brand: EmailBrand | undefined;
    if (o.tenantId && isBusinessBranded(o.template)) {
      const biz = await first<{ name: string; brand: string | null; slug: string | null }>(ctx.db, "SELECT name, brand, slug FROM businesses WHERE tenant_id = ?", o.tenantId);
      if (biz) {
        let custom: { displayName?: string; primary?: string; logo?: string } = {};
        try { custom = biz.brand ? JSON.parse(biz.brand) : {}; } catch { /* keep the plain name */ }
        brand = { name: custom.displayName || biz.name, primary: custom.primary, logoUrl: custom.logo && biz.slug ? `${web}/api/v1/public/business/${biz.slug}/logo` : undefined };
      }
    }
    const m = render(o.template, o.data, web, brand);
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
