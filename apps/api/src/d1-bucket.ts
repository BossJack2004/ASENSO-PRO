/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { first, nowIso, stmt, type D1Database } from "./db.js";
import type { R2BucketLike } from "./env.js";

/**
 * Stores product photos and small SQLite backups in D1 when Cloudflare R2 is
 * not enabled on the account yet. Once R2 is bound in wrangler.toml, callers
 * prefer env.MEDIA / env.BACKUPS automatically.
 */
export function d1Bucket(db: D1Database): R2BucketLike {
  return {
    async put(key: string, value: ArrayBuffer | string, opts?: unknown) {
      const contentType = (opts as { httpMetadata?: { contentType?: string } } | undefined)?.httpMetadata?.contentType ?? null;
      const bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
      await stmt(
        db,
        "INSERT INTO stored_blobs (key, content_type, data, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET content_type = excluded.content_type, data = excluded.data, created_at = excluded.created_at",
        key,
        contentType,
        bytes,
        nowIso(),
      ).run();
    },
    async get(key: string) {
      const row = await first<{ data: ArrayBuffer | Uint8Array | number[] }>(db, "SELECT data FROM stored_blobs WHERE key = ?", key);
      if (!row || row.data == null) return null;
      const d = row.data;
      const buf = d instanceof ArrayBuffer ? d : d instanceof Uint8Array ? (d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) as ArrayBuffer) : new Uint8Array(d).buffer;
      return {
        async arrayBuffer() {
          return buf;
        },
      };
    },
  };
}
