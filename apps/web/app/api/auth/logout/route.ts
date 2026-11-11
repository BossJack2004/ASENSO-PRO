import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ACCESS_COOKIE, API_URL, clearTokens } from "@/lib/session";

export async function POST() {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (token) await fetch(`${API_URL}/api/v1/auth/logout`, { method: "POST", headers: { authorization: `Bearer ${token}` }, cache: "no-store" }).catch(() => undefined);
  await clearTokens();
  return NextResponse.json({ ok: true });
}
