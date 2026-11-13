/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { INDUSTRIES, INDUSTRY_BY_ID, INDUSTRY_GROUPS, TOOL_IDS, availableTabs, categoryProfile, isFreelanceIndustry, slugify, slugProblem, type TabId } from "@precodes/core";
import { FeaturePicker, ScreenPicker } from "@/components/feature-picker";
import { AuthFrame, GoogleButton, OrDivider } from "@/components/auth-frame";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";

const ICONS: Record<string, string> = {
  wet_market_meat: "🥩", wet_market_fish: "🐟", wet_market_produce: "🥬", rice_dealer: "🍚", eggs_poultry: "🥚", market_dry_goods: "🧂", lpg_dealer: "🔥", ukay_ukay: "👕", catering: "🍱", gym: "🏋️",
  grocery: "🛒", retail: "🛍️", construction_supply: "🧱", auto_parts: "🔧", electronics: "📱", agrivet: "🌾", school_supplies: "✏️", water_refilling: "💧",
  cafe: "☕", restaurant: "🍽️", carinderia: "🍲", fast_food: "🍔", food_kiosk: "🧋", bakery: "🥐", bar: "🍻",
  salon: "✂️", spa: "💆", laundry: "🧺", repair_shop: "🛠️",
  freelance_tech: "💻", freelance_creative: "🎨", freelance_va: "🗂️", freelance_photo_events: "📸", freelance_consultant: "💼",
  pharmacy: "💊", clinic: "🩺", hotel: "🏨", resort: "🏝️", custom: "✨",
};
const MODES = { standalone_tablet: "One tablet or phone", tablet_with_printer: "Tablet with receipt printer", desktop: "Desktop or laptop", multi_terminal: "Several counters, one branch", multi_branch: "Several branches" };
const STEPS = ["You", "Business", "Features", "Setup", "Details", "Account"];
const LAST = STEPS.length - 1;
const Q = {
  branches: { q: "How many branches?", a: [["1", "One"], ["2-3", "2 to 3"], ["4+", "4 or more"]] },
  staff: { q: "How many people work with you?", a: [["0", "Just me"], ["1-5", "1 to 5"], ["6-20", "6 to 20"], ["20+", "More than 20"]] },
  focus: { q: "What do you want to fix first?", a: [["sales", "Selling faster"], ["stock", "Knowing my stock"], ["staff", "Staff and payroll"], ["money", "Profit and taxes"], ["all", "All of it"]] },
} as const;
const MULTI = {
  sellHow: { q: "How do you sell?", a: [["counter", "At the counter"], ["tables", "At tables"], ["delivery", "Delivery apps"], ["online", "Online or chat orders"], ["booking", "By booking or appointment"]] },
  devices: { q: "What will you use?", a: [["android", "Android tablet or phone"], ["ipad", "iPad or iPhone"], ["windows", "Windows computer"], ["mac", "Mac"], ["browser", "Just a browser"]] },
  payments: { q: "How do customers pay?", a: [["cash", "Cash"], ["gcash", "GCash"], ["maya", "Maya"], ["card", "Card"], ["credit", "Utang or credit"]] },
} as const;

function Choice({ active, onClick, icon, title, note }: { active: boolean; onClick: () => void; icon: string; title: string; note?: string }) {
  return (
    <button type="button" onClick={onClick} className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition active:scale-[0.99] ${active ? "border-navy bg-emerald-50 ring-1 ring-navy" : "border-stone-200 hover:border-navy/40"}`}>
      <span className="text-2xl">{icon}</span>
      <span>
        <span className="block font-medium">{title}</span>
        {note && <span className="block text-xs text-stone-500">{note}</span>}
      </span>
    </button>
  );
}

function RegisterForm() {
  const params = useSearchParams();
  const googleToken = params.get("google");
  const [host, setHost] = useState("asensopro.pages.dev");
  useEffect(() => {
    setHost(window.location.host);
  }, []);
  const [step, setStep] = useState(0);
  const [role, setRole] = useState<"owner" | "staff" | null>(null);
  const [hasSite, setHasSite] = useState<boolean>(false);
  const [mode, setMode] = useState<"type" | "own">("type");
  // Features and tablet screens. Filled from the kind of business, or picked one by one.
  const [features, setFeatures] = useState<string[]>([...TOOL_IDS]);
  const [tabs, setTabs] = useState<TabId[]>([]);
  const [setup, setSetup] = useState<Record<string, string | string[]>>({ branches: "1", staff: "1-5", focus: "all", sellHow: ["counter"], devices: ["android"], payments: ["cash", "gcash"] });
  const pickIndustry = (id: string) => {
    const freelance = isFreelanceIndustry(id);
    const prof = categoryProfile(id, INDUSTRY_BY_ID[id]?.base);
    setF({ ...f, industry: id, deploymentMode: freelance ? "desktop" : f.deploymentMode });
    const mods = [...(INDUSTRY_BY_ID[id]?.modules ?? []), ...prof.defaultTools];
    setFeatures(mods);
    setTabs(availableTabs(mods));
    if (freelance) {
      setSetup({ branches: "1", staff: "0", focus: "money", sellHow: ["online"], devices: ["browser"], payments: ["gcash", "maya", "card", "credit"] });
    }
  };
  // Answers that imply a feature switch it on, so the setup matches what the owner said.
  const applyAnswers = () => {
    const add = new Set(features);
    const sell = setup.sellHow as string[];
    if (sell.includes("tables")) { add.add("tables"); add.add("kitchen_tickets"); add.add("split_bill"); }
    if (sell.includes("delivery")) add.add("delivery_platforms");
    if (sell.includes("booking")) add.add("appointments");
    if (setup.branches !== "1") add.add("transfers");
    if (setup.staff !== "0") { add.add("staff_hr"); add.add("payroll"); }
    const next = [...add];
    setFeatures(next);
    setTabs((t) => { const av = availableTabs(next); return [...t.filter((x) => av.includes(x)), ...av.filter((x) => !t.includes(x))]; });
  };
  const [f, setF] = useState({ businessName: "", ownerName: params.get("name") ?? "", email: params.get("email") ?? "", password: "", contactNumber: "", address: "", industry: "", industryLabel: "", deploymentMode: "standalone_tablet", vatRegistered: false, tin: "", licenseKey: "", website: "", slug: "", starterCatalog: true });
  // Landing pages link to /register?industry=<id> so the right screens are already picked.
  useEffect(() => {
    const pre = params.get("industry");
    if (pre && INDUSTRY_BY_ID[pre]) pickIndustry(pre);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Follows the business name until the owner types their own.
  const [slugEdited, setSlugEdited] = useState(false);
  const slug = slugEdited ? f.slug : f.businessName ? slugify(f.businessName) : "";
  const slugIssue = slug ? slugProblem(slug) : null;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  const normalizedWebsite = f.website.trim() ? (/^https?:\/\//i.test(f.website.trim()) ? f.website.trim() : `https://${f.website.trim()}`) : "";
  const canNext = [
    role === "owner",
    !!f.industry && (f.industry !== "custom" || f.industryLabel.trim().length >= 2),
    true,
    true,
    !!f.businessName.trim() && !slugIssue && !!f.address.trim() && !!f.contactNumber.trim() && (!hasSite || /^https?:\/\/[^\s.]+\.\S+$/i.test(normalizedWebsite)),
    !!f.ownerName.trim() && (!!googleToken || (f.email.includes("@") && f.password.length >= 8)),
  ][step];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < LAST) {
      if (!canNext) return;
      if (step === 3) applyAnswers();
      setStep(step + 1);
      return;
    }
    setBusy(true);
    setError(null);
    const body = { ...f, slug: slug || undefined, industryLabel: f.industry === "custom" ? f.industryLabel.trim() : undefined, tin: f.tin || undefined, licenseKey: f.licenseKey || undefined, website: hasSite ? normalizedWebsite : undefined, modules: features.filter((x) => !TOOL_IDS.includes(x)), tools: features.filter((x) => TOOL_IDS.includes(x)), tabs, setup, ...(googleToken ? { googleToken, email: undefined, password: undefined } : {}) };
    const res = await fetch("/api/auth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data?.error?.message ?? "Registration failed");
    window.location.href = "/?welcome=1";
  };

  return (
    <form onSubmit={submit} className="w-full space-y-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-navy">Start your 14-day free trial</h1>
        <p className="mt-1 text-[15px] text-stone-600">{googleToken ? `Signed in with Google as ${f.email}. Tell us about your business.` : "Six short steps. Every feature is open for 14 days. No credit card."}</p>
      </div>
      {step === 0 && !googleToken && (
        <>
          <GoogleButton next="/" label="Sign up with Google" />
          <OrDivider text="or answer the questions below" />
        </>
      )}
      <nav aria-label="Registration progress">
        <ol className="flex gap-1.5 text-xs">
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i === step ? "step" : undefined} className="flex-1"><div className={`h-1.5 rounded-full transition-colors duration-300 ${i <= step ? "bg-accent" : "bg-stone-200"}`} /><div className={`mt-1.5 ${i === step ? "font-semibold text-navy" : "text-stone-500"}`}>{s}</div></li>
          ))}
        </ol>
      </nav>

      {step === 0 && (
        <div className="space-y-3">
          <p className="font-medium">Which describes you?</p>
          <Choice active={role === "owner"} onClick={() => setRole("owner")} icon="👤" title="I own a business or work as a freelancer" note="Create your business or solo workspace" />
          <Choice active={role === "staff"} onClick={() => setRole("staff")} icon="🧑‍💼" title="I work as a cashier or staff member" note="Your owner creates your login" />
          {role === "staff" && (
            <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              Staff accounts are created by the owner in <b>Staff</b>. Ask your owner or manager to add you, then <Link href="/login" className="underline">sign in here</Link> with the email or PIN they give you.
            </div>
          )}
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1" role="radiogroup" aria-label="How to set up">
            <button type="button" role="radio" aria-checked={mode === "type"} onClick={() => setMode("type")} className={`min-h-11 rounded-lg text-sm font-semibold ${mode === "type" ? "bg-white text-navy shadow-sm" : "text-stone-600"}`}>Pick my kind of business</button>
            <button type="button" role="radio" aria-checked={mode === "own"} onClick={() => { setMode("own"); pickIndustry("custom"); }} className={`min-h-11 rounded-lg text-sm font-semibold ${mode === "own" ? "bg-white text-navy shadow-sm" : "text-stone-600"}`}>I want to build my own</button>
          </div>
          {mode === "type" ? <>
            <p className="font-medium">What kind of business or freelance work do you do?</p>
            <p className="text-sm text-stone-600">This sets your starting modules and workspace terms. You can add or remove any feature on the next step and later in Settings.</p>
            <div className="max-h-[48vh] space-y-4 overflow-y-auto pr-1">
              {INDUSTRY_GROUPS.map((g) => (
                <div key={g}>
                  <p className="mb-2 text-sm font-semibold text-stone-500">{g}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {INDUSTRIES.filter((i) => i.group === g).map((i) => <Choice key={i.id} active={f.industry === i.id} onClick={() => pickIndustry(i.id)} icon={ICONS[i.id] ?? "🏪"} title={i.label} note={i.note} />)}
                  </div>
                </div>
              ))}
            </div>
          </> : <p className="text-sm text-stone-600">Name your business type, then pick exactly what you need on the next step.</p>}
          {f.industry === "custom" && (
            <div className="ap-fade">
              <Field label="What kind of business is it?" hint="For example: ukay-ukay, rice dealer, gym, events supply"><Input value={f.industryLabel} onChange={set("industryLabel")} autoFocus maxLength={60} /></Field>
            </div>
          )}
          <Field label="How will you start?">
            <Select value={f.deploymentMode} onChange={set("deploymentMode")}>{Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          </Field>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-5">
          <div>
            <p className="font-medium">What do you need?</p>
            <p className="text-sm text-stone-600">Tap to add or remove. All of these are open during the 14-day trial.</p>
          </div>
          <FeaturePicker on={features} setOn={(ids) => { setFeatures(ids); setTabs((t) => { const av = availableTabs(ids); return [...t.filter((x) => av.includes(x)), ...av.filter((x) => !t.includes(x))]; }); }} />
          <div>
            <p className="font-medium">Screens on your tablet</p>
            <p className="mb-2 text-sm text-stone-600">Tap to show or hide, and use the arrows to order them. Sell and Settings always stay.</p>
            <ScreenPicker modules={features} tabs={tabs.length ? tabs : availableTabs(features)} setTabs={setTabs} />
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-5">
          <p className="text-sm text-stone-600">A few questions so the dashboard starts the way you work. Skip any you are not sure of.</p>
          {(Object.keys(Q) as (keyof typeof Q)[]).map((k) => (
            <div key={k}>
              <p className="mb-2 text-sm font-medium">{Q[k].q}</p>
              <div className="flex flex-wrap gap-2">{Q[k].a.map(([v, l]) => <button key={v} type="button" aria-pressed={setup[k] === v} onClick={() => setSetup({ ...setup, [k]: v })} className={`min-h-10 rounded-full px-4 text-sm font-semibold ${setup[k] === v ? "bg-navy text-white" : "bg-white text-stone-700 ring-1 ring-stone-300"}`}>{l}</button>)}</div>
            </div>
          ))}
          {(Object.keys(MULTI) as (keyof typeof MULTI)[]).map((k) => (
            <div key={k}>
              <p className="mb-2 text-sm font-medium">{MULTI[k].q} <span className="font-normal text-stone-500">Pick all that apply.</span></p>
              <div className="flex flex-wrap gap-2">{MULTI[k].a.map(([v, l]) => { const cur = setup[k] as string[]; const on = cur.includes(v); return <button key={v} type="button" aria-pressed={on} onClick={() => setSetup({ ...setup, [k]: on ? cur.filter((x) => x !== v) : [...cur, v] })} className={`min-h-10 rounded-full px-4 text-sm font-semibold ${on ? "bg-navy text-white" : "bg-white text-stone-700 ring-1 ring-stone-300"}`}>{l}</button>; })}</div>
            </div>
          ))}
        </div>
      )}

      {step === 4 && (
        <div className="space-y-4">
          <Field label={isFreelanceIndustry(f.industry) ? "Your freelance practice, studio or trade name" : "Business name"}><Input value={f.businessName} onChange={set("businessName")} required /></Field>
          {f.businessName && (
            <Field label={isFreelanceIndustry(f.industry) ? "Workspace login link" : "Staff login link"} hint={slugIssue ?? "Your dedicated sign-in URL. You can change it later in Settings."}>
              <div className="flex items-center rounded-xl border border-stone-300 bg-white pl-3 text-sm focus-within:border-navy">
                <span className="shrink-0 text-stone-500">{host}/</span>
                <input className="min-h-11 w-full min-w-0 rounded-xl bg-transparent px-1 outline-none" value={slug} onChange={(e) => { setSlugEdited(true); setF({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") }); }} maxLength={40} autoCorrect="off" autoCapitalize="none" spellCheck={false} aria-label="Link name" />
                <span className="shrink-0 pr-3 text-stone-500">/login</span>
              </div>
            </Field>
          )}
          <Field label={isFreelanceIndustry(f.industry) ? "City or billing address (printed on invoices)" : "Address (printed on receipts)"}><Input value={f.address} onChange={set("address")} required /></Field>
          <Field label="Contact number"><Input value={f.contactNumber} onChange={set("contactNumber")} required /></Field>
          <div className="space-y-2">
            <p className="text-sm font-medium">Does your business have its own website?</p>
            <div className="flex gap-2">
              <Button type="button" variant={hasSite === true ? "primary" : "secondary"} onClick={() => setHasSite(true)}>Yes</Button>
              <Button type="button" variant={hasSite === false ? "primary" : "secondary"} onClick={() => setHasSite(false)}>No, not yet</Button>
            </div>
            {hasSite && <Field label="Website address" hint="Example: https://mybakeshop.ph"><Input value={f.website} onChange={set("website")} placeholder="https://" required /></Field>}
            {hasSite === false && <p className="text-xs text-stone-500">No problem. You can add it later in Settings.</p>}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.vatRegistered} onChange={set("vatRegistered")} /> VAT-registered (prices include 12% VAT)
          </label>
          {f.vatRegistered && <Field label="TIN"><Input value={f.tin} onChange={set("tin")} /></Field>}
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={f.starterCatalog} onChange={set("starterCatalog")} />
            <span>Start with sample {isFreelanceIndustry(f.industry) ? "services and rates" : "items and prices"} for my kind of business<br /><span className="text-xs text-stone-500">So you can try a sale right away. Edit or delete them any time.</span></span>
          </label>
        </div>
      )}

      {step === 5 && (
        <div className="space-y-4">
          <Field label="Your full name"><Input value={f.ownerName} onChange={set("ownerName")} required /></Field>
          {googleToken ? (
            <p className="rounded-xl bg-emerald-50 p-3 text-sm text-navy">You will sign in with Google ({f.email}). You can add a password later in My account.</p>
          ) : (
            <>
              <Field label="Email"><Input type="email" value={f.email} onChange={set("email")} required /></Field>
              <Field label="Password" hint="At least 8 characters"><Input type="password" minLength={8} value={f.password} onChange={set("password")} required /></Field>
            </>
          )}
          <Field label="License key (optional)" hint="Leave empty to use the 14-day trial. You can enter a key later in Subscription.">
            <Input value={f.licenseKey} onChange={set("licenseKey")} placeholder="PCPOS-XXXX-XXXX-XXXX-XXXX" />
          </Field>
        </div>
      )}

      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        {step > 0 && <Button type="button" variant="secondary" onClick={() => setStep(step - 1)}>Back</Button>}
        <Button type="submit" disabled={busy || !canNext} className="flex-1">{step < LAST ? "Continue" : busy ? "Creating…" : "Create account"}</Button>
      </div>
      <p className="text-sm text-stone-600">Already have an account? <Link href="/login" className="text-emerald-800 underline">Sign in</Link></p>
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
