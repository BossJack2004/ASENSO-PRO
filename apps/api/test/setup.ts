/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Test setup: runs the real Worker against an in-memory SQLite database
 * through an adapter with the same surface as Cloudflare D1.
 */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import worker from "../src/index.ts";
import type { D1Database, D1PreparedStatement, D1Result } from "../src/db.ts";
import type { Env } from "../src/env.ts";

class Stmt implements D1PreparedStatement {
  constructor(
    private db: DatabaseSync,
    private sql: string,
    private params: unknown[] = [],
  ) {}
  bind(...values: unknown[]) {
    return new Stmt(this.db, this.sql, values);
  }
  private args() {
    return this.params.map((p) => (p === undefined ? null : typeof p === "boolean" ? (p ? 1 : 0) : p)) as never[];
  }
  async first<T>() {
    const row = this.db.prepare(this.sql).get(...this.args());
    return (row ? { ...row } : null) as T | null;
  }
  async all<T>(): Promise<D1Result<T>> {
    const rows = this.db.prepare(this.sql).all(...this.args());
    return { results: rows.map((r) => ({ ...r })) as T[], success: true, meta: {} };
  }
  async run(): Promise<D1Result> {
    const sql = this.sql.trim();
    // D1 returns rows for SELECT and RETURNING statements, including inside batch().
    if (/^(SELECT|WITH)\b/i.test(sql) || /\bRETURNING\b/i.test(sql)) {
      const rows = this.db.prepare(sql).all(...this.args());
      return { results: rows, success: true, meta: { changes: rows.length } };
    }
    const r = this.db.prepare(sql).run(...this.args());
    return { results: [], success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
}

export class SqliteD1 implements D1Database {
  db = new DatabaseSync(":memory:");
  constructor() {
    this.db.exec("PRAGMA foreign_keys = ON");
    const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) this.db.exec(readFileSync(join(dir, f), "utf8"));
  }
  prepare(sql: string) {
    return new Stmt(this.db, sql);
  }
  /** Same guarantee as D1: all statements commit together or none do. */
  async batch(statements: D1PreparedStatement[]) {
    this.db.exec("BEGIN");
    try {
      const out = [];
      for (const s of statements) out.push(await s.run());
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
}

export async function makeEnv(): Promise<{ env: Env; d1: SqliteD1; publicKey: CryptoKey }> {
  const kp = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
  const pub = await crypto.subtle.exportKey("jwk", kp.publicKey);
  const d1 = new SqliteD1();
  const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const objects = new Map<string, ArrayBuffer>();
  const bucket = {
    async put(k: string, v: ArrayBuffer | string) {
      objects.set(k, typeof v === "string" ? new TextEncoder().encode(v).buffer as ArrayBuffer : v);
    },
    async get(k: string) {
      const v = objects.get(k);
      return v ? { arrayBuffer: async () => v } : null;
    },
  };
  return {
    d1,
    publicKey: kp.publicKey,
    env: {
      DB: d1,
      MEDIA: bucket,
      BACKUPS: bucket,
      JWT_SECRET: "test-jwt-secret-0123456789abcdef",
      LICENSE_PRIVATE_JWK: JSON.stringify(priv),
      LICENSE_PUBLIC_JWK: JSON.stringify(pub),
      CREDENTIALS_KEY: key,
      MOCK_WEBHOOK_SECRET: "mock-secret",
      ALLOW_PROVIDER_BOOTSTRAP: "1",
    },
  };
}

export function client(env: Env) {
  let ip = 0;
  return async function call(method: string, path: string, body?: unknown, token?: string, extraHeaders: Record<string, string> = {}) {
    const headers: Record<string, string> = { "content-type": "application/json", "cf-connecting-ip": `10.0.0.${(ip++ % 250) + 1}`, ...extraHeaders };
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await worker.fetch(new Request(`https://api.test${path}`, { method, headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }), env);
    if (!(res.headers.get("content-type") ?? "").includes("json") && !(res.headers.get("content-type") ?? "").startsWith("text")) {
      return { status: res.status, data: new Uint8Array(await res.arrayBuffer()) as any };
    }
    const text = await res.text();
    let data: any;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { status: res.status, data };
  };
}

/** The login link name of the business a user belongs to, for staff sign-in in tests. */
export function slugOf(d1: { db: { prepare(sql: string): { get(...a: unknown[]): unknown } } }, email: string): string {
  const row = d1.db.prepare("SELECT b.slug FROM users u JOIN businesses b ON b.tenant_id = u.tenant_id WHERE u.email = ?").get(email) as { slug: string } | undefined;
  return row?.slug ?? "";
}
