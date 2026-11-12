/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { manilaTime } from "@/lib/format";
import { Button } from "@/components/ui";

/** Messages on a support ticket, oldest first, with a reply box. */
export function Thread({ first, messages, onSend, mine, children }: { first: { body: string; created_at: string }; messages: { id: string; body: string; from_provider: number; author?: string; created_at: string }[]; onSend: (body: string) => Promise<void>; mine: "provider" | "business"; children?: React.ReactNode }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const bubble = (fromProvider: boolean, who: string, text: string, at: string, key: string) => {
    const own = fromProvider === (mine === "provider");
    return (
      <li key={key} className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${own ? "ml-auto bg-navy text-white" : "bg-page text-slate-900"}`}>
        <p className={`mb-0.5 text-xs ${own ? "text-white/70" : "text-slate-500"}`}>{who}, {manilaTime(at)}</p>
        <p className="whitespace-pre-line">{text}</p>
      </li>
    );
  };
  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {bubble(false, "Business", first.body, first.created_at, "first")}
        {messages.map((m) => bubble(!!m.from_provider, m.from_provider ? `Precodes${m.author ? `, ${m.author}` : ""}` : m.author ?? "Business", m.body, m.created_at, m.id))}
      </ul>
      <textarea className="w-full rounded-xl border border-stone-300 p-3 text-sm" rows={3} placeholder="Write a reply" value={body} onChange={(e) => setBody(e.target.value)} aria-label="Reply" />
      <div className="flex flex-wrap items-center justify-end gap-2">
        {children}
        <Button disabled={!body.trim() || busy} onClick={async () => { setBusy(true); try { await onSend(body.trim()); setBody(""); } finally { setBusy(false); } }}>Send reply</Button>
      </div>
    </div>
  );
}
