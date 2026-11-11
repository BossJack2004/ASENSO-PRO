import { NextResponse, type NextRequest } from "next/server";

/** Pages need a session cookie; the API itself still checks every request. */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const open = ["/login", "/register", "/forgot", "/reset", "/api/", "/_next"];
  if (open.some((p) => pathname.startsWith(p)) || /\.(png|ico|svg|webmanifest)$/.test(pathname)) {
    return NextResponse.next();
  }
  if (!req.cookies.get("pc_refresh")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
