/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { NextResponse, type NextRequest } from "next/server";

/** Pages need a session cookie; the API itself still checks every request. */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const open = ["/login", "/register", "/forgot", "/reset", "/downloads", "/display", "/api/", "/_next", "/t/", "/m/", "/k/"];
  // A business's own staff login page: /<business>/login.
  if (open.some((p) => pathname.startsWith(p)) || /^\/[a-z0-9-]{3,40}\/login\/?$/.test(pathname) || /\.(png|ico|svg|webmanifest)$/.test(pathname)) {
    return NextResponse.next();
  }
  if (!req.cookies.get("pc_refresh")) {
    const url = req.nextUrl.clone();
    // Staff go back to their business login page; everyone else to the main one.
    const biz = req.cookies.get("ap_biz")?.value;
    url.pathname = biz && /^[a-z0-9-]{3,40}$/.test(biz) ? `/${biz}/login` : "/login";
    // Keep the query too: a scanned device code (/connect?code=…) must survive signing in.
    const next = pathname + req.nextUrl.search;
    url.search = "";
    url.searchParams.set("next", next);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
