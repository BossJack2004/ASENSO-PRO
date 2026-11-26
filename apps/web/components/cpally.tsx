/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { manilaToday, peso } from "@/lib/format";
import { Badge, Button, Card, Field, Input, useToast } from "@/components/ui";
import { useMe } from "@/components/me";

interface Status {
  connected: boolean;
  canManage: boolean;
  status?: "connected" | "error" | "paused";
  keyHint?: string;
  markVerified?: boolean;
  sendFrom?: string;
  lastSuccessAt?: string | null;
  lastError?: string | null;
  counts?: { sent: number; sentToday: number; sentTodayAmount: number; waiting: number; attention: number };
  problems?: { id: string; kind: string; doc_number: string; status: string; attempts: number; last_error: string | null; request_id: string | null; next_attempt_at: string | null }[];
  recent?: { id: string; kind: string; doc_number: string; status: string; amount: number; external_number: string | null; review_status: string | null; updated_at: string }[];
}

const KIND = { sale: "Sale", void: "Void", refund: "Refund (credit memo)" } as const;
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "never");

/**
 * The CPAlly connection on the Taxes page: paste the key once, then every sale,
 * void and refund goes to the business's CPAlly books by itself.
 */
export function CpallyPanel() {
  const s = useApi<Status>("/accounting/cpally", { live: 30_000 });
  const toast = useToast();
  const [key, setKey] = useState("");
  const [from, setFrom] = useState(manilaToday());
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = s.data;

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    setError(null);
    try {
      const r: any = await fn();
      if (ok) toast(ok);
      else if (r?.message) toast(r.message);
      s.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!d) return <Card title="CPAlly books"><p className="text-sm text-stone-500">Loading…</p></Card>;

  if (!d.connected) {
    return (
      <Card title="Send sales to CPAlly">
        <p className="text-sm text-stone-600">
          Connect your CPAlly account and every sale, void and refund goes to your CPAlly books by itself. CPAlly does the VAT, invoice numbers and BIR reports. Nothing is sent before you connect.
        </p>
        {d.canManage ? (
          <form
            className="mt-4 grid gap-3 md:grid-cols-[2fr_1fr]"
            onSubmit={(e) => {
              e.preventDefault();
              if (!key.trim()) return setError("Paste the CPAlly API key.");
              run(() => api("/accounting/cpally", { method: "PUT", body: { apiKey: key.trim(), sendFrom: from, markVerified: verified } }));
              setKey("");
            }}
          >
            <Field label="CPAlly API key" hint="In CPAlly: Developers, API Keys, Create key. Tick Create sales, Void sales and Credit memos. Starts with cpk_live_.">
              <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="cpk_live_…" autoComplete="off" spellCheck={false} />
            </Field>
            <Field label="Send sales from" hint="Sales made on and after this day are sent.">
              <Input type="date" value={from} max={manilaToday()} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <label className="flex items-start gap-2 text-sm text-stone-700 md:col-span-2">
              <input type="checkbox" className="mt-1" checked={verified} onChange={(e) => setVerified(e.target.checked)} />
              <span>
                Save them as <b>Verified</b> in CPAlly, so they count for BIR right away.
                <span className="block text-xs text-stone-500">Leave this off if your bookkeeper checks sales in CPAlly first. You can change it later.</span>
              </span>
            </label>
            {error && <p className="text-sm text-red-700 md:col-span-2">{error}</p>}
            <div className="md:col-span-2"><Button disabled={busy}>{busy ? "Checking the key with CPAlly…" : "Connect CPAlly"}</Button></div>
          </form>
        ) : (
          <p className="mt-3 text-sm text-stone-500">Ask the owner to connect CPAlly here.</p>
        )}
      </Card>
    );
  }

  const c = d.counts!;
  const tone = d.status === "error" ? "bad" : d.status === "paused" ? "warn" : c.attention > 0 ? "warn" : "good";
  const label = d.status === "error" ? "Not sending" : d.status === "paused" ? "Paused" : c.attention > 0 ? "Needs a look" : c.waiting > 0 ? "Sending" : "Up to date";
  return (
    <Card
      title="CPAlly books"
      actions={
        <>
          <Badge tone={tone}>{label}</Badge>
          <Button variant="secondary" disabled={busy} onClick={() => run(() => api("/accounting/cpally/run", { method: "POST" }), "Sent what was waiting.")}>Send now</Button>
        </>
      }
    >
      {d.status === "error" && d.lastError && <p className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{d.lastError}</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Sent today" value={String(c.sentToday)} note={peso(c.sentTodayAmount)} />
        <Tile label="Waiting to send" value={String(c.waiting)} note="Goes within a minute" />
        <Tile label="Needs a look" value={String(c.attention)} note={c.attention ? "See below" : "Nothing"} warn={c.attention > 0} />
        <Tile label="Sent in all" value={String(c.sent)} note={`Last sent ${when(d.lastSuccessAt)}`} />
      </div>

      {d.problems && d.problems.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold text-navy">Needs a look</h3>
          <ul className="mt-2 divide-y divide-stone-100 rounded-xl border border-stone-200">
            {d.problems.map((p) => (
              <li key={p.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm">
                  <b>{KIND[p.kind as keyof typeof KIND] ?? p.kind} {p.doc_number}</b>
                  <span className="block text-stone-600">{p.last_error}</span>
                  {p.status === "retry" && <span className="block text-xs text-stone-500">CPAlly was busy. Trying again {when(p.next_attempt_at)}.</span>}
                </div>
                <Button variant="secondary" disabled={busy} onClick={() => run(() => api(`/accounting/cpally/exports/${p.id}/retry`, { method: "POST" }), "Tried again.")}>Try again</Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {d.recent && d.recent.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <h3 className="text-sm font-semibold text-navy">Latest sent</h3>
          <table className="mt-2 w-full min-w-[480px] text-sm">
            <thead className="text-left text-xs text-stone-500">
              <tr><th className="py-1">Receipt</th><th>What</th><th className="text-right">Amount</th><th>In CPAlly</th><th>When</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {d.recent.map((r) => (
                <tr key={r.id}>
                  <td className="py-1.5 font-medium">{r.doc_number}</td>
                  <td>{KIND[r.kind as keyof typeof KIND] ?? r.kind}{r.status === "skipped" ? " (nothing to send)" : ""}</td>
                  <td className="text-right tabular-nums">{peso(r.amount)}</td>
                  <td>{r.external_number ?? "–"}{r.review_status === "pending" ? " (waiting for review)" : ""}</td>
                  <td className="text-stone-500">{when(r.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {d.canManage && (
        <div className="mt-5 flex flex-col gap-3 border-t border-stone-200 pt-4 text-sm sm:flex-row sm:flex-wrap sm:items-center">
          <span className="text-stone-600">Key {d.keyHint} · sending sales from {d.sendFrom?.slice(0, 10)}</span>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={!!d.markVerified} disabled={busy} onChange={(e) => run(() => api("/accounting/cpally", { method: "PUT", body: { markVerified: e.target.checked } }), e.target.checked ? "New sales will be saved Verified in CPAlly." : "New sales will wait for checking in CPAlly.")} />
            Save as Verified (counts for BIR right away)
          </label>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <Button variant="ghost" disabled={busy} onClick={() => run(() => api("/accounting/cpally/test", { method: "POST" }))}>Check key</Button>
            <Button variant="ghost" disabled={busy} onClick={() => run(() => api("/accounting/cpally", { method: "PUT", body: { paused: d.status !== "paused" } }), d.status === "paused" ? "Sending again." : "Paused. Sales wait here until you resume.")}>{d.status === "paused" ? "Resume" : "Pause"}</Button>
            <Button variant="danger" disabled={busy} onClick={() => confirm("Disconnect CPAlly? The key is deleted. What was sent stays in CPAlly.") && run(() => api("/accounting/cpally", { method: "DELETE" }), "CPAlly disconnected.")}>Disconnect</Button>
          </div>
          <ReplaceKey busy={busy} onSave={(k) => run(() => api("/accounting/cpally", { method: "PUT", body: { apiKey: k } }))} />
        </div>
      )}
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
    </Card>
  );
}

function ReplaceKey({ busy, onSave }: { busy: boolean; onSave: (k: string) => void }) {
  const [open, setOpen] = useState(false);
  const [k, setK] = useState("");
  if (!open) return <button className="text-left text-sm text-navy underline sm:basis-full" onClick={() => setOpen(true)}>Use a new key</button>;
  return (
    <form className="flex w-full flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); if (k.trim()) { onSave(k.trim()); setK(""); setOpen(false); } }}>
      <Input value={k} onChange={(e) => setK(e.target.value)} placeholder="cpk_live_…" autoComplete="off" spellCheck={false} />
      <Button disabled={busy}>Save key</Button>
    </form>
  );
}

function Tile({ label, value, note, warn }: { label: string; value: string; note?: string; warn?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${warn ? "border-amber-300 bg-amber-50" : "border-stone-200 bg-stone-50"}`}>
      <div className="text-xs text-stone-500">{label}</div>
      <div className="text-2xl font-bold tabular-nums text-navy">{value}</div>
      {note && <div className="text-xs text-stone-500">{note}</div>}
    </div>
  );
}

/**
 * One line on Reports, Download data, X/Z readings and Expenses: are the books in CPAlly up to date?
 * Expenses say plainly that CPAlly's API takes sales only.
 */
export function CpallyStrip({ page }: { page?: "expenses" }) {
  const s = useApi<Status>("/accounting/cpally", { live: 60_000 });
  const { modules } = useMe();
  // The full panel is on Taxes; plans without Taxes have it under Integrations.
  const href = modules.includes("taxes") ? "/tax#cpally" : "/integrations#cpally";
  const d = s.data;
  if (!d) return null;
  if (!d.connected) {
    if (!d.canManage) return null;
    return (
      <div className="flex flex-col gap-1 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <span className="text-stone-600">Keep your BIR books in CPAlly without typing sales twice.</span>
        <Link href={href} className="font-semibold text-navy underline">Connect CPAlly</Link>
      </div>
    );
  }
  const c = d.counts!;
  const bad = d.status === "error" || c.attention > 0;
  return (
    <div className={`flex flex-col gap-1 rounded-2xl border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${bad ? "border-amber-300 bg-amber-50" : "border-stone-200 bg-white"}`}>
      <span className="text-stone-700">
        <b className="text-navy">CPAlly:</b>{" "}
        {d.status === "error"
          ? "not sending. Open it to fix the key."
          : d.status === "paused"
            ? "paused."
            : `${c.sentToday} sale${c.sentToday === 1 ? "" : "s"} sent today (${peso(c.sentTodayAmount)})${c.waiting ? `, ${c.waiting} waiting` : ", up to date"}${c.attention ? `, ${c.attention} need a look` : ""}.`}
        {page === "expenses" && <span className="block text-xs text-stone-500">CPAlly takes sales, voids and refunds from AsensoPro. Record expenses and bills in CPAlly itself.</span>}
      </span>
      <Link href={href} className="font-semibold text-navy underline">Open</Link>
    </div>
  );
}
