/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Alerts to the Precodes admin: new demo request, new sign-up, new ticket,
 * storage running low. Sent by email (Brevo) and by Viber when a Viber bot
 * is connected. Viber bots can only message people who messaged the bot
 * first, so the admin connects once from the provider settings page.
 */
import { stmt, uuid, nowIso } from "./db.js";
import type { Ctx } from "./context.js";
import { emailConfigured, sendEmail } from "./email.js";
import { outbound, setting } from "./settings.js";

export async function viberSend(ctx: Ctx, receiver: string, text: string): Promise<boolean> {
  const token = await setting(ctx, "viber.bot_token");
  if (!token) return false;
  const res = await outbound(ctx)("https://chatapi.viber.com/pa/send_message", {
    method: "POST",
    headers: { "content-type": "application/json", "X-Viber-Auth-Token": token },
    body: JSON.stringify({ receiver, type: "text", text: text.slice(0, 7000), sender: { name: "AsensoPro" } }),
  });
  const j = (await res.json().catch(() => ({}))) as { status?: number };
  return res.ok && j.status === 0;
}

export async function notifyAdmin(ctx: Ctx, kind: string, message: string): Promise<string[]> {
  const channels: string[] = [];
  try {
    const receiver = await setting(ctx, "viber.receiver_id");
    if (receiver && (await viberSend(ctx, receiver, `AsensoPro: ${message}`))) channels.push("viber");
    const to = await setting(ctx, "notify.email");
    if (to && (await emailConfigured(ctx))) {
      const r = await sendEmail(ctx, { to, template: "admin_alert", data: { kind, message } });
      if (r === "sent") channels.push("email");
    }
  } catch {
    // An alert must never break the request that caused it.
  }
  await stmt(ctx.db, "INSERT INTO admin_alerts (id, kind, message, channels, created_at) VALUES (?,?,?,?,?)", uuid(), kind, message, channels.join(",") || "none", nowIso()).run().catch(() => undefined);
  return channels;
}
