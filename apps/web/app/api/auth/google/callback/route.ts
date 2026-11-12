/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { NextResponse } from "next/server";
import { apiFetch, clientIp, setTokens } from "@/lib/session";

/**
 * Google sends the browser back here with a code. The API swaps it for the
 * user's verified email. Known users are signed in; new emails continue to
 * sign-up with their name and email filled in.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const fail = (msg: string) => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(msg)}`, req.url));
  if (url.searchParams.get("error")) return fail("Google sign-in was cancelled");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return fail("Google sign-in did not finish; try again");
  const res = await apiFetch("/api/v1/auth/google", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": clientIp(req) },
    body: JSON.stringify({ code, state }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return fail(data?.error?.message ?? "Google sign-in failed");
  if (data.signupToken) {
    const q = new URLSearchParams({ google: data.signupToken, email: data.email ?? "", name: data.name ?? "" });
    return NextResponse.redirect(new URL(`/register?${q}`, req.url));
  }
  await setTokens(data);
  const next = typeof data.next === "string" && data.next.startsWith("/") && !data.next.startsWith("//") ? data.next : "/";
  return NextResponse.redirect(new URL(next, req.url));
}
