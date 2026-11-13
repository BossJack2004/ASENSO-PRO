/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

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
  "cross-origin-resource-policy": "same-origin",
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

const SITE_FILES = new Set(["/robots.txt", "/sitemap.xml", "/llms.txt"]);

const EDGE_BUCKETS = new Map();
const EDGE_MAX_KEYS = 8192;

function edgeRateLimited(ip, pathname, method) {
  // Static assets are served from Cloudflare's edge cache and do not hit Workers/D1.
  if (pathname.startsWith("/assets/") || pathname.startsWith("/_next/static/") || pathname === "/releases/manifest.json") return { limited: false, firstHit: false, limit: 0 };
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
    return { limited: cur.n > limit, firstHit: cur.n === limit + 1, limit };
  }
  if (EDGE_BUCKETS.size >= EDGE_MAX_KEYS) {
    for (const [k, v] of EDGE_BUCKETS) {
      if (v.win < win || EDGE_BUCKETS.size >= EDGE_MAX_KEYS) EDGE_BUCKETS.delete(k);
      if (EDGE_BUCKETS.size < EDGE_MAX_KEYS * 0.75) break;
    }
  }
  EDGE_BUCKETS.set(key, { win, n: 1 });
  return { limited: false, firstHit: false, limit };
}

function reportEdgeThreat(env, ctx, payload) {
  if (!env?.API?.fetch) return;
  const p = env.API.fetch(
    new Request("https://api.internal/api/v1/internal/security-event", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": payload.ip || "unknown" },
      body: JSON.stringify(payload),
    }),
  ).catch(() => undefined);
  if (ctx?.waitUntil) ctx.waitUntil(p);
}

async function serveRelease(request, env, ctx, url) {
  const { pathname } = url;
  if (pathname === "/releases/manifest.json") {
    return withSecurityHeaders(await env.ASSETS.fetch(request));
  }
  if (pathname.startsWith("/releases/chunks/")) {
    return withSecurityHeaders(new Response("Not found", { status: 404 }));
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return withSecurityHeaders(new Response("Method not allowed", { status: 405 }));
  }

  const mRes = await env.ASSETS.fetch(new Request(new URL("/releases/manifest.json", url.origin)));
  if (!mRes.ok) {
    return withSecurityHeaders(new Response("Release manifest unavailable", { status: 404 }));
  }
  const manifest = await mRes.json();
  const items = Array.isArray(manifest?.items) ? manifest.items : [];

  if (pathname.startsWith("/releases/latest/")) {
    const plat = pathname.slice("/releases/latest/".length).toLowerCase();
    const match = items.find((i) => i.platform === plat);
    if (!match) return withSecurityHeaders(new Response("Platform installer not found", { status: 404 }));
    return withSecurityHeaders(Response.redirect(new URL(match.downloadUrl, url.origin).toString(), 302));
  }

  const fileName = decodeURIComponent(pathname.slice("/releases/".length));
  const entry = items.find((i) => i.file === fileName);
  if (!entry || !Array.isArray(entry.parts) || entry.parts.length === 0) {
    return withSecurityHeaders(new Response("Installer not found", { status: 404 }));
  }

  const headers = new Headers({
    "content-type": entry.contentType || "application/octet-stream",
    "content-length": String(entry.sizeBytes),
    "content-disposition": `attachment; filename="${entry.file}"`,
    etag: `"${entry.sha256}"`,
    "x-sha256": entry.sha256,
    "cache-control": "public, max-age=3600",
    "cross-origin-resource-policy": "cross-origin",
  });

  if (request.method === "HEAD") {
    return withSecurityHeaders(new Response(null, { status: 200, headers }));
  }

  if (entry.parts.length === 1) {
    const partRes = await env.ASSETS.fetch(new Request(new URL(entry.parts[0], url.origin)));
    if (!partRes.ok || !partRes.body) {
      return withSecurityHeaders(new Response("Installer asset missing", { status: 502 }));
    }
    return withSecurityHeaders(new Response(partRes.body, { status: 200, headers }));
  }

  const StreamCtor = typeof IdentityTransformStream !== "undefined" ? IdentityTransformStream : TransformStream;
  const { readable, writable } = new StreamCtor();
  const pump = (async () => {
    try {
      for (let i = 0; i < entry.parts.length; i += 1) {
        const partRes = await env.ASSETS.fetch(new Request(new URL(entry.parts[i], url.origin)));
        if (!partRes.ok || !partRes.body) throw new Error(`Missing release chunk ${i}`);
        const isLast = i === entry.parts.length - 1;
        await partRes.body.pipeTo(writable, { preventClose: !isLast });
      }
    } catch {
      try {
        await writable.abort();
      } catch {
        // Ignore stream abort race when client disconnects early.
      }
    }
  })();
  if (ctx?.waitUntil) ctx.waitUntil(pump);
  return withSecurityHeaders(new Response(readable, { status: 200, headers }));
}

