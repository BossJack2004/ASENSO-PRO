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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname, searchParams } = url;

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
