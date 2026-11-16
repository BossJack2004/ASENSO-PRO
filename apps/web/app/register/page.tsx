/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { INDUSTRIES, INDUSTRY_BY_ID, INDUSTRY_GROUPS, isFreelanceIndustry } from "@precodes/core";
import { AuthFrame, GoogleButton, OrDivider } from "@/components/auth-frame";
import { Button, ErrorText, Field, Input } from "@/components/ui";

const ICONS: Record<string, string> = {
  wet_market_meat: "🥩", wet_market_fish: "🐟", wet_market_produce: "🥬", rice_dealer: "🍚", eggs_poultry: "🥚", market_dry_goods: "🧂", lpg_dealer: "🔥", ukay_ukay: "👕", catering: "🍱", gym: "🏋️",
  grocery: "🛒", retail: "🛍️", construction_supply: "🧱", auto_parts: "🔧", electronics: "📱", agrivet: "🌾", school_supplies: "✏️", water_refilling: "💧",
  cafe: "☕", restaurant: "🍽️", carinderia: "🍲", fast_food: "🍔", food_kiosk: "🧋", bakery: "🥐", bar: "🍻",
  salon: "✂️", spa: "💆", laundry: "🧺", repair_shop: "🛠️",
  freelance_tech: "💻", freelance_creative: "🎨", freelance_va: "🗂️", freelance_photo_events: "📸", freelance_consultant: "💼",
  pharmacy: "💊", clinic: "🩺", hotel: "🏨", resort: "🏝️", custom: "✨",
};

/**
 * Two steps: what the business is, then the owner's account. Everything else
 * (address, TIN, staff, features, devices) is a checklist on the dashboard,
 * with sensible defaults from the kind of business until then.
 */
