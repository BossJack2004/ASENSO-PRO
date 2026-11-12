/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

const TONE: Record<string, string> = { info: "border-navy/20 bg-white", warning: "border-amber-300 bg-amber-50", new: "border-accent/40 bg-accent/10" };

/** Messages from Precodes on top of every business page, until the person closes them. */
export function Announcements() {
  const [items, setItems] = useState<{ id: string; title: string; body: string; tone: string }[]>([]);
  useEffect(() => {
    api<typeof items>("/announcements").then(setItems).catch(() => undefined);
  }, []);
  if (!items.length) return null;
  return (
    <div className="mb-4 space-y-2">
      {items.map((a) => (
        <div key={a.id} role="status" className={`ap-fade flex items-start gap-3 rounded-2xl border p-3 text-sm ${TONE[a.tone] ?? TONE.info}`}>
          <div className="min-w-0 flex-1"><p className="font-semibold text-navy">{a.title}</p><p className="whitespace-pre-line text-slate-700">{a.body}</p></div>
          <button aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-black/5" onClick={() => { setItems(items.filter((x) => x.id !== a.id)); api(`/announcements/${a.id}/dismiss`, { body: {} }).catch(() => undefined); }}>✕</button>
        </div>
      ))}
    </div>
  );
}
