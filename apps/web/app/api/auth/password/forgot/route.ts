import { NextResponse } from "next/server";
import { apiFetch, clientIp, verifyCsrf } from "@/lib/session";

export async function POST(req: Request) {
  const bad = verifyCsrf(req);
  if (bad) return bad;
  const res = await apiFetch("/api/v1/auth/password/forgot", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": clientIp(req) },
    body: await req.text(),
    cache: "no-store",
  });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
