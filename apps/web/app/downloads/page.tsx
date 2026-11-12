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

const GUIDES = [
  ["Activate a license and register a terminal", "In the POS app: Settings → Cloud & sync → Join existing account. The terminal keeps its own receipt numbers."],
  ["Work offline", "Sales, receipts, shifts and stock keep working without internet. The app uploads everything when the connection returns. Do not uninstall the app while it shows pending uploads."],
  ["Set up a printer", "Pair the printer with the tablet first. If it installs an Android print service, choose it from Print on the receipt screen. 58 mm and 80 mm paper are supported."],
  ["Back up a standalone tablet", "Settings → Backup → Back up and share. Save the file to Google Drive or email it to yourself daily."],
  ["Restore a backup", "Settings → Backup → Restore. The app checks the file first and keeps a copy of the current data before replacing it."],
];

const PLATFORMS = [
  { id: "windows", key: "windows", title: "AsensoPro for Windows", sub: "Windows 10 or 11 (64-bit) · USB/Bluetooth printers & barcode scanners · Offline SQLite ledger" },
  { id: "mac", key: "macos", title: "AsensoPro for Mac", sub: "macOS 12 Monterey or later · Apple Silicon & Intel · Full POS and reports" },
  { id: "android", key: "android", title: "AsensoPro for Android", sub: "Android 8 or later · Tablets & phones · Offline sales through brownouts" },
  { id: "ios", key: "ios", title: "AsensoPro for iPhone & iPad", sub: "iOS & iPadOS 15 or later · Table ordering, bookings & owner reports" },
];

function DownloadsContent({ signedIn }: { signedIn: boolean }) {
  const latest = useApi<any[]>("/app/versions/latest");
  const history = useApi<any[]>("/app/versions/history");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Download center"
        description="Run AsensoPro in any browser right away, or set up the offline POS app on your counter devices."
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
          return (
            <div key={p.id} id={p.id} className="scroll-mt-24 rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-navy">{p.title}</h3>
                  <p className="mt-1 text-xs text-stone-600">{p.sub}</p>
                </div>
                {rel && <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-navy">v{rel.version}</span>}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Link href={signedIn ? "/pos" : "/register"} className="inline-flex min-h-10 items-center rounded-xl bg-navy px-4 text-xs font-semibold text-white">
                  {signedIn ? "Open Web POS now" : "Create account & open Web POS"}
                </Link>
                {rel?.download_url && rel.download_url.startsWith("http") && (
                  <a href={rel.download_url} className="text-xs font-semibold text-emerald-800 underline">Download installer</a>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <Card title="Latest versions">
        <Table rows={latest.data} empty="No releases published yet" columns={[{ key: "platform", header: "Platform" }, { key: "version", header: "Version" }, { key: "min_supported", header: "Oldest supported" }, { key: "released_at", header: "Released", render: (r) => manilaTime(r.released_at) }, { key: "download_url", header: "", render: (r) => (r.download_url ? <Link className="text-emerald-800 underline" href={signedIn ? r.download_url : "/register"}>{r.download_url === "/pos" ? "Open Web POS" : "Download"}</Link> : "Store listing pending") }]} />
      </Card>
      <Card title="Guides">
        <dl className="space-y-3 text-sm">{GUIDES.map(([t, d]) => <div key={t}><dt className="font-medium">{t}</dt><dd className="text-stone-600">{d}</dd></div>)}</dl>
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
