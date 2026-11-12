/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/session";

/** Whether the login page shows Continue with Google. Cached for 5 minutes. */
export async function GET() {
  const res = await apiFetch("/api/v1/auth/options", { next: { revalidate: 300 } }).catch(() => null);
  const data = res?.ok ? await res.json() : { google: false };
  return NextResponse.json(data, { headers: { "cache-control": "public, max-age=300" } });
}
