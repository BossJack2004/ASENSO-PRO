/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useEffect, useState } from "react";
import { DISPLAY_CHANNEL, type DisplayState } from "@/lib/customer-display";
import { peso } from "@/lib/format";

/** Customer-facing screen. Open it from the web POS, then drag it to the second monitor and press F11. */
export default function CustomerDisplay() {
  const [s, setS] = useState<DisplayState | null>(null);
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(DISPLAY_CHANNEL);
    ch.onmessage = (e) => setS(e.data as DisplayState);
    ch.postMessage({ hello: true });
    return () => ch.close();
  }, []);

  const shell = "flex min-h-screen flex-col bg-navy text-white";
  if (!s) {
    return (
      <main className={`${shell} items-center justify-center p-8 text-center`}>
        <img src="/mark-192.png" alt="" width={96} height={96} className="mb-6 rounded-2xl bg-white p-2" />
        <h1 className="text-3xl font-bold">Customer screen</h1>
        <p className="mt-3 max-w-md text-white/70">Keep this window open next to the Web POS. Move it to the screen your customers see, then press F11 for full screen.</p>
      </main>
    );
  }
  if (s.paid) {
    return (
      <main className={`${shell} items-center justify-center p-8 text-center`}>
        <p className="text-2xl text-white/70">{s.business}</p>
        <h1 className="mt-4 text-6xl font-extrabold">Salamat po!</h1>
        <p className="mt-6 text-3xl">Total {peso(s.paid.total)}</p>
        {s.paid.change > 0 && <p className="mt-2 text-4xl font-bold text-[#FC5E00]">Sukli {peso(s.paid.change)}</p>}
      </main>
    );
  }
  if (s.lines.length === 0) {
    return (
      <main className={`${shell} items-center justify-center p-8 text-center`}>
        <h1 className="text-5xl font-extrabold">{s.business}</h1>
        <p className="mt-4 text-2xl text-white/70">Welcome! Mabuhay!</p>
      </main>
    );
  }
  return (
    <main className={`${shell} p-6 sm:p-10`}>
      <p className="text-xl text-white/70">{s.business}</p>
      <ul className="mt-6 flex-1 space-y-3 overflow-auto text-2xl">
        {s.lines.map((l, i) => (
          <li key={i} className="flex justify-between gap-6 border-b border-white/10 pb-3">
            <span>{l.qty !== 1 && <span className="text-white/60">{Number.isInteger(l.qty) ? l.qty : l.qty.toFixed(2)} × </span>}{l.name}</span>
            <span className="tabular-nums">{peso(l.amount)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex items-baseline justify-between rounded-2xl bg-white/10 p-6">
        <span className="text-3xl">Total</span>
        <span className="text-6xl font-extrabold tabular-nums">{peso(s.total)}</span>
      </div>
      <p className="mt-4 text-center text-lg text-white/60">Cash · GCash · Maya · Card</p>
    </main>
  );
}