function RegisterForm() {
  const params = useSearchParams();
  const googleToken = params.get("google");
  const [step, setStep] = useState(0);
  const [search, setSearch] = useState("");
  const [f, setF] = useState({ industry: "", industryLabel: "", businessName: "", ownerName: params.get("name") ?? "", email: params.get("email") ?? "", password: "", starterCatalog: true });
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Landing pages link to /register?industry=<id>.
  useEffect(() => {
    const pre = params.get("industry");
    if (pre && INDUSTRY_BY_ID[pre]) setF((x) => ({ ...x, industry: pre }));
  }, [params]);

  const q = search.trim().toLowerCase();
  const shown = useMemo(() => INDUSTRIES.filter((i) => !q || i.label.toLowerCase().includes(q) || i.note.toLowerCase().includes(q) || i.group.toLowerCase().includes(q)), [q]);
  const freelance = isFreelanceIndustry(f.industry);
  const step0Ok = !!f.industry && (f.industry !== "custom" || f.industryLabel.trim().length >= 2) && f.businessName.trim().length >= 2;
  const step1Ok = !!f.ownerName.trim() && (!!googleToken || (f.email.includes("@") && f.password.length >= 8));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 0) {
      if (step0Ok) setStep(1);
      return;
    }
    if (!step1Ok) return;
    setBusy(true);
    setError(null);
    const body = {
      industry: f.industry,
      industryLabel: f.industry === "custom" ? f.industryLabel.trim() : undefined,
      businessName: f.businessName.trim(),
      ownerName: f.ownerName.trim(),
      starterCatalog: f.starterCatalog,
      deploymentMode: freelance ? "desktop" : "standalone_tablet",
      ...(googleToken ? { googleToken } : { email: f.email.trim(), password: f.password }),
    };
    const res = await fetch("/api/auth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data?.error?.message ?? "Registration failed");
    window.location.href = "/?welcome=1";
  };

  return (
    <form onSubmit={submit} className="w-full space-y-5">
      <div>
        <p className="text-sm font-semibold text-accent">Step {step + 1} of 2</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-navy">{step === 0 ? "What do you sell?" : "Create your account"}</h1>
        <p className="mt-1 text-[15px] text-stone-600">
          {step === 0 ? "Pick the closest one. It sets up your screens and sample items; you can change everything later." : googleToken ? `Signed in with Google as ${f.email}.` : "14 days free with every feature. No credit card."}
        </p>
      </div>
      <div className="flex gap-1.5" aria-hidden>
        {[0, 1].map((i) => <div key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i <= step ? "bg-accent" : "bg-stone-200"}`} />)}
      </div>

      {step === 0 && (
        <div className="space-y-4">
          <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search: coffee, laundry, hardware, salon…" aria-label="Search kinds of business" />
          <div className="max-h-[42vh] space-y-4 overflow-y-auto pr-1">
            {INDUSTRY_GROUPS.map((g) => {
              const list = shown.filter((i) => i.group === g);
              if (!list.length) return null;
              return (
                <div key={g}>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">{g}</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {list.map((i) => {
                      const on = f.industry === i.id;
                      return (
                        <button key={i.id} type="button" onClick={() => setF({ ...f, industry: i.id })} aria-pressed={on} className={`flex min-h-20 flex-col items-start justify-between gap-1 rounded-2xl border p-3 text-left transition active:scale-[0.98] ${on ? "border-navy bg-emerald-50 ring-2 ring-navy" : "border-stone-200 bg-white hover:border-navy/40"}`}>
                          <span className="text-2xl" aria-hidden>{ICONS[i.id] ?? "🏪"}</span>
                          <span className="text-sm font-semibold leading-tight text-navy">{i.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {!shown.length && <p className="rounded-2xl bg-stone-50 p-4 text-sm text-stone-600">Nothing matches. Pick <button type="button" className="font-semibold text-navy underline" onClick={() => { setSearch(""); setF({ ...f, industry: "custom", industryLabel: search }); }}>Something else</button> and type it.</p>}
          </div>
          {f.industry === "custom" && (
            <Field label="What kind of business is it?"><Input value={f.industryLabel} onChange={(e) => setF({ ...f, industryLabel: e.target.value })} maxLength={60} placeholder="Ukay-ukay, rice dealer, events supply" autoFocus /></Field>
          )}
          <Field label={freelance ? "Your name or studio name" : "Business name"}>
            <Input value={f.businessName} onChange={(e) => setF({ ...f, businessName: e.target.value })} maxLength={120} placeholder={freelance ? "Pineda Dev Studio" : "Kapehan sa Kanto"} />
          </Field>
          <label className="flex items-start gap-3 rounded-2xl bg-stone-50 p-3 text-sm">
            <input type="checkbox" className="mt-0.5 size-5" checked={f.starterCatalog} onChange={(e) => setF({ ...f, starterCatalog: e.target.checked })} />
            <span><b className="text-navy">Add sample {freelance ? "services" : "items and prices"}</b><br /><span className="text-stone-500">So you can try a sale right away. Edit or delete them any time.</span></span>
          </label>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4">
          {!googleToken && (
            <>
              <GoogleButton next="/" label="Sign up with Google" />
              <OrDivider text="or with email" />
            </>
          )}
          <Field label="Your full name"><Input value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} autoComplete="name" autoFocus /></Field>
          {!googleToken && (
            <>
              <Field label="Email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" inputMode="email" /></Field>
              <Field label="Password" hint="At least 8 characters">
                <div className="relative">
                  <Input type={show ? "text" : "password"} minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" className="pr-16" />
                  <button type="button" onClick={() => setShow(!show)} className="absolute inset-y-0 right-2 my-auto h-8 rounded-lg px-2 text-xs font-semibold text-stone-500 hover:text-navy">{show ? "Hide" : "Show"}</button>
                </div>
              </Field>
            </>
          )}
          <p className="text-xs text-stone-500">Your staff do not need emails: you add them with a name and PIN on the Staff page.</p>
        </div>
      )}

      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        {step > 0 && <Button type="button" variant="secondary" onClick={() => setStep(0)} className="min-h-12">Back</Button>}
        <Button type="submit" disabled={busy || (step === 0 ? !step0Ok : !step1Ok)} className="min-h-12 flex-1 text-[15px]">{step === 0 ? "Continue" : busy ? "Creating…" : "Create my business"}</Button>
      </div>
      <p className="text-sm text-stone-600">Already have an account? <Link href="/login" className="font-semibold text-navy underline">Sign in</Link></p>
    </form>
  );
}

export default function RegisterPage() {
  return (
    <AuthFrame wide>
      <Suspense>
        <RegisterForm />
      </Suspense>
    </AuthFrame>
  );
}
