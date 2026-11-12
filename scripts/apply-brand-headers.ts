/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { extname } from "node:path";

const MARKER = "Jack Daniel Pineda";

const BLOCK_HEADER = [
  "/*",
  " * AsensoPro — Point of Sale & Business Management Platform",
  " * Built and owned by Precodes IT Solutions",
  " * Owner & Author: Jack Daniel Pineda | Contact: 09150652600",
  " * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.",
  " * Proprietary & Confidential — See LICENSE in repository root.",
  " */",
].join("\n");

const SLASH_HEADER = [
  "// AsensoPro — Point of Sale & Business Management Platform",
  "// Built and owned by Precodes IT Solutions",
  "// Owner & Author: Jack Daniel Pineda | Contact: 09150652600",
  "// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.",
  "// Proprietary & Confidential — See LICENSE in repository root.",
].join("\n");

const SQL_HEADER = [
  "-- AsensoPro — Point of Sale & Business Management Platform",
  "-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)",
  "-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.",
].join("\n");

const HASH_HEADER = [
  "# AsensoPro — Point of Sale & Business Management Platform",
  "# Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)",
  "# Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.",
].join("\n");

const BLOCK_EXTS = new Set([".ts", ".tsx", ".js", ".mjs", ".css", ".kt", ".kts", ".swift", ".cpp", ".cc", ".h"]);
const SLASH_EXTS = new Set([".dart"]);
const SQL_EXTS = new Set([".sql"]);
const HASH_EXTS = new Set([".ps1", ".toml", ".cmake", ".yaml"]);

const SKIP_FILES = new Set([
  "apps/web/lib/vendor/qrcode.js",
  "apps/web/next-env.d.ts",
]);

const tracked = execSync("git ls-files", { encoding: "utf8" })
  .split(/\r?\n/)
  .map((s) => s.trim())
  .filter(Boolean);

let updated = 0;
let alreadyBranded = 0;

for (const file of tracked) {
  if (SKIP_FILES.has(file)) continue;
  const ext = extname(file).toLowerCase();
  let header: string | null = null;
  if (BLOCK_EXTS.has(ext)) header = BLOCK_HEADER;
  else if (SLASH_EXTS.has(ext)) header = SLASH_HEADER;
  else if (SQL_EXTS.has(ext)) header = SQL_HEADER;
  else if (HASH_EXTS.has(ext)) header = HASH_HEADER;
  if (!header) continue;

  const raw = readFileSync(file, "utf8");
  const headSlice = raw.slice(0, 600);
  if (headSlice.includes(MARKER)) {
    alreadyBranded++;
    continue;
  }

  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const formattedHeader = header.replace(/\n/g, eol);

  // Preserve UTF-8 BOM or leading shebang if present.
  let content = raw;
  let bom = "";
  if (content.startsWith("\uFEFF")) {
    bom = "\uFEFF";
    content = content.slice(1);
  }

  let next: string;
  if (content.startsWith("#!")) {
    const nl = content.indexOf("\n");
    if (nl === -1) {
      next = `${bom}${content}${eol}${formattedHeader}${eol}`;
    } else {
      const firstLine = content.slice(0, nl + 1);
      const rest = content.slice(nl + 1);
      next = `${bom}${firstLine}${formattedHeader}${eol}${eol}${rest}`;
    }
  } else {
    next = `${bom}${formattedHeader}${eol}${eol}${content}`;
  }

  writeFileSync(file, next, "utf8");
  updated++;
}

console.log(`Branded headers applied: ${updated} updated, ${alreadyBranded} already branded.`);

