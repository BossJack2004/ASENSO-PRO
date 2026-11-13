/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

// Packages the built apps for the download page:
//   Windows: AsensoPro-Setup-x64-v<ver>.exe (installer) and a portable ZIP
//   Android: one APK per CPU type (arm64 for almost all phones and tablets, armv7 for old ones)
// Files are split into 16 MiB chunks (Cloudflare Pages caps assets at 25 MiB) and
// listed in apps/site/releases/manifest.json, which the website, the web download
// center and the apps' update check all read.
//
// Build first:
//   cd apps/pos
//   flutter build windows --release --obfuscate --split-debug-info=build/symbols/windows
//   flutter build apk --release --split-per-abi --obfuscate --split-debug-info=build/symbols/apk
// Then: node scripts/stage-releases.mjs

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const POS = join(ROOT, "apps", "pos");
const VERSION = /^version:\s*([0-9.]+)/m.exec(readFileSync(join(POS, "pubspec.yaml"), "utf8"))[1];
const WIN_RELEASE_DIR = join(POS, "build", "windows", "x64", "runner", "Release");
const APK_DIR = join(POS, "build", "app", "outputs", "flutter-apk");
const OUT_DIR = join(ROOT, "apps", "site", "releases");
const CHUNKS_DIR = join(OUT_DIR, "chunks");
const BUILD_OUT = join(POS, "build", "dist");
const STAGE = join(BUILD_OUT, "AsensoPro-Windows");
const CHUNK_BYTES = 16 * 1024 * 1024;

const ISCC = [
  process.env.ISCC,
  join(process.env.LOCALAPPDATA ?? "", "Programs", "Inno Setup 6", "ISCC.exe"),
  "C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe",
  "C:\\Program Files\\Inno Setup 6\\ISCC.exe",
].find((p) => p && existsSync(p));

if (!existsSync(join(WIN_RELEASE_DIR, "AsensoPro.exe"))) throw new Error(`Missing Windows build at ${WIN_RELEASE_DIR}\\AsensoPro.exe`);
const APKS = [
  { abi: "arm64-v8a", platform: "android", label: "most phones and tablets (64-bit)" },
  { abi: "armeabi-v7a", platform: "android-armv7", label: "older 32-bit phones and tablets" },
];
for (const a of APKS) {
  if (!existsSync(join(APK_DIR, `app-${a.abi}-release.apk`))) throw new Error(`Missing ${a.abi} APK. Build with: flutter build apk --release --split-per-abi`);
}
if (!ISCC) throw new Error("Inno Setup 6 not found. Install it (winget install JRSoftware.InnoSetup) or set ISCC to ISCC.exe");

rmSync(BUILD_OUT, { recursive: true, force: true });
rmSync(CHUNKS_DIR, { recursive: true, force: true });
mkdirSync(STAGE, { recursive: true });
mkdirSync(CHUNKS_DIR, { recursive: true });

// Windows folder: the Flutter build plus the Microsoft C++ runtime, so the app
// starts on a fresh Windows install that never had Visual C++ installed.
cpSync(WIN_RELEASE_DIR, STAGE, { recursive: true });
for (const dll of ["msvcp140.dll", "vcruntime140.dll", "vcruntime140_1.dll"]) {
  const src = join(process.env.SystemRoot ?? "C:\\Windows", "System32", dll);
  if (!existsSync(src)) throw new Error(`Missing ${src}; install the Visual C++ 2015-2022 x64 redistributable on the build PC`);
  copyFileSync(src, join(STAGE, dll));
}

const iss = join(POS, "windows", "installer", "AsensoPro.iss");
execFileSync(ISCC, ["/Q", `/DAppVersion=${VERSION}`, `/DSourceDir=${STAGE}`, `/DOutputDir=${BUILD_OUT}`, iss], { stdio: "inherit" });
const setupPath = join(BUILD_OUT, `AsensoPro-Setup-x64-v${VERSION}.exe`);
if (!existsSync(setupPath)) throw new Error(`Installer was not created at ${setupPath}`);

writeFileSync(
  join(STAGE, "HOW-TO-RUN.txt"),
  [
    `AsensoPro POS for Windows (64-bit) - portable v${VERSION}`,
    "Precodes IT Solutions",
    "",
    "Most people should use AsensoPro-Setup instead. This folder is for PCs where you cannot install programs.",
    "",
    "1. Extract the whole AsensoPro-Windows folder (for example to C:\\AsensoPro). Keep every file together.",
    "2. Double-click AsensoPro.exe.",
    "3. If Windows SmartScreen appears, click 'More info' then 'Run anyway'.",
    "4. Your sales are saved in your Windows profile, not in this folder, so a newer version keeps them.",
    "",
  ].join("\r\n"),
  "utf8",
);
const zipPath = join(BUILD_OUT, `AsensoPro-Windows-x64-v${VERSION}.zip`);
execFileSync("powershell.exe", ["-NoProfile", "-Command", `Compress-Archive -Path '${STAGE}' -DestinationPath '${zipPath}' -CompressionLevel Optimal -Force`], { stdio: "inherit" });

function stageBinary({ platform, file, contentType, sourcePath, installHint }) {
  const buf = readFileSync(sourcePath);
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const parts = [];
  for (let offset = 0, index = 0; offset < buf.byteLength; offset += CHUNK_BYTES, index += 1) {
    const partName = `${file}.part${String(index).padStart(2, "0")}`;
    writeFileSync(join(CHUNKS_DIR, partName), buf.subarray(offset, Math.min(offset + CHUNK_BYTES, buf.byteLength)));
    parts.push(`/releases/chunks/${partName}`);
  }
  return { platform, version: VERSION, file, downloadUrl: `/releases/${file}`, contentType, sizeBytes: buf.byteLength, sizeMb: Number((buf.byteLength / (1024 * 1024)).toFixed(1)), sha256, parts, installHint };
}

const items = [
  stageBinary({
    platform: "windows",
    file: `AsensoPro-Setup-x64-v${VERSION}.exe`,
    contentType: "application/vnd.microsoft.portable-executable",
    sourcePath: setupPath,
    installHint: "Run the setup on Windows 10 or 11 (64-bit). No administrator password needed. If SmartScreen appears, click More info, then Run anyway.",
  }),
  stageBinary({
    platform: "windows-portable",
    file: `AsensoPro-Windows-x64-v${VERSION}.zip`,
    contentType: "application/zip",
    sourcePath: zipPath,
    installHint: "For PCs where you cannot install programs: extract the folder and open AsensoPro.exe.",
  }),
  ...APKS.map((a) =>
    stageBinary({
      platform: a.platform,
      file: a.platform === "android" ? `AsensoPro-Android-v${VERSION}.apk` : `AsensoPro-Android-armv7-v${VERSION}.apk`,
      contentType: "application/vnd.android.package-archive",
      sourcePath: join(APK_DIR, `app-${a.abi}-release.apk`),
      installHint: `For ${a.label}, Android 8 or newer. Open the file and allow installing from this source.`,
    }),
  ),
];

const manifest = { generatedAt: new Date().toISOString(), version: VERSION, items };
writeFileSync(join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
for (const i of items) console.log(`${i.platform.padEnd(17)} ${i.file}  ${i.sizeMb} MB  ${i.sha256}`);
