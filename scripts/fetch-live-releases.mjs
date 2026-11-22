/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

// The installer chunks under apps/site/releases/chunks are not in git. Before
// an automatic website deploy, this copies the ones releases/manifest.json
// lists from the live site, so the new deploy keeps serving them.
//
//   node scripts/fetch-live-releases.mjs https://asensopro.pages.dev
//
// Exits 1 if any listed file is missing on the live site (a release staged on
// the build PC and not uploaded yet); the deploy then leaves the site alone.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const SITE = join(ROOT, "apps", "site");
const live = (process.argv[2] ?? "https://asensopro.pages.dev").replace(/\/+$/, "");
const manifest = JSON.parse(readFileSync(join(SITE, "releases", "manifest.json"), "utf8"));

mkdirSync(join(SITE, "releases", "chunks"), { recursive: true });
// Same size stage-releases.mjs splits at (Cloudflare Pages caps a file at 25 MiB).
const CHUNK_BYTES = 16 * 1024 * 1024;
let missing = 0;
for (const item of manifest.items) {
  // The live site serves each installer whole at its download URL and keeps the parts private.
  const res = await fetch(live + item.downloadUrl);
  if (!res.ok) {
    console.error(`missing on the live site: ${item.downloadUrl} (HTTP ${res.status})`);
    missing++;
    continue;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const sha = createHash("sha256").update(buf).digest("hex");
  if (sha !== item.sha256) {
    console.error(`${item.file}: the live file is not the one in the manifest (a new release was staged but not uploaded)`);
    missing++;
    continue;
  }
  item.parts.forEach((part, i) => writeFileSync(join(SITE, part), buf.subarray(i * CHUNK_BYTES, Math.min((i + 1) * CHUNK_BYTES, buf.byteLength))));
  console.log(`${item.file}  ${item.sizeMb} MB  ok`);
}
process.exit(missing ? 1 : 0);