export default {
  async fetch(request, env, ctx) {
    const ip = (request.headers.get("cf-connecting-ip") || "unknown").trim();
    if (request.url.length > 4096) {
      const rl = edgeRateLimited(ip, "/oversized-uri", request.method);
      if (!rl.limited) {
        reportEdgeThreat(env, ctx, {
          kind: "uri_oversized",
          severity: "medium",
          ip,
          method: request.method,
          path: request.url.slice(0, 120),
          summary: `Edge blocked oversized URL (${request.url.length} chars)`,
        });
      }
      return withSecurityHeaders(
        new Response(JSON.stringify({ error: { code: "uri_too_long", message: "request URL too long" } }), {
          status: 414,
          headers: { "content-type": "application/json; charset=utf-8" },
        }),
      );
    }

    const url = new URL(request.url);
    const { pathname, searchParams } = url;

    if (pathname.startsWith("/api/v1/internal/")) {
      return withSecurityHeaders(
        new Response(JSON.stringify({ error: { code: "not_found", message: "route not found" } }), {
          status: 404,
          headers: { "content-type": "application/json; charset=utf-8" },
        }),
      );
    }

    const contentLength = Number(request.headers.get("content-length") || "0");
    const maxBytes = pathname.startsWith("/api/auth/") || pathname.startsWith("/api/v1/auth/") ? 32 * 1024 : 6 * 1024 * 1024;
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      const rl = edgeRateLimited(ip, pathname, request.method);
      if (!rl.limited) {
        reportEdgeThreat(env, ctx, {
          kind: "payload_oversized",
          severity: "medium",
          ip,
          method: request.method,
          path: pathname,
          summary: `Edge blocked oversized request body (${Math.round(contentLength / 1024)} KB) on ${pathname}`,
        });
      }
      return withSecurityHeaders(
        new Response(JSON.stringify({ error: { code: "payload_too_large", message: "request body too large" } }), {
          status: 413,
          headers: { "content-type": "application/json; charset=utf-8" },
        }),
      );
    }

    const rl = edgeRateLimited(ip, pathname, request.method);
    if (rl.limited) {
      if (rl.firstHit) {
        reportEdgeThreat(env, ctx, {
          kind: "rate_limit_flood",
          severity: "high",
          ip,
          method: request.method,
          path: pathname,
          summary: `Edge shield blocked L7 flood (${rl.limit}/min cap) on ${pathname}`,
          detail: { layer: "pages_edge", limitPerMinute: rl.limit },
        });
      }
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

    if (pathname.startsWith("/releases/")) {
      return serveRelease(request, env, ctx, url);
    }

    // Public marketing pages and the files search and AI answer engines read.
    // These must come from the static site, never from the signed-in app.
    if (SITE_FILES.has(pathname) || pathname.startsWith("/for/") || pathname === "/for" || pathname.startsWith("/fil/") || pathname === "/fil") {
      const res = await env.ASSETS.fetch(request);
      const out = withSecurityHeaders(res);
      if (res.ok) out.headers.set("cache-control", "public, max-age=3600");
      return out;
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
