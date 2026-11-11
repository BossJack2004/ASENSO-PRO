"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { INDUSTRIES, slugify, slugProblem } from "@precodes/core";
import { AuthFrame, GoogleButton, OrDivider } from "@/components/auth-frame";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";

const ICONS: Record<string, string> = {
  grocery: "🛒", retail: "🛍️", construction_supply: "🧱", auto_parts: "🔧", electronics: "📱", agrivet: "🌾", school_supplies: "✏️", water_refilling: "💧",
  cafe: "☕", restaurant: "🍽️", carinderia: "🍲", fast_food: "🍔", food_kiosk: "🧋", bakery: "🥐", bar: "🍻",
  salon: "✂️", spa: "💆", laundry: "🧺", repair_shop: "🛠️", pharmacy: "💊", clinic: "🩺", hotel: "🏨", resort: "🏝️", custom: "✨",
};
const GROUPS = ["Stores", "Food and drinks", "Services", "Health", "Stay", "Other"] as const;
const MODES = { standalone_tablet: "One tablet or phone", tablet_with_printer: "Tablet with receipt printer", desktop: "Desktop or laptop", multi_terminal: "Several counters, one branch", multi_branch: "Several branches" };
const STEPS = ["You", "Business", "Details", "Account"];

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
  const [googleOn, setGoogleOn] = useState(false);
  const [host, setHost] = useState("asensopro.pages.dev");
  useEffect(() => {
    setHost(window.location.host);
    fetch("/api/auth/options").then((r) => r.json()).then((d) => setGoogleOn(!!d.google)).catch(() => undefined);
  }, []);
  const [step, setStep] = useState(0);
  const [role, setRole] = useState<"owner" | "staff" | null>(null);
  const [hasSite, setHasSite] = useState<boolean>(false);
  const [f, setF] = useState({ businessName: "", ownerName: params.get("name") ?? "", email: params.get("email") ?? "", password: "", contactNumber: "", address: "", industry: "", industryLabel: "", deploymentMode: "standalone_tablet", vatRegistered: false, tin: "", licenseKey: "", website: "", slug: "" });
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
    !!f.businessName.trim() && !slugIssue && !!f.address.trim() && !!f.contactNumber.trim() && (!hasSite || /^https?:\/\/[^\s.]+\.\S+$/i.test(normalizedWebsite)),
    !!f.ownerName.trim() && (!!googleToken || (f.email.includes("@") && f.password.length >= 8)),
  ][step];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      if (canNext) setStep(step + 1);
      return;
    }
    setBusy(true);
    setError(null);
    const body = { ...f, slug: slug || undefined, industryLabel: f.industry === "custom" ? f.industryLabel.trim() : undefined, tin: f.tin || undefined, licenseKey: f.licenseKey || undefined, website: hasSite ? normalizedWebsite : undefined, ...(googleToken ? { googleToken, email: undefined, password: undefined } : {}) };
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
          <p className="mt-1 text-[15px] text-stone-600">{googleToken ? `Signed in with Google as ${f.email}. Tell us about your business.` : "Four short steps. No credit card."}</p>
        </div>
        {step === 0 && !googleToken && googleOn && (
          <>
            <GoogleButton next="/" label="Sign up with Google" />
            <OrDivider text="or answer the questions below" />
          </>
        )}
        <ol className="flex gap-1.5 text-xs">
          {STEPS.map((s, i) => (
            <li key={s} className="flex-1"><div className={`h-1.5 rounded-full transition-colors duration-300 ${i <= step ? "bg-accent" : "bg-stone-200"}`} /><div className={`mt-1.5 ${i === step ? "font-semibold text-navy" : "text-stone-500"}`}>{s}</div></li>
          ))}
        </ol>

        {step === 0 && (
          <div className="space-y-3">
            <p className="font-medium">Which describes you?</p>
            <Choice active={role === "owner"} onClick={() => setRole("owner")} icon="👤" title="I own or manage the business" note="Create the business account and invite your staff" />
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
            <p className="font-medium">What kind of business do you have?</p>
            <p className="text-sm text-stone-600">This picks the screens you start with. You can switch features on or off later in Settings.</p>
            <div className="max-h-[52vh] space-y-4 overflow-y-auto pr-1">
              {GROUPS.map((g) => (
                <div key={g}>
                  <p className="mb-2 text-sm font-semibold text-stone-500">{g}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {INDUSTRIES.filter((i) => i.group === g).map((i) => <Choice key={i.id} active={f.industry === i.id} onClick={() => setF({ ...f, industry: i.id })} icon={ICONS[i.id] ?? "🏪"} title={i.label} note={i.note} />)}
                  </div>
                </div>
              ))}
            </div>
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
          <div className="space-y-4">
            <Field label="Business name"><Input value={f.businessName} onChange={set("businessName")} required /></Field>
            {f.businessName && (
              <Field label="Staff login link" hint={slugIssue ?? "Your cashiers and staff sign in here. You can change it later in Settings."}>
                <div className="flex items-center rounded-xl border border-stone-300 bg-white pl-3 text-sm focus-within:border-navy">
                  <span className="shrink-0 text-stone-500">{host}/</span>
                  <input className="min-h-11 w-full min-w-0 rounded-xl bg-transparent px-1 outline-none" value={slug} onChange={(e) => { setSlugEdited(true); setF({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") }); }} maxLength={40} autoCapitalize="off" spellCheck={false} aria-label="Link name" />
                  <span className="shrink-0 pr-3 text-stone-500">/login</span>
                </div>
              </Field>
            )}
            <Field label="Address (printed on receipts)"><Input value={f.address} onChange={set("address")} required /></Field>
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
          </div>
        )}

        {step === 3 && (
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
          <Button type="submit" disabled={busy || !canNext} className="flex-1">{step < 3 ? "Continue" : busy ? "Creating…" : "Create account"}</Button>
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
