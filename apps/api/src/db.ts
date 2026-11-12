/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * The subset of the Cloudflare D1 API this service uses. Declared here so the
 * code type-checks without @cloudflare/workers-types and so tests can supply
 * a node:sqlite adapter with the same shape.
 *
 * D1 has no interactive transactions. Multi-statement writes go through
 * db.batch(), which D1 runs as one atomic transaction. Reads needed to build
 * a write happen before the batch, and UNIQUE constraints catch races.
 */
export interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  meta: { changes?: number; last_row_id?: number };
}
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>;
}

export const uuid = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();

export function isUniqueViolation(err: unknown): boolean {
  return /UNIQUE constraint failed/i.test(String((err as Error)?.message ?? err));
}

const normVal = (p: unknown) => (p === undefined ? null : typeof p === "boolean" ? (p ? 1 : 0) : p);

function bindSql(db: D1Database, sql: string, params: unknown[]): D1PreparedStatement {
  if (!/\?\d/.test(sql)) return db.prepare(sql).bind(...params.map(normVal));
  const expanded: unknown[] = [];
  let pos = 0;
  const rewritten = sql.replace(/'(?:''|[^'])*'|\?(\d+)|\?/g, (match, num?: string) => {
    if (match.startsWith("'")) return match;
    if (num !== undefined) {
      expanded.push(normVal(params[Number(num) - 1]));
    } else {
      expanded.push(normVal(params[pos++]));
    }
    return "?";
  });
  return db.prepare(rewritten).bind(...expanded);
}

export async function all<T = Record<string, unknown>>(db: D1Database, sql: string, ...params: unknown[]): Promise<T[]> {
  return (await bindSql(db, sql, params).all<T>()).results;
}
export async function first<T = Record<string, unknown>>(db: D1Database, sql: string, ...params: unknown[]): Promise<T | null> {
  return bindSql(db, sql, params).first<T>();
}
export function stmt(db: D1Database, sql: string, ...params: unknown[]): D1PreparedStatement {
  return bindSql(db, sql, params);
}
