/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, details?: unknown) => new HttpError(400, "bad_request", msg, details);
export const unauthorized = (msg = "authentication required") => new HttpError(401, "unauthorized", msg);
export const forbidden = (msg = "you do not have permission for this action") => new HttpError(403, "forbidden", msg);
export const notFound = (what = "resource") => new HttpError(404, "not_found", `${what} not found`);
export const conflict = (msg: string, details?: unknown) => new HttpError(409, "conflict", msg, details);
export const payloadTooLarge = (msg = "request body too large") => new HttpError(413, "payload_too_large", msg);

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

export async function readJson<T = Record<string, unknown>>(req: Request, maxBytes = 1_000_000): Promise<T> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) throw payloadTooLarge();
  const text = await req.text();
  if (text.length > maxBytes) throw payloadTooLarge();
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw badRequest("request body must be valid JSON");
  }
}

// Small validators. Each throws a 400 with the field name on failure.
type Obj = Record<string, unknown>;
export const v = {
  str(o: Obj, k: string, opts: { optional?: boolean; max?: number; min?: number } = {}): string {
    const val = o[k];
    if (val === undefined || val === null || val === "") {
      if (opts.optional) return undefined as unknown as string;
      throw badRequest(`${k} is required`);
    }
    if (typeof val !== "string") throw badRequest(`${k} must be a string`);
    const t = val.trim();
    if (opts.min !== undefined && t.length < opts.min) throw badRequest(`${k} must be at least ${opts.min} characters`);
    if (t.length > (opts.max ?? 500)) throw badRequest(`${k} is too long`);
    return t;
  },
  int(o: Obj, k: string, opts: { optional?: boolean; min?: number; max?: number } = {}): number {
    const val = o[k];
    if (val === undefined || val === null) {
      if (opts.optional) return undefined as unknown as number;
      throw badRequest(`${k} is required`);
    }
    if (typeof val !== "number" || !Number.isInteger(val)) throw badRequest(`${k} must be an integer`);
    if (opts.min !== undefined && val < opts.min) throw badRequest(`${k} must be >= ${opts.min}`);
    if (opts.max !== undefined && val > opts.max) throw badRequest(`${k} must be <= ${opts.max}`);
    return val;
  },
  num(o: Obj, k: string, opts: { optional?: boolean; positive?: boolean } = {}): number {
    const val = o[k];
    if (val === undefined || val === null) {
      if (opts.optional) return undefined as unknown as number;
      throw badRequest(`${k} is required`);
    }
    if (typeof val !== "number" || !Number.isFinite(val)) throw badRequest(`${k} must be a number`);
    if (opts.positive && !(val > 0)) throw badRequest(`${k} must be positive`);
    return val;
  },
  bool(o: Obj, k: string, def = false): boolean {
    const val = o[k];
    if (val === undefined || val === null) return def;
    if (typeof val !== "boolean") throw badRequest(`${k} must be true or false`);
    return val;
  },
  oneOf<T extends string>(o: Obj, k: string, allowed: readonly T[], opts: { optional?: boolean } = {}): T {
    const val = o[k];
    if (val === undefined || val === null) {
      if (opts.optional) return undefined as unknown as T;
      throw badRequest(`${k} is required`);
    }
    if (!allowed.includes(val as T)) throw badRequest(`${k} must be one of: ${allowed.join(", ")}`);
    return val as T;
  },
  arr(o: Obj, k: string, opts: { optional?: boolean; max?: number } = {}): Obj[] {
    const val = o[k];
    if (val === undefined || val === null) {
      if (opts.optional) return [];
      throw badRequest(`${k} is required`);
    }
    if (!Array.isArray(val)) throw badRequest(`${k} must be an array`);
    if (val.length > (opts.max ?? 500)) throw badRequest(`${k} has too many entries`);
    return val as Obj[];
  },
  email(o: Obj, k: string): string {
    const s = v.str(o, k, { max: 254 }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw badRequest(`${k} must be an email address`);
    return s;
  },
};

export type Handler<C> = (req: Request, ctx: C, params: Record<string, string>) => Promise<Response>;

export class Router<C> {
  private routes: { method: string; pattern: RegExp; keys: string[]; handler: Handler<C> }[] = [];

  on(method: string, path: string, handler: Handler<C>): this {
    const keys: string[] = [];
    const pattern = new RegExp(
      "^" + path.replace(/:([a-zA-Z_]+)/g, (_, k) => (keys.push(k), "([^/]+)")).replace(/\//g, "\\/") + "\\/?$",
    );
    this.routes.push({ method, pattern, keys, handler });
    return this;
  }
  get = (p: string, h: Handler<C>) => this.on("GET", p, h);
  post = (p: string, h: Handler<C>) => this.on("POST", p, h);
  put = (p: string, h: Handler<C>) => this.on("PUT", p, h);
  patch = (p: string, h: Handler<C>) => this.on("PATCH", p, h);
  delete = (p: string, h: Handler<C>) => this.on("DELETE", p, h);

  match(method: string, path: string): { handler: Handler<C>; params: Record<string, string> } | "method_not_allowed" | null {
    let pathMatched = false;
    for (const r of this.routes) {
      const m = r.pattern.exec(path);
      if (!m) continue;
      pathMatched = true;
      if (r.method !== method) continue;
      const params: Record<string, string> = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      return { handler: r.handler, params };
    }
    return pathMatched ? "method_not_allowed" : null;
  }
}
