/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MeProvider } from "@/components/me";
import { Shell } from "@/components/shell";
import { useApi } from "@/lib/api";
import { manilaTime } from "@/lib/format";
import { Card, PageHeader, Table } from "@/components/ui";
import releaseManifest from "../../../site/releases/manifest.json";

const GUIDES = [
  ["Install on Windows 10/11", "Download AsensoPro Setup and open it. It installs for your Windows user only, so no administrator password is needed, and adds AsensoPro to the Start menu and desktop. If SmartScreen appears, click More info, then Run anyway. Your sales are saved in your Windows profile and are kept when you install a newer version."],
  ["Install on Android phone or tablet", "Download the APK on your Android 8+ device, open it, and allow installing from your browser when asked. Almost every phone and tablet sold since 2017 uses the standard (64-bit) file; use the older-phones file only if the standard one says it is not compatible."],
  ["Connect the app to your business", "Open the app: it shows a QR code. On your phone or computer, sign in here, tap Connect a device, and scan it. There is nothing to type on the device. Staff then sign in with their PIN and see what their role allows."],
  ["Work offline", "Sales, receipts, shifts and stock keep working without internet. The app uploads everything when the connection returns. Do not uninstall the app while it shows pending uploads."],
  ["Set up a receipt printer", "Android: pair the Bluetooth printer in Android Settings, then in AsensoPro open Settings → Printer → Find paired printers, pick it, and print a test page. Windows: install the printer's driver, then choose it when you tap Print. 58 mm and 80 mm paper are supported."],
  ["Updates", "When a newer version is out, the owner sees a message in the app with a Download button. Install it over the old one; your data stays."],
  ["Back up and restore", "Settings → Backup → Back up and share saves a verified copy with a SHA-256 checksum to Drive, email or local storage."],
];

const PLATFORMS: { id: string; key: string; title: string; sub: string; buttonLabel: string | null; alt?: { key: string; label: string } }[] = [
  { id: "windows", key: "windows", title: "AsensoPro for Windows", sub: "Windows 10 or 11 (64-bit) · USB/Bluetooth printers, scales & barcode scanners · Offline SQLite ledger", buttonLabel: "Download installer (.exe)", alt: { key: "windows-portable", label: "Portable ZIP (no install)" } },
  { id: "android", key: "android", title: "AsensoPro for Android", sub: "Android 8 or later · Tablets & phones · Camera barcode scanner & offline sales through brownouts", buttonLabel: "Download for Android (.apk)", alt: { key: "android-armv7", label: "Older 32-bit phones" } },
  { id: "mac", key: "macos", title: "AsensoPro for Mac", sub: "macOS 12 Monterey or later · Apple Silicon & Intel · Runs in Safari, Chrome, or Edge", buttonLabel: null },
  { id: "ios", key: "ios", title: "AsensoPro for iPhone & iPad", sub: "iOS & iPadOS 15 or later · Table ordering, bookings & owner reports in Safari or Home Screen app", buttonLabel: null },
];

const MANIFEST_BY_PLATFORM = new Map(releaseManifest.items.map((item) => [item.platform, item]));

function newer(a: string, b: string): boolean {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
}

function isDirectInstaller(url?: string | null): boolean {
  if (!url) return false;
  return url.startsWith("/releases/") || url.startsWith("http://") || url.startsWith("https://");
}

