/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { first, nowIso, stmt, uuid } from "../db.js";
import { badRequest, conflict, forbidden, json, readJson, unauthorized, v, type Router } from "../http.js";
import { b64, hashPassword, hmacHex, randomToken, sha256Hex, timingSafeEqual, unb64 } from "../crypto.js";
import { auditStmt, type Ctx } from "../context.js";
import { outbound, setting } from "../settings.js";
import { checkLoginPlace } from "./business-link.js";
import { sendEmail, sendLater } from "../email.js";
import { issueSession } from "./auth.js";

/** Short signed tokens (state for Google, sign-up hand-off). No table, so no D1 writes. */
async function sign(ctx: Ctx, payload: Record<string, unknown>): Promise<string> {
  const body = b64(new TextEncoder().encode(JSON.stringify(payload))).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  return `${body}.${await hmacHex(ctx.env.JWT_SECRET, `asensopro:${body}`)}`;
}
export async function verifySigned<T extends { exp: number }>(ctx: Ctx, token: string): Promise<T | null> {
  const [body, mac] = token.split(".");
  if (!body || !mac || !timingSafeEqual(await hmacHex(ctx.env.JWT_SECRET, `asensopro:${body}`), mac)) return null;
  try {
    const pad = body.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((body.length + 3) % 4);
    const data = JSON.parse(new TextDecoder().decode(unb64(pad))) as T;
    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

export interface GoogleSignup {
  email: string;
  name: string;
  sub: string;
  exp: number;
}

async function googleRedirectUri(ctx: Ctx) {
  const web = (await setting(ctx, "app.web_url")) ?? "http://localhost:3000";
  return `${web.replace(/\/+$/, "")}/api/auth/google/callback`;
}

const RESET_MINUTES = 30;

export function registerAccountRoutes(r: Router<Ctx>) {
  /** What the login page needs to show: Google button on or off. Cached at the edge for 5 minutes. */
  r.get("/api/v1/auth/options", async (_req, ctx) => {
    return json({ google: !!(await setting(ctx, "google.client_id")) && !!(await setting(ctx, "google.client_secret")) }, 200, { "cache-control": "public, max-age=300" });
  });

  /** Step 1: the web app sends the browser to the URL this returns. */
  r.get("/api/v1/auth/google/url", async (req, ctx) => {
    const clientId = await setting(ctx, "google.client_id");
    if (!clientId) throw badRequest("Google sign-in is not set up");
    const q0 = new URL(req.url).searchParams;
    const next = q0.get("next") ?? "/";
    const business = (q0.get("business") ?? "").toLowerCase().slice(0, 60) || undefined;
    const state = await sign(ctx, { n: randomToken(12), next: next.startsWith("/") && !next.startsWith("//") ? next : "/", business, exp: Date.now() + 10 * 60_000 });
    const q = new URLSearchParams({ client_id: clientId, redirect_uri: await googleRedirectUri(ctx), response_type: "code", scope: "openid email profile", state, prompt: "select_account" });
    return json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${q}` });
  });

  /**
   * Step 2: the web app's callback hands over Google's code. Signs in an
   * existing business user, or returns a sign-up token so the sign-up form
   * can finish without a password.
   */
  r.post("/api/v1/auth/google", async (req, ctx) => {
    const b = await readJson(req);
    const state = await verifySigned<{ next: string; business?: string; exp: number }>(ctx, v.str(b, "state", { max: 600 }));
    if (!state) throw unauthorized("sign-in link expired; try again");
    const clientId = await setting(ctx, "google.client_id");
    const secret = await setting(ctx, "google.client_secret");
    if (!clientId || !secret) throw badRequest("Google sign-in is not set up");
    const tok = await outbound(ctx)("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code: v.str(b, "code", { max: 2000 }), client_id: clientId, client_secret: secret, redirect_uri: await googleRedirectUri(ctx), grant_type: "authorization_code" }).toString(),
    });
    const t = (await tok.json().catch(() => ({}))) as { id_token?: string; error_description?: string };
    if (!tok.ok || !t.id_token) throw unauthorized(`Google did not accept the sign-in${t.error_description ? `: ${t.error_description}` : ""}`);
    // The ID token came straight from Google's token endpoint over TLS, so its claims can be read without a separate signature check (OpenID Connect Core 3.1.3.7).
    const part = t.id_token.split(".")[1] ?? "";
    const claims = JSON.parse(new TextDecoder().decode(unb64(part.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((part.length + 3) % 4)))) as { iss: string; aud: string; sub: string; email?: string; email_verified?: boolean; name?: string; exp: number };
    if (!["https://accounts.google.com", "accounts.google.com"].includes(claims.iss) || claims.aud !== clientId || claims.exp * 1000 < Date.now()) throw unauthorized("Google sign-in could not be verified");
    if (!claims.email || !claims.email_verified) throw unauthorized("your Google account email is not verified");
    const email = claims.email.toLowerCase();

    const user = await first<{ id: string; tenant_id: string | null; status: string; google_sub: string | null }>(ctx.db, "SELECT id, tenant_id, status, google_sub FROM users WHERE google_sub = ? OR email = ? ORDER BY (google_sub = ?) DESC LIMIT 1", claims.sub, email, claims.sub);
    if (!user) {
      return json({ signupToken: await sign(ctx, { email, name: claims.name ?? email.split("@")[0], sub: claims.sub, exp: Date.now() + 30 * 60_000 }), email, name: claims.name ?? "" });
    }
    if (!user.tenant_id) throw forbidden("Precodes staff sign in with email, password and authenticator code");
    if (user.status !== "active") throw unauthorized("account is disabled");
    await checkLoginPlace(ctx, user, state.business ?? null);
    if (user.google_sub && user.google_sub !== claims.sub) throw conflict("this email is linked to a different Google account");
    if (!user.google_sub) {
      await ctx.db.batch([
        stmt(ctx.db, "UPDATE users SET google_sub = ?, updated_at = ? WHERE id = ?", claims.sub, nowIso(), user.id),
        auditStmt(ctx, "auth.google_linked", { tenantId: user.tenant_id, type: "user", id: user.id, actorType: "user" }),
      ]);
    }
    return json({ ...(await issueSession(ctx, user.id, user.tenant_id)), next: state.next });
  });

  /** Always answers the same way, so it cannot be used to find out which emails have accounts. */
  r.post("/api/v1/auth/password/forgot", async (req, ctx) => {
    const email = v.email(await readJson(req), "email");
    const user = await first<{ id: string; full_name: string; tenant_id: string | null; status: string }>(ctx.db, "SELECT id, full_name, tenant_id, status FROM users WHERE email = ?", email);
    if (user && user.status === "active") {
      const token = randomToken(32);
      const now = nowIso();
      await stmt(ctx.db, "INSERT INTO password_resets (token_hash, user_id, expires_at, created_at) VALUES (?,?,?,?)", await sha256Hex(token), user.id, new Date(Date.now() + RESET_MINUTES * 60_000).toISOString(), now).run();
      const web = (await setting(ctx, "app.web_url")) ?? "https://app.asensopro.com";
      await sendLater(ctx, sendEmail(ctx, { to: email, toName: user.full_name, tenantId: user.tenant_id, template: "password_reset", data: { name: user.full_name, minutes: RESET_MINUTES, url: `${web}/reset?token=${token}` } }));
    }
    return json({ ok: true });
  });

  r.post("/api/v1/auth/password/reset", async (req, ctx) => {
    const b = await readJson(req);
    const hash = await sha256Hex(v.str(b, "token", { max: 200 }));
    const password = v.str(b, "password", { min: 8, max: 200 });
    const row = await first<{ user_id: string; expires_at: string; used_at: string | null }>(ctx.db, "SELECT user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?", hash);
    if (!row || row.used_at || Date.parse(row.expires_at) < Date.now()) throw badRequest("this reset link has expired or was already used; ask for a new one");
    const now = nowIso();
    const res = await ctx.db.batch([
      stmt(ctx.db, "UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL", now, hash),
      stmt(ctx.db, "UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?", await hashPassword(password), now, row.user_id),
      // A reset signs out every session, in case the old password leaked.
      stmt(ctx.db, "UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL", now, row.user_id),
      auditStmt(ctx, "auth.password_reset", { type: "user", id: row.user_id, actorType: "user" }),
    ]);
    if ((res[0].meta.changes ?? 0) === 0) throw badRequest("this reset link was already used");
    return json({ ok: true });
  });
}

export { uuid };
