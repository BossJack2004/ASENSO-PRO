import "server-only";
import { cookies } from "next/headers";

/**
 * Tokens never reach browser JavaScript. The Next.js server keeps them in
 * httpOnly cookies and forwards requests to the API with the bearer token
 * (see app/api/proxy). A stolen XSS payload cannot read them.
 */
export const ACCESS_COOKIE = "pc_access";
export const REFRESH_COOKIE = "pc_refresh";

export const API_URL = (process.env.API_URL ?? "http://localhost:8787").replace(/\/+$/, "");

const secure = process.env.NODE_ENV === "production";

/** Last business login page used on this browser. Not a secret: only the link name. */
export const BUSINESS_COOKIE = "ap_biz";

export async function setTokens(t: { accessToken: string; refreshToken: string; expiresIn: number }) {
  const jar = await cookies();
  jar.set(ACCESS_COOKIE, t.accessToken, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: t.expiresIn });
  jar.set(REFRESH_COOKIE, t.refreshToken, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 30 * 86400 });
}

export async function clearTokens() {
  const jar = await cookies();
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
}

/** Uses the refresh cookie once. Refresh tokens are single-use, so the new pair is stored immediately. */
export async function refreshTokens(): Promise<string | null> {
  const jar = await cookies();
  const refresh = jar.get(REFRESH_COOKIE)?.value;
  if (!refresh) return null;
  const res = await fetch(`${API_URL}/api/v1/auth/refresh`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ refreshToken: refresh }), cache: "no-store" });
  if (!res.ok) {
    await clearTokens();
    return null;
  }
  const t = await res.json();
  await setTokens(t);
  return t.accessToken as string;
}
