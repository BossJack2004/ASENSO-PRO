import { NextResponse } from "next/server";
import { API_URL } from "@/lib/session";

/** Sends the browser to Google's account picker. */
export async function GET(req: Request) {
  const next = new URL(req.url).searchParams.get("next") ?? "/";
  const res = await fetch(`${API_URL}/api/v1/auth/google/url?next=${encodeURIComponent(next)}`, { cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(data?.error?.message ?? "Google sign-in is not available")}`, req.url));
  return NextResponse.redirect(data.url);
}
