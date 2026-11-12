/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { NextResponse } from "next/server";
import manifest from "../../../../site/releases/manifest.json";

/**
 * Local-dev handler for /releases/*. In production on Cloudflare Pages,
 * apps/site/_worker.js serves /releases/* directly from edge ASSETS before APP.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const url = new URL(req.url);
  if (slug.length === 1 && slug[0] === "manifest.json") {
    return NextResponse.json(manifest);
  }
  if (slug.length === 2 && slug[0] === "latest") {
    const entry = manifest.items.find((i) => i.platform === slug[1].toLowerCase());
    if (!entry) return new NextResponse("Platform installer not found", { status: 404 });
    return NextResponse.redirect(new URL(entry.downloadUrl, url.origin), 302);
  }
  if (slug.length !== 1) return new NextResponse("Not found", { status: 404 });

  const entry = manifest.items.find((i) => i.file === slug[0]);
  if (!entry) return new NextResponse("Installer not found", { status: 404 });

  if (process.env.NODE_ENV === "production") {
    return NextResponse.redirect(new URL(entry.downloadUrl, url.origin), 302);
  }

  const fsMod = "node:" + "fs";
  const pathMod = "node:" + "path";
  const { readFileSync } = await import(/* webpackIgnore: true */ fsMod);
  const { resolve } = await import(/* webpackIgnore: true */ pathMod);
  const siteRoot = resolve(process.cwd(), "..", "site");
  const buffers = entry.parts.map((p: string) => readFileSync(resolve(siteRoot, "." + p)));
  const merged = Buffer.concat(buffers);

  return new NextResponse(merged, {
    status: 200,
    headers: {
      "content-type": entry.contentType,
      "content-length": String(merged.byteLength),
      "content-disposition": `attachment; filename="${entry.file}"`,
      "x-sha256": entry.sha256,
      "x-content-type-options": "nosniff",
    },
  });
}
