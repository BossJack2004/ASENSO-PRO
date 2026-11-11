import { NextResponse } from "next/server";
import { API_URL } from "@/lib/session";

export async function POST(req: Request) {
  const res = await fetch(`${API_URL}/api/v1/auth/password/forgot`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": req.headers.get("x-forwarded-for")?.split(",")[0] ?? "" },
    body: await req.text(),
    cache: "no-store",
  });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
