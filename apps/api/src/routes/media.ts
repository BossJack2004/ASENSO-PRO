/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { all, first, stmt, uuid, nowIso } from "../db.js";
import { d1Bucket } from "../d1-bucket.js";
import { badRequest, json, notFound, type Router } from "../http.js";
import { auditStmt, changeFeedStmt, requireTenant, type Ctx } from "../context.js";
import { logSecurityEvent } from "../security-center.js";

export const bucket = (ctx: Ctx) => ctx.env.MEDIA ?? ctx.env.BACKUPS ?? d1Bucket(ctx.db);

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // the apps resize to ~800 px before upload
const MAX_IMAGES_PER_PRODUCT = 5;
const TYPES: Record<string, number[][]> = {
  // Magic bytes. The content-type header alone is not trusted.
  "image/jpeg": [[0xff, 0xd8, 0xff]],
  "image/png": [[0x89, 0x50, 0x4e, 0x47]],
  "image/webp": [[0x52, 0x49, 0x46, 0x46]],
};

function sniff(bytes: Uint8Array): string | null {
  for (const [type, sigs] of Object.entries(TYPES)) {
    if (sigs.some((sig) => sig.every((b, i) => bytes[i] === b))) {
      if (type === "image/webp" && String.fromCharCode(...bytes.slice(8, 12)) !== "WEBP") continue;
      return type;
    }
  }
  return null;
}

/**
 * Product photos. Stored in R2 under the tenant's prefix and served back
 * through the API so another business cannot read them by guessing a key.
 */
export function registerMediaRoutes(r: Router<Ctx>) {
  r.post("/api/v1/products/:id/images", async (req, ctx, p) => {
    const a = requireTenant(ctx, "products.manage");
    const store = bucket(ctx);
    if (!(await first(ctx.db, "SELECT id FROM products WHERE id = ? AND tenant_id = ?", p.id, a.tenantId))) throw notFound("product");
    const count = await first<{ n: number }>(ctx.db, "SELECT COUNT(*) AS n FROM product_images WHERE product_id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (count!.n >= MAX_IMAGES_PER_PRODUCT) throw badRequest(`a product can have up to ${MAX_IMAGES_PER_PRODUCT} photos`);
    const buf = new Uint8Array(await req.arrayBuffer());
    if (buf.byteLength === 0) throw badRequest("empty file");
    if (buf.byteLength > MAX_IMAGE_BYTES) throw badRequest("photo is larger than 2 MB; the app should resize it first");
    const type = sniff(buf);
    if (!type) {
      const magicHex = [...buf.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join(" ");
      await logSecurityEvent(ctx, {
        kind: "malicious_upload",
        severity: "high",
        ip: ctx.ip,
        method: "POST",
        path: `/api/v1/products/${p.id}/images`,
        userId: a.userId,
        tenantId: a.tenantId,
        summary: `Rejected disguised non-image file upload (${buf.byteLength} bytes, magic: ${magicHex || "empty"})`,
        detail: { declaredContentType: req.headers.get("content-type"), magicBytesHex: magicHex, sizeBytes: buf.byteLength },
      });
      throw badRequest("only JPEG, PNG or WebP photos are accepted");
    }
    const id = new URL(req.url).searchParams.get("id") ?? uuid(); // tablets send their own id so offline-added photos keep it
    if (await first(ctx.db, "SELECT id FROM product_images WHERE id = ? AND tenant_id = ?", id, a.tenantId)) return json({ id, duplicate: true });
    const key = `tenants/${a.tenantId}/products/${p.id}/${id}`;
    await store.put(key, buf.buffer as ArrayBuffer, { httpMetadata: { contentType: type } });
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO product_images (id, tenant_id, product_id, r2_key, sort_order, content_type, size_bytes, created_at) VALUES (?,?,?,?,?,?,?,?)", id, a.tenantId, p.id, key, count!.n, type, buf.byteLength, nowIso()),
      changeFeedStmt(ctx, a.tenantId, "product", p.id),
      auditStmt(ctx, "product.image_added", { type: "product", id: p.id, after: { imageId: id, size: buf.byteLength } }),
    ]);
    return json({ id, contentType: type, size: buf.byteLength }, 201);
  });

  r.get("/api/v1/products/:id/images", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "products.view");
    return json(await all(ctx.db, "SELECT id, product_id, sort_order, content_type, size_bytes, created_at FROM product_images WHERE product_id = ? AND tenant_id = ? ORDER BY sort_order", p.id, a.tenantId));
  });

  r.get("/api/v1/products/:id/images/:imageId", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "products.view");
    const row = await first<{ r2_key: string; content_type: string }>(ctx.db, "SELECT r2_key, content_type FROM product_images WHERE id = ? AND product_id = ? AND tenant_id = ?", p.imageId, p.id, a.tenantId);
    const store = bucket(ctx);
    if (!row) throw notFound("image");
    const obj = await store.get(row.r2_key);
    if (!obj) throw notFound("image file");
    // Image ids never change content, so clients may cache them for a long time.
    return new Response(await obj.arrayBuffer(), {
      headers: {
        "content-type": row.content_type,
        "content-disposition": "inline",
        "content-security-policy": "default-src 'none'; sandbox",
        "x-content-type-options": "nosniff",
        "cache-control": "private, max-age=31536000, immutable",
      },
    });
  });

  r.delete("/api/v1/products/:id/images/:imageId", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "products.manage");
    const res = await ctx.db.batch([
      stmt(ctx.db, "DELETE FROM product_images WHERE id = ? AND product_id = ? AND tenant_id = ?", p.imageId, p.id, a.tenantId),
      changeFeedStmt(ctx, a.tenantId, "product", p.id),
      auditStmt(ctx, "product.image_removed", { type: "product", id: p.id, after: { imageId: p.imageId } }),
    ]);
    if (!res[0].meta.changes) throw notFound("image");
    // The R2 object is left for the backup retention job; the row is what grants access.
    return json({ ok: true });
  });
}
