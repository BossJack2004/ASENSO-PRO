import { NextResponse } from "next/server";
import { API_URL, setTokens } from "@/lib/session";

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
  const res = await fetch(`${API_URL}/api/v1/auth/google`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": req.headers.get("x-forwarded-for")?.split(",")[0] ?? "" },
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
