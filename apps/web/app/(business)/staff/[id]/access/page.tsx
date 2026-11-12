/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ACCESS_PRESETS, OWNER_ONLY, cardsFor, cardsOn, type AccessCard } from "@precodes/core";
import { api, useApi } from "@/lib/api";
import { useMe } from "@/components/me";
import { Badge, Button, PageHeader, Skeleton, useToast } from "@/components/ui";

interface Access {
  user: { id: string; full_name: string; email: string };
  role: { id: string; name: string; system_role: string | null } | null;
  isOwner: boolean;
  rolePermissions: string[];
  overrides: { permission_code: string; granted: number }[];
  effective: string[];
}

const GROUPS: AccessCard["group"][] = ["Selling", "Cash and shifts", "Stock", "People", "Reports", "Restaurant", "Bookings", "Hotel", "Delivery"];

/**
 * The owner drags features between "Can use" and "Cannot use" for one staff
 * member. Each card is a set of permissions; saving sends the full list and
 * the API stores the difference from the person's role.
 */
export default function StaffAccess() {
  const { id } = useParams<{ id: string }>();
  const { modules, me } = useMe();
  const toast = useToast();
  const acc = useApi<Access>(`/users/${id}/access`);
  const cards = useMemo(() => {
    const allCards = cardsFor(modules);
    if (!me || me.isOwner) return allCards;
    return allCards.filter((c) => c.permissions.every((p) => me.permissions.includes(p)));
  }, [modules, me]);
  const [on, setOn] = useState<Set<string>>(new Set());
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [over, setOver] = useState<"on" | "off" | null>(null);

  useEffect(() => {
    if (!acc.data) return;
    setOn(new Set(cardsOn(cards, acc.data.effective)));
    setDirty(false);
  }, [acc.data, cards]);

  const flip = (cardId: string, value: boolean) => {
    const n = new Set(on);
    value ? n.add(cardId) : n.delete(cardId);
    setOn(n);
    setDirty(true);
  };
  const preset = (ids: string[]) => {
    setOn(new Set(ids.filter((x) => cards.some((c) => c.id === x))));
    setDirty(true);
  };

  const save = async () => {
    if (!acc.data) return;
    // Keep permissions no card covers; replace everything the cards cover.
    const covered = new Set(cards.flatMap((c) => c.permissions as string[]));
    const keep = acc.data.effective.filter((p) => !covered.has(p) && !OWNER_ONLY.has(p as never));
    const add = cards.filter((c) => on.has(c.id)).flatMap((c) => c.permissions as string[]);
    setSaving(true);
    try {
      await api(`/users/${id}/access`, { method: "PUT", body: { permissions: [...new Set([...keep, ...add])] } });
      toast(`Saved. ${acc.data.user.full_name} has the new access now; terminals update at their next sync.`);
      acc.reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  };

  if (!acc.data) return <div className="space-y-4"><Skeleton className="h-9 w-64" /><div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-96" /><Skeleton className="h-96" /></div></div>;
  const a = acc.data;
  if (a.isOwner) return <PageHeader title={a.user.full_name} description="The owner always has full access." />;

  const column = (kind: "on" | "off") => {
    const list = cards.filter((c) => (kind === "on" ? on.has(c.id) : !on.has(c.id)));
    return (
      <section
        aria-label={kind === "on" ? "Can use" : "Cannot use"}
        onDragOver={(e) => { e.preventDefault(); setOver(kind); }}
        onDragLeave={() => setOver(null)}
        onDrop={(e) => { e.preventDefault(); setOver(null); const c = e.dataTransfer.getData("text/card"); if (c) flip(c, kind === "on"); }}
        className={`min-h-64 rounded-2xl border-2 border-dashed p-4 transition ${over === kind ? "border-accent bg-orange-50" : kind === "on" ? "border-navy/25 bg-white" : "border-transparent bg-white/50"}`}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold text-navy">{kind === "on" ? `${a.user.full_name.split(" ")[0]} can use` : "Cannot use"}</h2>
          <Badge tone={kind === "on" ? "good" : "neutral"}>{list.length}</Badge>
        </div>
        {list.length === 0 && <div className="grid h-32 place-items-center rounded-xl bg-stone-50 text-sm text-stone-500">{kind === "on" ? "Drag features here" : "Nothing left"}</div>}
        {GROUPS.map((g) => {
          const items = list.filter((c) => c.group === g);
          if (!items.length) return null;
          return (
            <div key={g} className="mb-3">
              <p className="mb-1.5 text-xs font-semibold text-stone-500">{g}</p>
              <div className="space-y-2">
                {items.map((c) => (
                  <div key={c.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/card", c.id)} className={`ap-fade flex cursor-grab items-center gap-3 rounded-xl border p-3 active:cursor-grabbing ${kind === "on" ? "border-navy/20 bg-emerald-50/60" : "border-stone-200 bg-white hover:border-navy/40"}`}>
                    <span className="text-stone-300" aria-hidden="true">⠿</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-navy">{c.label}</div>
                      <div className="text-xs text-stone-500">{c.description}</div>
                    </div>
                    <button onClick={() => flip(c.id, kind !== "on")} className={`rounded-lg px-2 py-1 text-sm font-semibold ${kind === "on" ? "text-stone-500 hover:text-red-700" : "text-navy hover:bg-emerald-50"}`}>{kind === "on" ? "Remove" : "Allow"}</button>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </section>
    );
  };

  return (
    <div className="space-y-6 pb-24">
      <PageHeader
        title={`Access for ${a.user.full_name}`}
        description={`${a.role?.name ?? "No role"}, ${a.user.email}. Drag a feature to the left to allow it, or to the right to take it away.`}
        actions={<Link href="/staff" className="text-sm text-navy underline">Back to staff</Link>}
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-stone-600">Quick start:</span>
        {ACCESS_PRESETS.map((p) => <button key={p.id} onClick={() => preset(p.cards)} className="rounded-full border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-navy hover:border-navy">{p.label}</button>)}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {column("on")}
        {column("off")}
      </div>
      <p className="text-sm text-stone-500">Only the owner can change business settings, staff and roles, branches, subscription, integrations and the audit log{me?.isOwner ? "" : ", and you can only give access you have yourself"}.</p>

      <div className={`fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 border-t md:bottom-0 border-stone-200 bg-white/90 px-4 py-3 backdrop-blur-md transition md:left-64 ${dirty ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-full opacity-0"}`}>
        <div className="mx-auto flex max-w-7xl items-center gap-3">
          <span className="text-sm font-medium text-navy">Unsaved changes for {a.user.full_name}</span>
          <Button variant="secondary" className="ml-auto" onClick={() => acc.reload()}>Discard</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save access"}</Button>
        </div>
      </div>
    </div>
  );
}
