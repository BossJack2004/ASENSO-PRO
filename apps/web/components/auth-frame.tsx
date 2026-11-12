/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useEffect, useState, type ReactNode } from "react";

function useSiteUrl() {
  const [site, setSite] = useState({ href: "/?site=1", label: "AsensoPro Home" });
  useEffect(() => {
    const h = window.location.hostname;
    if (h === "localhost" || h === "127.0.0.1") setSite({ href: `http://${h}:8080`, label: `${h}:8080` });
    else if (h === "app.asensopro.com") setSite({ href: "https://asensopro.com", label: "asensopro.com" });
    else setSite({ href: "/?site=1", label: window.location.host });
  }, []);
  return site;
}

/**
 * Shared frame for login, sign-up, forgot and reset. Navy brand panel with a
 * sales line that draws once on load; the form sits on white. On phones the
 * panel shrinks to a header strip.
 */
export function AuthFrame({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const site = useSiteUrl();
  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <aside className="relative hidden overflow-hidden bg-navy p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-4">
          <img src="/logo.png" alt="AsensoPro, Sell Manage Grow" width={96} height={96} className="h-24 w-24" />
          <div className="text-sm text-white/70">by Precodes IT Solutions</div>
        </div>
        <div className="relative z-10 max-w-md">
          <p className="text-[40px] font-bold leading-[1.05] tracking-tight">Your sales, stock and staff, from the counter or from home.</p>
          <p className="mt-5 text-white/70">Owners see every branch. Cashiers open the sell screen. Precodes staff manage licenses and support. One login for all of them.</p>
        </div>
        <svg viewBox="0 0 600 220" className="pointer-events-none absolute inset-x-0 bottom-16 w-full opacity-90" aria-hidden="true">
          <defs>
            <linearGradient id="ap-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#fc5e00" stopOpacity="0.28" />
              <stop offset="1" stopColor="#fc5e00" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M0 190 C 70 180, 110 150, 160 158 S 250 120, 300 128 S 390 70, 440 82 S 540 30, 600 20 L600 220 L0 220 Z" fill="url(#ap-fill)" className="ap-fade" />
          <path d="M0 190 C 70 180, 110 150, 160 158 S 250 120, 300 128 S 390 70, 440 82 S 540 30, 600 20" fill="none" stroke="#fc5e00" strokeWidth="4" strokeLinecap="round" className="ap-draw" style={{ ["--len" as string]: 720 }} />
        </svg>
        <a href={site.href} className="relative z-10 text-sm text-white/60 hover:text-white">{site.label}</a>
      </aside>
      <main className="flex flex-col">
        <div className="flex items-center gap-3 bg-navy px-5 pb-5 pt-[max(1.25rem,env(safe-area-inset-top))] text-white lg:hidden">
          <img src="/mark-192.png" alt="" width={40} height={40} className="h-10 w-10" />
          <div>
            <div className="text-lg font-extrabold tracking-tight">Asenso<span className="text-accent">Pro</span></div>
            <div className="text-xs text-white/60">by Precodes IT Solutions</div>
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 py-10">
          <div className={`ap-page w-full ${wide ? "max-w-xl" : "max-w-sm"}`}>{children}</div>
        </div>
      </main>
    </div>
  );
}

/** "Continue with Google" button. Shown only when Precodes has saved Google keys. */
export function GoogleButton({ next = "/", label = "Continue with Google", business }: { next?: string; label?: string; business?: string }) {
  return (
    <a href={`/api/auth/google/start?next=${encodeURIComponent(next)}${business ? `&business=${encodeURIComponent(business)}` : ""}`} className="flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-stone-300 bg-white px-4 text-[15px] font-semibold text-stone-800 transition hover:border-navy hover:bg-stone-50 active:scale-[0.98]">
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.8 6C12.4 13.6 17.7 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.5 5.8c4.4-4 6.8-10 6.8-17.2z" />
        <path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.8-6A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.7l7.9-6z" />
        <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6C6.5 42.6 14.6 48 24 48z" />
      </svg>
      {label}
    </a>
  );
}

export function OrDivider({ text = "or with email" }: { text?: string }) {
  return (
    <div className="my-5 flex items-center gap-3 text-xs text-stone-500">
      <span className="h-px flex-1 bg-stone-200" />
      {text}
      <span className="h-px flex-1 bg-stone-200" />
    </div>
  );
}

/**
 * The business's own login page. Their logo, name and main color fill the
 * panel; AsensoPro shows only as a small line at the bottom.
 */
export function BusinessAuthFrame({ name, brand, children }: { name: string; brand: { primary?: string; accent?: string; logo?: string }; children: ReactNode }) {
  const primary = brand.primary ?? "#02205F";
  const accent = brand.accent ?? "#FC5E00";
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
  const Logo = ({ size }: { size: number }) =>
    brand.logo ? (
      <img src={brand.logo} alt="" width={size} height={size} className="rounded-2xl bg-white object-contain p-1" style={{ width: size, height: size }} />
    ) : (
      <span className="grid place-items-center rounded-2xl font-extrabold" style={{ width: size, height: size, background: accent, color: primary, fontSize: size * 0.38 }}>{initials}</span>
    );
  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]" style={{ ["--color-navy" as string]: primary, ["--color-emerald-800" as string]: primary, ["--color-emerald-900" as string]: primary, ["--color-accent" as string]: accent, ["--color-emerald-700" as string]: accent }}>
      <aside className="relative hidden flex-col justify-between overflow-hidden p-12 text-white lg:flex" style={{ background: primary }}>
        <Logo size={88} />
        <div className="max-w-md">
          <p className="text-[44px] font-bold leading-[1.05] tracking-tight">{name}</p>
          <p className="mt-4 text-white/75">Staff sign in to sell, clock in and out, see your schedule, leave and payslips.</p>
        </div>
        <PoweredBy light />
      </aside>
      <main className="flex flex-col">
        <div className="flex items-center gap-3 px-5 pb-5 pt-[max(1.25rem,env(safe-area-inset-top))] text-white lg:hidden" style={{ background: primary }}>
          <Logo size={44} />
          <div className="min-w-0 text-lg font-extrabold leading-tight tracking-tight">{name}</div>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 py-10">
          <div className="ap-page w-full max-w-sm">{children}</div>
        </div>
        <div className="pb-[max(1rem,env(safe-area-inset-bottom))] text-center lg:hidden"><PoweredBy /></div>
      </main>
    </div>
  );
}

/** The small AsensoPro line every white-labeled screen keeps. */
export function PoweredBy({ light = false }: { light?: boolean }) {
  const site = useSiteUrl();
  return (
    <a href={site.href} className={`inline-flex items-center gap-2 text-xs ${light ? "text-white/60 hover:text-white" : "text-stone-500 hover:text-navy"}`}>
      <img src="/mark-192.png" alt="" width={16} height={16} className="h-4 w-4 rounded" />
      Powered by AsensoPro, by Precodes IT Solutions
    </a>
  );
}
