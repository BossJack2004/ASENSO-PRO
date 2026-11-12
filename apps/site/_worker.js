const EDGE_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
  "object-src 'none'",
].join("; ");

const SECURITY_HEADERS = {
  "strict-transport-security": "max-age=31536000; includeSubDomains; preload",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(self), serial=(self), usb=(self), geolocation=(), microphone=(), payment=()",
  "cross-origin-opener-policy": "same-origin-allow-popups",
};

function withSecurityHeaders(res) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!out.headers.has(k)) out.headers.set(k, v);
  }
  if (!out.headers.has("content-security-policy")) {
    out.headers.set("content-security-policy", EDGE_CSP);
  }
  return out;
}

const EDGE_BUCKETS = new Map();
const EDGE_MAX_KEYS = 8192;

function edgeRateLimited(ip, pathname, method) {
  // Static assets are served from Cloudflare's edge cache and do not hit Workers/D1.
  if (pathname.startsWith("/assets/") || pathname.startsWith("/_next/static/")) return false;
  let tier = "app";
  let limit = 300;
  if (method === "POST" && (/^\/api\/auth\/(register|password\/)/.test(pathname) || /^\/api\/v1\/auth\/(register|provider-bootstrap|password\/)/.test(pathname) || /^\/api\/v1\/public\/demo-requests\/?$/.test(pathname))) {
    tier = "strict";
    limit = 8;
  } else if (method === "POST" && (pathname.startsWith("/api/auth/") || pathname.startsWith("/api/v1/auth/"))) {
    tier = "auth";
    limit = 20;
  }
  const win = Math.floor(Date.now() / 60_000);
  const key = `${tier}|${ip}`;
  const cur = EDGE_BUCKETS.get(key);
  if (cur && cur.win === win) {
    cur.n += 1;
    return cur.n > limit;
  }
  if (EDGE_BUCKETS.size >= EDGE_MAX_KEYS) {
    for (const [k, v] of EDGE_BUCKETS) {
      if (v.win < win || EDGE_BUCKETS.size >= EDGE_MAX_KEYS) EDGE_BUCKETS.delete(k);
      if (EDGE_BUCKETS.size < EDGE_MAX_KEYS * 0.75) break;
    }
  }
  EDGE_BUCKETS.set(key, { win, n: 1 });
  return false;
}

export default {
  async fetch(request, env) {
    if (request.url.length > 4096) {
      return withSecurityHeaders(
        new Response(JSON.stringify({ error: { code: "uri_too_long", message: "request URL too long" } }), {
          status: 414,
          headers: { "content-type": "application/json; charset=utf-8" },
        }),
      );
    }

    const url = new URL(request.url);
    const { pathname, searchParams } = url;

    const contentLength = Number(request.headers.get("content-length") || "0");
    const maxBytes = pathname.startsWith("/api/auth/") || pathname.startsWith("/api/v1/auth/") ? 32 * 1024 : 6 * 1024 * 1024;
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return withSecurityHeaders(
        new Response(JSON.stringify({ error: { code: "payload_too_large", message: "request body too large" } }), {
          status: 413,
          headers: { "content-type": "application/json; charset=utf-8" },
        }),
      );
    }

    const ip = (request.headers.get("cf-connecting-ip") || "unknown").trim();
    if (edgeRateLimited(ip, pathname, request.method)) {
      return withSecurityHeaders(
        new Response(JSON.stringify({ error: { code: "rate_limited", message: "too many requests; wait a minute" } }), {
          status: 429,
          headers: { "content-type": "application/json; charset=utf-8", "retry-after": "60" },
        }),
      );
    }

    if (pathname.startsWith("/assets/")) {
      return withSecurityHeaders(await env.ASSETS.fetch(request));
    }

    const cookie = request.headers.get("cookie") || "";
    const hasSession = /(?:^|;\s*)pc_refresh=/.test(cookie);
    if (pathname === "/" && (searchParams.has("site") || (!hasSession && !searchParams.has("welcome")))) {
      return withSecurityHeaders(await env.ASSETS.fetch(new Request(new URL("/", url.origin), request)));
    }

    if (pathname.startsWith("/api/v1/")) {
      return withSecurityHeaders(await env.API.fetch(request));
    }

    return withSecurityHeaders(await env.APP.fetch(request));
  },
};
