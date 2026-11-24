/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { all, nowIso, stmt } from "./db.js";
import { decryptSecret, encryptSecret } from "./crypto.js";
import type { Ctx } from "./context.js";

/**
 * Settings Precodes enters in the provider console. `secret` values are
 * stored encrypted and never returned to the browser; the console only sees
 * whether they are set and their last four characters.
 */
export const SETTINGS = {
  "app.web_url": { label: "Web app URL", secret: false, env: "WEB_URL", example: "https://asensopro.online" },
  "app.api_url": { label: "API URL", secret: false, env: "API_URL", example: "https://asensopro.online" },
  "google.client_id": { label: "Google OAuth client ID", secret: false, env: "GOOGLE_CLIENT_ID", example: "1234.apps.googleusercontent.com" },
  "google.client_secret": { label: "Google OAuth client secret", secret: true, env: "GOOGLE_CLIENT_SECRET", example: "GOCSPX-…" },
  "brevo.api_key": { label: "Brevo API key", secret: true, env: "BREVO_API_KEY", example: "xkeysib-…" },
  "brevo.sender_email": { label: "Sender email", secret: false, env: "BREVO_SENDER_EMAIL", example: "hello@asensopro.online" },
  "brevo.sender_name": { label: "Sender name", secret: false, env: "BREVO_SENDER_NAME", example: "AsensoPro" },
  "hitpay.api_key": { label: "HitPay API key", secret: true, env: "HITPAY_API_KEY", example: "" },
  "hitpay.salt": { label: "HitPay salt", secret: true, env: "HITPAY_SALT", example: "" },
  "hitpay.mode": { label: "HitPay mode", secret: false, env: undefined, example: "sandbox" },
  "notify.email": { label: "Alerts to this email", secret: false, env: undefined, example: "you@precodes.ph" },
  "notify.phone": { label: "Your mobile (for reference on alerts)", secret: false, env: undefined, example: "0915 000 0000" },
  "viber.bot_token": { label: "Viber bot token", secret: true, env: "VIBER_BOT_TOKEN", example: "4f3c…" },
  "viber.receiver_id": { label: "Viber chat connected", secret: false, env: undefined, example: "set by Connect Viber" },
  "viber.connect_code": { label: "Viber connect code", secret: false, env: undefined, example: "set by Connect Viber" },
} as const;
export type SettingKey = keyof typeof SETTINGS;

// Settings change rarely. Each Worker isolate keeps them for 60 seconds so
// a busy hour does not read the same rows from D1 on every request.
let cache: { at: number; values: Map<string, string> } | undefined;
const TTL = 60_000;

export function clearSettingsCache() {
  cache = undefined;
}

export async function loadSettings(ctx: Ctx): Promise<Map<string, string>> {
  if (cache && Date.now() - cache.at < TTL) return cache.values;
  const rows = await all<{ key: string; value: string | null; value_enc: string | null; iv: string | null }>(ctx.db, "SELECT key, value, value_enc, iv FROM platform_settings");
  const values = new Map<string, string>();
  for (const r of rows) {
    if (r.value_enc && r.iv) values.set(r.key, await decryptSecret(r.value_enc, r.iv, ctx.env.CREDENTIALS_KEY));
    else if (r.value) values.set(r.key, r.value);
  }
  cache = { at: Date.now(), values };
  return values;
}

export async function setting(ctx: Ctx, key: SettingKey): Promise<string | undefined> {
  const v = (await loadSettings(ctx)).get(key);
  if (v) return v;
  const envName = SETTINGS[key].env as keyof Ctx["env"] | undefined;
  const fromEnv = envName ? (ctx.env[envName] as string | undefined) : undefined;
  return fromEnv || undefined;
}

export async function saveSetting(ctx: Ctx, key: SettingKey, value: string | null, userId: string) {
  const now = nowIso();
  if (value === null || value === "") {
    await stmt(ctx.db, "DELETE FROM platform_settings WHERE key = ?", key).run();
  } else if (SETTINGS[key].secret) {
    const { ciphertext, iv } = await encryptSecret(value, ctx.env.CREDENTIALS_KEY);
    await stmt(ctx.db, "INSERT INTO platform_settings (key, value, value_enc, iv, updated_by, updated_at) VALUES (?, NULL, ?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = NULL, value_enc = excluded.value_enc, iv = excluded.iv, updated_by = excluded.updated_by, updated_at = excluded.updated_at", key, ciphertext, iv, userId, now).run();
  } else {
    await stmt(ctx.db, "INSERT INTO platform_settings (key, value, value_enc, iv, updated_by, updated_at) VALUES (?, ?, NULL, NULL, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, value_enc = NULL, iv = NULL, updated_by = excluded.updated_by, updated_at = excluded.updated_at", key, value, userId, now).run();
  }
  clearSettingsCache();
}

export const outbound = (ctx: Ctx): typeof fetch => ctx.env.OUTBOUND_FETCH ?? fetch;
