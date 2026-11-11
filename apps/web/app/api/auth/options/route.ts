import { NextResponse } from "next/server";
import { API_URL } from "@/lib/session";

/** Whether the login page shows Continue with Google. Cached for 5 minutes. */
export async function GET() {
  const res = await fetch(`${API_URL}/api/v1/auth/options`, { next: { revalidate: 300 } }).catch(() => null);
  const data = res?.ok ? await res.json() : { google: false };
  return NextResponse.json(data, { headers: { "cache-control": "public, max-age=300" } });
}
