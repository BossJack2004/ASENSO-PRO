export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname, searchParams } = url;

    if (pathname.startsWith("/assets/")) {
      return env.ASSETS.fetch(request);
    }

    const cookie = request.headers.get("cookie") || "";
    const hasSession = /(?:^|;\s*)pc_refresh=/.test(cookie);
    if (pathname === "/" && (searchParams.has("site") || (!hasSession && !searchParams.has("welcome")))) {
      return env.ASSETS.fetch(new Request(new URL("/", url.origin), request));
    }

    if (pathname.startsWith("/api/v1/")) {
      return env.API.fetch(request);
    }

    return env.APP.fetch(request);
  },
};
