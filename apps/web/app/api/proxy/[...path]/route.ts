/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { cookies } from "next/headers";
import { ACCESS_COOKIE, apiFetch, clientIp, refreshTokens, verifyCsrf } from "@/lib/session";

/**
 * Forwards /api/proxy/<path> to <API_URL>/api/v1/<path> with the session's
 * bearer token. Retries once after refreshing an expired access token.
 * Only /api/v1 paths are reachable; the browser cannot aim this at other hosts.
 */
async function forward(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const bad = verifyCsrf(req);
  if (bad) return bad;
  const { path } = await ctx.params;
  if (path.some((p) => p === ".." || p.includes("/"))) return new Response("bad path", { status: 400 });
  const url = new URL(req.url);
  const target = `/api/v1/${path.map(encodeURIComponent).join("/")}${url.search}`;
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer();
  const ip = clientIp(req);

  const send = (token?: string) =>
    apiFetch(target, {
      method: req.method,
      headers: {
        "content-type": req.headers.get("content-type") ?? "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        "cf-connecting-ip": ip,
      },
      body,
      cache: "no-store",
    });

  let token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) token = (await refreshTokens(ip)) ?? undefined;
  let res = await send(token);
  if (res.status === 401) {
    const fresh = await refreshTokens(ip);
    if (fresh) res = await send(fresh);
  }
  const headers = new Headers();
  for (const h of ["content-type", "content-disposition", "x-sha256", "cache-control", "content-security-policy", "x-content-type-options"]) {
    const v = res.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(res.body, { status: res.status, headers });
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };
