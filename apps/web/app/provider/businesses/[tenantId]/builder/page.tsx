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
import { INDUSTRIES, INDUSTRY_BY_ID, MODULES, MODULE_BY_ID, TAB_LABELS, availableTabs, industryLabel, resolveTabs, type Brand, type ModuleGroup, type TabId } from "@precodes/core";
import { api, useApi } from "@/lib/api";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Skeleton, useToast } from "@/components/ui";

interface Config {
  business: { name: string; businessType: string; industry: string | null; industryLabel: string | null };
  modules: string[];
  tabletLayout: string[] | null;
  tabs: TabId[];
  brand: Brand;
  brandLocked?: boolean;
  slug?: string;
}
interface Template { id: string; name: string; description: string | null; industry: string | null; modules: string[]; tablet_layout: string[] | null }

const GROUPS: ModuleGroup[] = ["Selling", "Food service", "Bookings and services", "Stock", "Health", "Stay", "Channels"];
const NAVY = "#02205F";
const ORANGE = "#FC5E00";

/**
 * Business Builder. Drag modules from the library onto the business, drag
 * tablet tabs into the order the counter staff will see, set the business's
 * own name, colors and logo, and save the setup as a template. Every drag
 * has a button alternative for touch screens and keyboards.
 */
export default function BusinessBuilder() {
  const { tenantId } = useParams<{ tenantId: string }>();
  const toast = useToast();
  const cfg = useApi<Config>(`/provider/businesses/${tenantId}/config`);
  const templates = useApi<Template[]>("/provider/templates");
  const [modules, setModules] = useState<string[]>([]);
  const [layout, setLayout] = useState<TabId[]>([]);
  const [brand, setBrand] = useState<Brand>({});
  const [locked, setLocked] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [over, setOver] = useState<"on" | "off" | null>(null);
  const [dragTab, setDragTab] = useState<TabId | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [tplName, setTplName] = useState("");

  useEffect(() => {
    if (!cfg.data) return;
    setModules(cfg.data.modules);
    setLayout(cfg.data.tabs);
    setBrand(cfg.data.brand ?? {});
    setLocked(!!cfg.data.brandLocked);
    setDirty(false);
  }, [cfg.data]);

  const touch = () => setDirty(true);
  const tabs = useMemo(() => resolveTabs(modules, layout), [modules, layout]);
  const hiddenTabs = useMemo(() => availableTabs(modules).filter((t) => !tabs.includes(t)), [modules, tabs]);

  const addModule = (id: string) => {
    if (modules.includes(id)) return;
    const next = [...modules, id];
    setModules(next);
    // A module that brings a tab puts it on the tablet right away, before Settings.
    const t = MODULE_BY_ID[id]?.tab;
    if (t && !layout.includes(t)) setLayout((l) => [...l.filter((x) => x !== "settings"), t, ...(l.includes("settings") ? (["settings"] as TabId[]) : [])]);
    touch();
  };
  const removeModule = (id: string) => {
    setModules(modules.filter((m) => m !== id));
    touch();
  };
  const moveTab = (t: TabId, to: number) => {
    const rest = tabs.filter((x) => x !== t);
    rest.splice(Math.max(0, Math.min(to, rest.length)), 0, t);
    setLayout(rest);
    touch();
  };
  const hideTab = (t: TabId) => {
    if (t === "sell" || t === "settings") return;
    setLayout(tabs.filter((x) => x !== t));
    touch();
  };
  const showTab = (t: TabId) => {
    setLayout([...tabs.filter((x) => x !== "settings"), t, "settings"]);
    touch();
  };
  const applyModules = (mods: string[], lay: string[] | null) => {
    setModules(mods.filter((m) => MODULE_BY_ID[m]));
    setLayout(resolveTabs(mods, lay) as TabId[]);
    touch();
  };

  const save = async () => {
    setSaving(true);
    try {
      await api(`/provider/businesses/${tenantId}/config`, { method: "PUT", body: { modules, tabletLayout: tabs, brand, brandLocked: locked } });
      toast("Saved. The business's tablets pick it up at their next sync.");
      setDirty(false);
      cfg.reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  };
  const saveTemplate = async () => {
    try {
      await api("/provider/templates", { body: { name: tplName, industry: cfg.data?.business.industry, modules, tabletLayout: tabs } });
      toast(`Template "${tplName}" saved`);
      setSaveOpen(false);
      setTplName("");
      templates.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const onLogo = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 200_000) return toast("Logo must be under 200 KB. Export a smaller PNG.", true);
    const r = new FileReader();
    r.onload = () => {
      setBrand({ ...brand, logo: String(r.result) });
      touch();
    };
    r.readAsDataURL(f);
  };

  if (!cfg.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-72" />
        <div className="grid gap-4 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-96" />)}</div>
      </div>
    );
  }

  const b = cfg.data.business;
  const primary = brand.primary ?? NAVY;
  const accent = brand.accent ?? ORANGE;
  const library = MODULES.filter((m) => !modules.includes(m.id));

  return (
    <div className="space-y-6 pb-24">
      <PageHeader
        title="Business Builder"
        description={`${b.name}, ${industryLabel(b.industry, b.industryLabel, b.businessType)}. Drag features on or off, arrange the tablet tabs, and set this business's own look.`}
        actions={<Link href="/provider/businesses" className="text-sm text-navy underline">Back to businesses</Link>}
      />

      <Card title="Start from a template">
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="min-h-11 rounded-xl border border-stone-300 bg-white px-3 text-sm"
            defaultValue=""
            onChange={(e) => {
              const v = e.target.value;
              e.target.value = "";
              if (v.startsWith("tpl:")) {
                const t = templates.data?.find((x) => x.id === v.slice(4));
                if (t) applyModules(t.modules, t.tablet_layout);
              } else if (v.startsWith("ind:")) {
                const i = INDUSTRY_BY_ID[v.slice(4)];
                if (i) applyModules(i.modules, null);
              }
            }}
            aria-label="Apply a template"
          >
            <option value="" disabled>Apply a template…</option>
            {!!templates.data?.length && <optgroup label="Your templates">{templates.data.map((t) => <option key={t.id} value={`tpl:${t.id}`}>{t.name}</option>)}</optgroup>}
            <optgroup label="Starter setups">{INDUSTRIES.filter((i) => i.id !== "custom").map((i) => <option key={i.id} value={`ind:${i.id}`}>{i.label}</option>)}</optgroup>
          </select>
          <Button variant="secondary" onClick={() => setSaveOpen(true)}>Save this setup as a template</Button>
          <span className="text-sm text-stone-500">Applying a template replaces the features and tabs below. Nothing is saved until you press Save.</span>
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1fr_1fr_340px]">
        {/* Library */}
        <section
          className={`rounded-2xl border-2 border-dashed p-4 transition ${over === "off" ? "border-accent bg-orange-50" : "border-transparent bg-white/50"}`}
          onDragOver={(e) => { e.preventDefault(); setOver("off"); }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/module"); if (id) removeModule(id); }}
          aria-label="Feature library"
        >
          <h2 className="font-bold text-navy">Feature library</h2>
          <p className="mb-3 text-sm text-stone-600">Drag a feature to the right, or press Add.</p>
          {GROUPS.map((g) => {
            const items = library.filter((m) => m.group === g);
            if (!items.length) return null;
            return (
              <div key={g} className="mb-4">
                <p className="mb-2 text-xs font-semibold text-stone-500">{g}</p>
                <div className="space-y-2">
                  {items.map((m) => (
                    <div key={m.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/module", m.id)} className="group flex cursor-grab items-center gap-3 rounded-xl border border-stone-200 bg-white p-3 transition hover:border-navy/40 hover:shadow-sm active:cursor-grabbing">
                      <span className="text-stone-300 group-hover:text-stone-500" aria-hidden="true">⠿</span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-navy">{m.label}{m.tab && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-navy">adds {TAB_LABELS[m.tab]} tab</span>}</div>
                        <div className="text-xs text-stone-500">{m.description}</div>
                      </div>
                      <button onClick={() => addModule(m.id)} className="rounded-lg px-2 py-1 text-sm font-semibold text-navy hover:bg-emerald-50" aria-label={`Add ${m.label}`}>Add</button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          {!library.length && <p className="text-sm text-stone-500">Every feature is already on.</p>}
        </section>

        {/* Enabled */}
        <section
          className={`rounded-2xl border-2 border-dashed p-4 transition ${over === "on" ? "border-accent bg-orange-50" : "border-navy/20 bg-white"}`}
          onDragOver={(e) => { e.preventDefault(); setOver("on"); }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/module"); if (id) addModule(id); }}
          aria-label="Features this business has"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-navy">On for {b.name}</h2>
            <Badge tone="good">{modules.length} features</Badge>
          </div>
          <p className="mb-3 text-sm text-stone-600">Selling, sales history, shifts, products, stock and reports are always on.</p>
          {modules.length === 0 && <div className="grid h-40 place-items-center rounded-xl bg-stone-50 text-sm text-stone-500">Drop features here</div>}
          <div className="space-y-2">
            {modules.map((id) => {
              const m = MODULE_BY_ID[id];
              if (!m) return null;
              return (
                <div key={id} draggable onDragStart={(e) => e.dataTransfer.setData("text/module", id)} className="ap-fade flex cursor-grab items-center gap-3 rounded-xl border border-navy/20 bg-emerald-50/60 p-3 active:cursor-grabbing">
                  <span className="text-navy/40" aria-hidden="true">⠿</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-navy">{m.label}</div>
                    <div className="text-xs text-stone-500">{m.group}{m.tab ? `, ${TAB_LABELS[m.tab]} tab` : ""}</div>
                  </div>
                  <button onClick={() => removeModule(id)} className="rounded-lg px-2 py-1 text-sm text-stone-500 hover:bg-white hover:text-red-700" aria-label={`Remove ${m.label}`}>Remove</button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Tabs, brand, preview */}
        <div className="space-y-6">
          <Card title="Tablet and phone tabs">
            <p className="mb-3 text-sm text-stone-600">Drag to reorder. The first four show on phones; the rest go under More.</p>
            <ol className="space-y-1.5">
              {tabs.map((t, i) => (
                <li
                  key={t}
                  draggable
                  onDragStart={() => setDragTab(t)}
                  onDragEnd={() => setDragTab(null)}
                  onDragOver={(e) => { e.preventDefault(); if (dragTab && dragTab !== t) moveTab(dragTab, i); }}
                  className={`flex cursor-grab items-center gap-2 rounded-xl border px-3 py-2 text-sm transition ${dragTab === t ? "border-accent bg-orange-50" : "border-stone-200 bg-white"}`}
                >
                  <span className="w-5 text-right text-xs tabular-nums text-stone-400">{i + 1}</span>
                  <span className="text-stone-300" aria-hidden="true">⠿</span>
                  <span className="flex-1 font-semibold text-navy">{TAB_LABELS[t]}{i >= 4 && <span className="ml-2 text-xs font-normal text-stone-500">under More on phones</span>}</span>
                  <button className="px-1 text-stone-500 hover:text-navy disabled:opacity-30" disabled={i === 0} onClick={() => moveTab(t, i - 1)} aria-label={`Move ${TAB_LABELS[t]} up`}>↑</button>
                  <button className="px-1 text-stone-500 hover:text-navy disabled:opacity-30" disabled={i === tabs.length - 1} onClick={() => moveTab(t, i + 1)} aria-label={`Move ${TAB_LABELS[t]} down`}>↓</button>
                  {t !== "sell" && t !== "settings" && <button className="px-1 text-xs text-stone-500 hover:text-red-700" onClick={() => hideTab(t)}>Hide</button>}
                </li>
              ))}
            </ol>
            {hiddenTabs.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2 text-sm">
                <span className="text-stone-500">Hidden:</span>
                {hiddenTabs.map((t) => <button key={t} onClick={() => showTab(t)} className="rounded-full border border-stone-300 px-3 py-1 hover:border-navy">+ {TAB_LABELS[t]}</button>)}
              </div>
            )}
          </Card>

          <Card title="White label">
            <div className="space-y-3">
              <Field label="Name shown in the app" hint="Leave empty to use the business name"><Input value={brand.displayName ?? ""} placeholder={b.name} onChange={(e) => { setBrand({ ...brand, displayName: e.target.value }); touch(); }} maxLength={60} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-sm font-medium text-stone-700">Main color
                  <div className="mt-1 flex items-center gap-2"><input type="color" value={primary} onChange={(e) => { setBrand({ ...brand, primary: e.target.value }); touch(); }} className="h-10 w-12 cursor-pointer rounded-lg border border-stone-300" /><span className="font-mono text-xs">{primary}</span></div>
                </label>
                <label className="text-sm font-medium text-stone-700">Accent
                  <div className="mt-1 flex items-center gap-2"><input type="color" value={accent} onChange={(e) => { setBrand({ ...brand, accent: e.target.value }); touch(); }} className="h-10 w-12 cursor-pointer rounded-lg border border-stone-300" /><span className="font-mono text-xs">{accent}</span></div>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {brand.logo ? <img src={brand.logo} alt="Business logo" className="h-12 w-12 rounded-xl border border-stone-200 object-contain" /> : <div className="grid h-12 w-12 place-items-center rounded-xl bg-stone-100 text-xs text-stone-500">Logo</div>}
                <label className="cursor-pointer rounded-xl border border-stone-300 px-3 py-2 text-sm font-semibold text-navy hover:border-navy">
                  Upload logo
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => onLogo(e.target.files?.[0])} />
                </label>
                {(brand.logo || brand.primary || brand.accent || brand.displayName) && <button className="text-sm text-stone-500 underline" onClick={() => { setBrand({}); touch(); }}>Use AsensoPro look</button>}
              </div>
              <label className="mt-3 flex min-h-11 items-center gap-3 rounded-xl bg-page px-3 text-sm"><input type="checkbox" className="size-5" checked={locked} onChange={(e) => { setLocked(e.target.checked); touch(); }} /> Lock the look so the owner cannot change it</label>
              {cfg.data?.slug && <p className="mt-2 text-xs text-stone-500">Staff login: {typeof window !== "undefined" ? window.location.host : "asensopro.pages.dev"}/{cfg.data.slug}/login</p>}
              <p className="text-xs text-stone-500">Receipts and screens still say "Powered by AsensoPro".</p>
            </div>
          </Card>

          <Card title="Preview">
            <div className="mx-auto w-[260px] overflow-hidden rounded-[28px] border-[6px] border-stone-900 bg-[#F2F4F8] shadow-xl">
              <div className="flex items-center gap-2 bg-white px-3 py-2.5" style={{ borderBottom: "1px solid #D5DBE6" }}>
                {brand.logo ? <img src={brand.logo} alt="" className="h-7 w-7 rounded-md object-contain" /> : <img src="/mark-192.png" alt="" className="h-7 w-7" />}
                <span className="flex-1 truncate text-sm font-bold" style={{ color: primary }}>{brand.displayName || b.name}</span>
                <span className="grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold" style={{ background: accent, color: primary }}>JD</span>
              </div>
              <div className="grid grid-cols-2 gap-2 p-2.5">
                {["Item one", "Item two", "Item three", "Item four"].map((x, i) => (
                  <div key={x} className="rounded-xl bg-white p-2" style={{ border: `1px solid ${i === 0 ? primary : "#D5DBE6"}` }}>
                    <div className="h-12 rounded-lg" style={{ background: i % 2 ? "#FFE6D6" : "#DCE4F5" }} />
                    <div className="mt-1.5 text-[11px] font-semibold text-stone-700">{x}</div>
                    <div className="text-[11px] font-bold" style={{ color: primary }}>₱{(i + 1) * 45}.00</div>
                  </div>
                ))}
              </div>
              <div className="mx-2.5 mb-2 flex items-center rounded-xl px-3 py-2 text-[12px] font-bold text-white" style={{ background: primary }}>
                <span className="mr-2 rounded-full px-1.5" style={{ background: accent }}>2</span>View cart<span className="ml-auto">₱135.00</span>
              </div>
              <div className="grid grid-cols-5 border-t border-stone-200 bg-white py-1.5 text-center text-[10px]">
                {[...tabs.slice(0, 4), ...(tabs.length > 4 ? (["more"] as const) : [])].map((t, i) => (
                  <div key={t} className={i === 0 ? "font-bold" : "text-stone-500"} style={i === 0 ? { color: primary } : undefined}>
                    <div className="mx-auto mb-0.5 h-4 w-8 rounded-full" style={{ background: i === 0 ? "#DCE4F5" : "transparent" }} />
                    {t === "more" ? "More" : TAB_LABELS[t as TabId]}
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>
      </div>

      <div className={`fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 border-t md:bottom-0 border-stone-200 bg-white/90 px-4 py-3 backdrop-blur-md transition md:left-64 ${dirty ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-full opacity-0"}`}>
        <div className="mx-auto flex max-w-7xl items-center gap-3">
          <span className="text-sm font-medium text-navy">Unsaved changes for {b.name}</span>
          <Button variant="secondary" className="ml-auto" onClick={() => cfg.reload()}>Discard</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </div>
      </div>

      <Modal open={saveOpen} title="Save as template" onClose={() => setSaveOpen(false)} footer={<Button onClick={saveTemplate} disabled={tplName.trim().length < 2}>Save template</Button>}>
        <p className="text-sm text-stone-600">Saves the {modules.length} features and the tab order. Branding stays with this business.</p>
        <Field label="Template name"><Input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Hardware store with delivery" autoFocus /></Field>
      </Modal>
    </div>
  );
}