function DownloadsContent({ signedIn }: { signedIn: boolean }) {
  const latest = useApi<any[]>("/app/versions/latest");
  const history = useApi<any[]>("/app/versions/history");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Download center"
        description="Download the offline POS software for Windows and Android, or run AsensoPro directly in your browser."
        actions={
          signedIn ? (
            <Link href="/pos" className="inline-flex min-h-10 items-center rounded-xl bg-navy px-4 text-sm font-semibold text-white">Open Web POS</Link>
          ) : (
            <div className="flex gap-2">
              <Link href="/login" className="inline-flex min-h-10 items-center rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-navy">Sign in</Link>
              <Link href="/register" className="inline-flex min-h-10 items-center rounded-xl bg-accent px-4 text-sm font-semibold text-white">Start 14-day free trial</Link>
            </div>
          )
        }
      />
      <div className="grid gap-4 sm:grid-cols-2">
        {PLATFORMS.map((p) => {
          const rel = latest.data?.find((r) => r.platform === p.key);
          const bundled = MANIFEST_BY_PLATFORM.get(p.key);
          // The files bundled with this site win unless the provider published something newer.
          const useRel = rel && isDirectInstaller(rel.download_url) && (!bundled || newer(rel.version, bundled.version));
          const installerUrl = useRel ? rel!.download_url : bundled?.downloadUrl ?? null;
          const version = useRel ? rel!.version : bundled?.version ?? rel?.version;
          return (
            <div key={p.id} id={p.id} className="scroll-mt-24 rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-navy">{p.title}</h3>
                  <p className="mt-1 text-xs text-stone-600">{p.sub}</p>
                </div>
                <span className="shrink-0 rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-navy">
                  v{version}{bundled ? ` · ${bundled.sizeMb} MB` : ""}
                </span>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                {installerUrl && p.buttonLabel ? (
                  <a
                    href={installerUrl}
                    download={bundled?.file}
                    className="inline-flex min-h-10 items-center rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    {p.buttonLabel}
                  </a>
                ) : null}
                {p.alt && MANIFEST_BY_PLATFORM.get(p.alt.key) ? (
                  <a href={MANIFEST_BY_PLATFORM.get(p.alt.key)!.downloadUrl} download={MANIFEST_BY_PLATFORM.get(p.alt.key)!.file} className="text-xs font-semibold text-navy underline">
                    {p.alt.label} · {MANIFEST_BY_PLATFORM.get(p.alt.key)!.sizeMb} MB
                  </a>
                ) : null}
                <Link
                  href={signedIn ? "/pos" : "/register"}
                  className={`inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-semibold ${
                    installerUrl && p.buttonLabel ? "border border-stone-300 bg-white text-navy hover:bg-stone-50" : "bg-navy text-white"
                  }`}
                >
                  {signedIn ? "Open Web POS" : "Use in browser"}
                </Link>
              </div>
              {bundled && (
                <div className="mt-3 rounded-xl bg-stone-50 px-3 py-2 text-[11px] text-stone-600">
                  <div>{bundled.installHint}</div>
                  <div className="mt-1 break-all font-mono text-[10px] text-stone-500">SHA-256: {bundled.sha256}</div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <Card title="Latest versions">
        <Table
          rows={latest.data}
          empty="No releases published yet"
          columns={[
            { key: "platform", header: "Platform" },
            { key: "version", header: "Version" },
            { key: "min_supported", header: "Oldest supported" },
            { key: "released_at", header: "Released", render: (r) => manilaTime(r.released_at) },
            {
              key: "download_url",
              header: "",
              render: (r) => {
                if (isDirectInstaller(r.download_url)) {
                  return (
                    <a className="font-semibold text-emerald-800 underline" href={r.download_url} download>
                      Download installer
                    </a>
                  );
                }
                if (r.download_url) {
                  return (
                    <Link className="text-navy underline" href={signedIn ? r.download_url : "/register"}>
                      {r.download_url === "/pos" ? "Open Web POS" : "Open"}
                    </Link>
                  );
                }
                return "Web POS ready";
              },
            },
          ]}
        />
      </Card>
      <Card title="Installation & offline setup guides">
        <dl className="space-y-3 text-sm">{GUIDES.map(([t, d]) => <div key={t}><dt className="font-medium text-navy">{t}</dt><dd className="text-stone-600">{d}</dd></div>)}</dl>
      </Card>
      <Card title="Release notes">
        {history.data?.map((v) => <div key={`${v.platform}-${v.version}`} className="mb-3 text-sm"><b>{v.platform} {v.version}</b> · {manilaTime(v.released_at)}<p className="whitespace-pre-line text-stone-600">{v.release_notes}</p></div>)}
      </Card>
    </div>
  );
}

export default function DownloadsPage() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    fetch("/api/proxy/auth/me").then((r) => setSignedIn(r.ok)).catch(() => setSignedIn(false));
  }, []);

  if (signedIn === null) return <div className="mx-auto max-w-5xl p-6 text-sm text-stone-500">Loading download center…</div>;
  if (signedIn) {
    return (
      <MeProvider>
        <Shell area="business">
          <DownloadsContent signedIn />
        </Shell>
      </MeProvider>
    );
  }
  const homeHref = typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") ? `http://${window.location.hostname}:8080` : "/?site=1";
  return (
    <div className="min-h-screen bg-stone-50">
      <header className="border-b border-stone-200 bg-navy text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <a href={homeHref} className="flex items-center gap-3 font-extrabold tracking-tight">
            <img src="/mark-192.png" alt="" width={34} height={34} className="h-8 w-8 rounded" />
            <span>Asenso<span className="text-accent">Pro</span></span>
          </a>
          <div className="flex items-center gap-3 text-sm">
            <Link href="/login" className="text-white/80 hover:text-white">Sign in</Link>
            <Link href="/register" className="rounded-xl bg-accent px-3.5 py-2 font-semibold text-white">Start free trial</Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-8">
        <DownloadsContent signedIn={false} />
      </main>
    </div>
  );
}
