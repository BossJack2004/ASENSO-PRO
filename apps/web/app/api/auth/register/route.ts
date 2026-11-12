/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { NextResponse } from "next/server";
import { apiFetch, clientIp, setTokens, verifyCsrf } from "@/lib/session";

/** Business sign-up (onboarding steps 1-7 on the API), then signs the owner in. */
export async function POST(req: Request) {
  const bad = verifyCsrf(req);
  if (bad) return bad;
  const res = await apiFetch("/api/v1/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": clientIp(req) },
    body: await req.text(),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return NextResponse.json(data, { status: res.status });
  await setTokens(data);
  return NextResponse.json({ ok: true });
}
