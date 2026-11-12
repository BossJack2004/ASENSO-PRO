/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { NextResponse } from "next/server";
import { apiFetch, BUSINESS_COOKIE, clientIp, setTokens, verifyCsrf } from "@/lib/session";

/** Signs in through the API and stores tokens as httpOnly cookies. */
export async function POST(req: Request) {
  const bad = verifyCsrf(req);
  if (bad) return bad;
  const body = await req.json().catch(() => ({}));
  const res = await apiFetch("/api/v1/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": clientIp(req) },
    body: JSON.stringify({ email: body.email, password: body.password, totpCode: body.totpCode || undefined, business: typeof body.business === "string" ? body.business : undefined }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return NextResponse.json(data, { status: res.status });
  await setTokens(data);
  const out = NextResponse.json({ ok: true, mustEnroll2fa: !!data.mustEnroll2fa });
  // Remembered so signing out, or an expired session, comes back to the same business login page.
  if (typeof body.business === "string" && /^[a-z0-9-]{3,40}$/.test(body.business)) {
    out.cookies.set(BUSINESS_COOKIE, body.business, { sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86400 });
  } else out.cookies.delete(BUSINESS_COOKIE);
  return out;
}
