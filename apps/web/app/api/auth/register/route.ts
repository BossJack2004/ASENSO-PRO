import { NextResponse } from "next/server";
import { API_URL, setTokens } from "@/lib/session";

/** Business sign-up (onboarding steps 1-7 on the API), then signs the owner in. */
export async function POST(req: Request) {
  const res = await fetch(`${API_URL}/api/v1/auth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: await req.text(), cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return NextResponse.json(data, { status: res.status });
  await setTokens(data);
  return NextResponse.json({ ok: true });
}
