/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { NextResponse } from "next/server";
import { apiFetch, clientIp } from "@/lib/session";

/** Sends the browser to Google's account picker. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const next = q.get("next") ?? "/";
  const business = q.get("business");
  const res = await apiFetch(`/api/v1/auth/google/url?next=${encodeURIComponent(next)}${business ? `&business=${encodeURIComponent(business)}` : ""}`, {
    headers: { "cf-connecting-ip": clientIp(req) },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) {
    const msg = data?.error?.message === "Google sign-in is not set up"
      ? "Google sign-in is not set up yet. Add your Google Client ID and Secret in Provider -> Platform Settings."
      : (data?.error?.message ?? "Google sign-in is not available");
    const target = business && /^[a-z0-9-]{3,40}$/.test(business) ? `/${business}/login` : "/login";
    return NextResponse.redirect(new URL(`${target}?error=${encodeURIComponent(msg)}`, req.url));
  }
  return NextResponse.redirect(data.url);
}
