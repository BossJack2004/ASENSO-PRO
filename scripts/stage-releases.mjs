/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const WIN_RELEASE_DIR = join(ROOT, "apps", "pos", "build", "windows", "x64", "runner", "Release");
const APK_PATH = join(ROOT, "apps", "pos", "build", "app", "outputs", "flutter-apk", "app-release.apk");
const OUT_DIR = join(ROOT, "apps", "site", "releases");
const CHUNKS_DIR = join(OUT_DIR, "chunks");
const TMP_STAGE = join(ROOT, "apps", "pos", "build", "stage-win");
const WIN_ZIP_TMP = join(ROOT, "apps", "pos", "build", "AsensoPro-Windows-x64-v0.1.0.zip");

const CHUNK_BYTES = 16 * 1024 * 1024; // 16 MiB — under Cloudflare Pages' 25 MiB static asset cap

if (!existsSync(join(WIN_RELEASE_DIR, "precodes_pos.exe"))) {
  throw new Error(`Missing Windows release binary at ${WIN_RELEASE_DIR}`);
}
if (!existsSync(APK_PATH)) {
  throw new Error(`Missing Android release APK at ${APK_PATH}`);
}

rmSync(TMP_STAGE, { recursive: true, force: true });
rmSync(WIN_ZIP_TMP, { force: true });
rmSync(CHUNKS_DIR, { recursive: true, force: true });
mkdirSync(join(TMP_STAGE, "AsensoPro-Windows"), { recursive: true });
mkdirSync(CHUNKS_DIR, { recursive: true });

cpSync(WIN_RELEASE_DIR, join(TMP_STAGE, "AsensoPro-Windows"), { recursive: true });
writeFileSync(
  join(TMP_STAGE, "AsensoPro-Windows", "HOW-TO-RUN.txt"),
  [
    "AsensoPro POS for Windows (64-bit) — v0.1.0",
    "Precodes IT Solutions",
    "",
    "1. Extract the entire AsensoPro-Windows folder to your PC (for example Desktop or C:\\AsensoPro).",
    "   Keep precodes_pos.exe, all .dll files, and the data folder together in the same folder.",
    "2. Double-click precodes_pos.exe to launch AsensoPro POS.",
    "3. If Windows SmartScreen appears on first launch, click 'More info' -> 'Run anyway'.",
    "4. To sync with your online AsensoPro account, open Settings -> Cloud & sync inside the app.",
    "",
  ].join("\r\n"),
  "utf8",
);

execFileSync(
  "powershell.exe",
  [
    "-NoProfile",
    "-Command",
    `Compress-Archive -Path '${join(TMP_STAGE, "AsensoPro-Windows")}' -DestinationPath '${WIN_ZIP_TMP}' -CompressionLevel Optimal -Force`,
  ],
  { stdio: "inherit" },
);

function stageBinary({ platform, version, file, contentType, sourcePath, installHint }) {
  const buf = readFileSync(sourcePath);
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const parts = [];
  let offset = 0;
  let index = 0;
  while (offset < buf.byteLength) {
    const end = Math.min(offset + CHUNK_BYTES, buf.byteLength);
    const slice = buf.subarray(offset, end);
    const partName = `${file}.part${String(index).padStart(2, "0")}`;
    writeFileSync(join(CHUNKS_DIR, partName), slice);
    parts.push(`/releases/chunks/${partName}`);
    offset = end;
    index += 1;
  }
  return {
    platform,
    version,
    file,
    downloadUrl: `/releases/${file}`,
    contentType,
    sizeBytes: buf.byteLength,
    sizeMb: Number((buf.byteLength / (1024 * 1024)).toFixed(1)),
    sha256,
    parts,
    installHint,
  };
}

const windowsEntry = stageBinary({
  platform: "windows",
  version: "0.1.0",
  file: "AsensoPro-Windows-x64-v0.1.0.zip",
  contentType: "application/zip",
  sourcePath: WIN_ZIP_TMP,
  installHint: "Extract the ZIP folder on Windows 10/11 (64-bit) and open precodes_pos.exe.",
});

const androidEntry = stageBinary({
  platform: "android",
  version: "0.1.0",
  file: "AsensoPro-Android-v0.1.0.apk",
  contentType: "application/vnd.android.package-archive",
  sourcePath: APK_PATH,
  installHint: "Open the APK on your Android 8+ phone or tablet and allow installation.",
});

rmSync(TMP_STAGE, { recursive: true, force: true });

const manifest = {
  generatedAt: new Date().toISOString(),
  items: [windowsEntry, androidEntry],
};

writeFileSync(join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log("Staged releases:", JSON.stringify(manifest, null, 2));
