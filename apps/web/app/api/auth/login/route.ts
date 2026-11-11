import { NextResponse } from "next/server";
import { API_URL, setTokens } from "@/lib/session";

/** Signs in through the API and stores tokens as httpOnly cookies. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const res = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": req.headers.get("x-forwarded-for")?.split(",")[0] ?? "" },
    body: JSON.stringify({ email: body.email, password: body.password, totpCode: body.totpCode || undefined }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return NextResponse.json(data, { status: res.status });
  await setTokens(data);
  return NextResponse.json({ ok: true, mustEnroll2fa: !!data.mustEnroll2fa });
}
