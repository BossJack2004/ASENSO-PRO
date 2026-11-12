/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { contrastOnWhiteText, slugProblem } from "@precodes/core";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button, Card, ErrorText, Field, Input, Skeleton, useToast } from "@/components/ui";

interface Link {
  slug: string;
  loginUrl: string;
  name: string;
  brand: { displayName?: string; primary?: string; accent?: string; logo?: string };
  brandLocked: boolean;
}

/** Shrinks a picked image to at most 256 px so it fits the 200 KB limit. */
async function toLogo(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 256 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

/**
 * The owner's staff login link and the look of their login page and
 * dashboard: logo, name shown to staff, and two colors.
 */
export function LoginLinkCard() {
  const toast = useToast();
  const [link, setLink] = useState<Link | null>(null);
  const [slug, setSlug] = useState("");
  const [brand, setBrand] = useState<Link["brand"]>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Link>("/business/link").then((l) => {
      setLink(l);
      setSlug(l.slug);
      setBrand(l.brand ?? {});
    });
  }, []);

  if (!link) return <Card title="Staff login page"><Skeleton className="h-40" /></Card>;

  const typed = slug.trim().toLowerCase();
  const slugIssue = typed && typed !== link.slug ? slugProblem(typed) : null;
  const host = link.loginUrl.replace(/^https?:\/\//, "").replace(/\/[^/]+\/login$/, "");
  const primary = brand.primary ?? "#02205F";
  const accent = brand.accent ?? "#FC5E00";
  const tooLight = contrastOnWhiteText(primary) < 3;
  const shown = brand.displayName || link.name;

  const saveSlug = async () => {
    setError(null);
    try {
      const r = await api<{ slug: string; loginUrl: string }>("/business/link", { method: "PUT", body: { slug: typed } });
      setLink({ ...link, ...r });
      toast("Login link changed. The old link still works and opens the new one.");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const saveBrand = async () => {
    setError(null);
    setBusy(true);
    try {
      await api("/business/brand", { method: "PUT", body: { brand } });
      toast("Saved. Staff see the new look the next time a page opens.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const share = async () => {
    const text = `Sign in to ${shown} on AsensoPro: ${link.loginUrl}`;
    if (navigator.share) await navigator.share({ title: `${shown} staff login`, text, url: link.loginUrl }).catch(() => undefined);
    else {
      await navigator.clipboard?.writeText(link.loginUrl);
      toast("Link copied");
    }
  };

  return (
    <Card title="Staff login page">
      <div className="space-y-5">
        <div className="rounded-2xl bg-page p-4">
          <p className="text-sm text-slate-600">Your staff sign in here, not on the main AsensoPro login. It is in every staff account email.</p>
          <p className="mt-2 break-all font-semibold text-navy">{link.loginUrl.replace(/^https?:\/\//, "")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={share}>Share link</Button>
            <a href={link.loginUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-xl border border-line bg-white px-3 text-sm font-semibold text-navy">Open</a>
          </div>
        </div>

        <Field label="Link name" hint={slugIssue ?? `${host}/${typed || "your-business"}/login`}>
          <div className="flex gap-2">
            <Input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} maxLength={40} autoCapitalize="off" spellCheck={false} />
            <Button variant="secondary" onClick={saveSlug} disabled={!typed || typed === link.slug || !!slugIssue}>Change</Button>
          </div>
        </Field>

        {link.brandLocked ? (
          <p className="rounded-2xl bg-page p-4 text-sm text-slate-600">Your logo and colors are set up by Precodes. Message support to change them.</p>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              {brand.logo ? <img src={brand.logo} alt="Your logo" className="h-14 w-14 rounded-2xl border border-line object-contain" /> : <span className="grid h-14 w-14 place-items-center rounded-2xl border border-dashed border-line text-xs text-slate-500">Logo</span>}
              <label className="inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-line bg-white px-3 text-sm font-semibold text-navy">
                {brand.logo ? "Change logo" : "Upload logo"}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setBrand({ ...brand, logo: await toLogo(f) }); }} />
              </label>
              {brand.logo && <button className="text-sm text-slate-500 underline" onClick={() => setBrand({ ...brand, logo: undefined })}>Remove</button>}
            </div>
            <Field label="Name staff see" hint="Leave blank to use your business name"><Input value={brand.displayName ?? ""} maxLength={60} placeholder={link.name} onChange={(e) => setBrand({ ...brand, displayName: e.target.value || undefined })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Main color" hint={tooLight ? "Too light for white text" : "Sidebar, buttons"}>
                <input type="color" value={primary} onChange={(e) => setBrand({ ...brand, primary: e.target.value })} className="h-12 w-full cursor-pointer rounded-xl border border-line bg-white p-1" aria-label="Main color" />
              </Field>
              <Field label="Accent color" hint="Highlights">
                <input type="color" value={accent} onChange={(e) => setBrand({ ...brand, accent: e.target.value })} className="h-12 w-full cursor-pointer rounded-xl border border-line bg-white p-1" aria-label="Accent color" />
              </Field>
            </div>

            {/* What a phone shows on the login page. */}
            <div className="mx-auto w-full max-w-[260px] overflow-hidden rounded-[28px] border-[6px] border-slate-900 bg-white shadow-lg" aria-label="Preview">
              <div className="flex items-center gap-2 px-3 py-3 text-white" style={{ background: primary }}>
                {brand.logo ? <img src={brand.logo} alt="" className="h-8 w-8 rounded-lg bg-white object-contain p-0.5" /> : <span className="grid h-8 w-8 place-items-center rounded-lg text-xs font-extrabold" style={{ background: accent, color: primary }}>{shown.slice(0, 2).toUpperCase()}</span>}
                <span className="truncate text-sm font-extrabold">{shown}</span>
              </div>
              <div className="space-y-2 p-3">
                <p className="text-sm font-bold" style={{ color: primary }}>Staff sign in</p>
                <div className="h-7 rounded-lg border border-line" />
                <div className="h-7 rounded-lg border border-line" />
                <div className="grid h-8 place-items-center rounded-lg text-xs font-semibold text-white" style={{ background: primary }}>Sign in</div>
                <p className="pt-1 text-center text-[9px] text-slate-400">Powered by AsensoPro</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button onClick={saveBrand} disabled={busy || tooLight}>Save look</Button>
              <Button variant="ghost" onClick={() => setBrand({})}>Use AsensoPro look</Button>
            </div>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </Card>
  );
}
