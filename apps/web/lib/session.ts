/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import "server-only";
import { cookies } from "next/headers";
import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Tokens never reach browser JavaScript. The Next.js server keeps them in
 * httpOnly cookies and forwards requests to the API with the bearer token
 * (see app/api/proxy). A stolen XSS payload cannot read them.
 */
export const ACCESS_COOKIE = "pc_access";
export const REFRESH_COOKIE = "pc_refresh";

export const API_URL = (process.env.API_URL ?? "http://127.0.0.1:8787").replace(/\/+$/, "");

const secure = process.env.NODE_ENV === "production";

/** Last business login page used on this browser. Not a secret: only the link name. */
export const BUSINESS_COOKIE = "ap_biz";

/**
 * Extracts the real client IP for rate limiting and audit logs.
 * In production on Cloudflare, `cf-connecting-ip` is set at the edge and cannot be
 * spoofed by client `X-Forwarded-For` headers.
 */
export function clientIp(req: Request): string {
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  if (!secure) {
    return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
  }
  return "unknown";
}

function reportBffSecurityEvent(
  req: Request,
  kind: "csrf_blocked" | "payload_oversized",
  summary: string,
  detail?: Record<string, unknown>,
) {
  const ip = clientIp(req);
  const path = new URL(req.url).pathname;
  void apiFetch("/api/v1/internal/security-event", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": ip },
    body: JSON.stringify({
      kind,
      severity: kind === "csrf_blocked" ? "high" : "medium",
      ip,
      method: req.method,
      path,
      summary,
      detail,
    }),
    cache: "no-store",
  }).catch(() => undefined);
}

/**
 * Blocks cross-site state-changing requests (CSRF) against cookie-authenticated
 * Next.js route handlers using Fetch Metadata (`Sec-Fetch-Site`) and `Origin` host matching.
 */
export function verifyCsrf(req: Request): Response | null {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return null;
  const len = Number(req.headers.get("content-length") ?? "0");
  const path = new URL(req.url).pathname;
  const maxBytes = path.startsWith("/api/auth/") ? 32 * 1024 : 6 * 1024 * 1024;
  if (Number.isFinite(len) && len > maxBytes) {
    reportBffSecurityEvent(req, "payload_oversized", `BFF blocked oversized request (${Math.round(len / 1024)} KB) on ${path}`, { contentLength: len });
    return Response.json({ error: { code: "payload_too_large", message: "request body too large" } }, { status: 413 });
  }
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") {
    reportBffSecurityEvent(req, "csrf_blocked", `Blocked cross-site ${req.method} request to ${path} (Sec-Fetch-Site: cross-site)`, { origin: req.headers.get("origin") });
    return Response.json({ error: { code: "csrf_blocked", message: "cross-site request blocked" } }, { status: 403 });
  }
  const origin = req.headers.get("origin");
  if (origin) {
    const expectedHost = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(",")[0]?.trim().toLowerCase();
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (expectedHost && originHost !== expectedHost) {
        reportBffSecurityEvent(req, "csrf_blocked", `Blocked cross-origin ${req.method} request from ${originHost} to ${path}`, { origin, expectedHost });
        return Response.json({ error: { code: "csrf_blocked", message: "origin mismatch" } }, { status: 403 });
      }
    } catch {
      reportBffSecurityEvent(req, "csrf_blocked", `Blocked malformed Origin header on ${req.method} ${path}`, { origin });
      return Response.json({ error: { code: "csrf_blocked", message: "invalid origin" } }, { status: 403 });
    }
  }
  return null;
}

/**
 * Calls the Precodes API via Cloudflare Service Binding (`env.API`) when running
 * on Cloudflare Workers, or via HTTP `API_URL` during local Next.js development.
 */
export async function apiFetch(path: string, init?: RequestInit & { next?: { revalidate?: number } }): Promise<Response> {
  if (process.env.NODE_ENV === "production") {
    try {
      const { env } = await getCloudflareContext({ async: true });
      const binding = (env as { API?: { fetch(req: Request): Promise<Response> } } | undefined)?.API;
      if (binding) {
        const { next: _next, ...rest } = init ?? {};
        return binding.fetch(new Request(`https://api.internal${path}`, rest));
      }
    } catch {
      // Fall back to HTTP fetch against API_URL when outside Cloudflare runtime.
    }
  }
  return fetch(`${API_URL}${path}`, init);
}

export async function setTokens(t: { accessToken: string; refreshToken: string; expiresIn: number }) {
  const jar = await cookies();
  jar.set(ACCESS_COOKIE, t.accessToken, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: t.expiresIn });
  jar.set(REFRESH_COOKIE, t.refreshToken, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 30 * 86400 });
}

export async function clearTokens() {
  const jar = await cookies();
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
}

/** Uses the refresh cookie once. Refresh tokens are single-use, so the new pair is stored immediately. */
export async function refreshTokens(ip = "unknown"): Promise<string | null> {
  const jar = await cookies();
  const refresh = jar.get(REFRESH_COOKIE)?.value;
  if (!refresh) return null;
  const res = await apiFetch("/api/v1/auth/refresh", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": ip },
    body: JSON.stringify({ refreshToken: refresh }),
    cache: "no-store",
  });
  if (!res.ok) {
    await clearTokens();
    return null;
  }
  const t = await res.json();
  await setTokens(t);
  return t.accessToken as string;
}
