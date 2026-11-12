/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { GoogleButton, OrDivider } from "@/components/auth-frame";

export interface PublicBusiness {
  slug: string;
  name: string;
  brand: { displayName?: string; primary?: string; accent?: string; logo?: string };
}

/**
 * Email and password sign-in. On a business link (`business` given) it signs
 * staff in to that business only; on the main login it is for owners and
 * Precodes staff, and sends staff to their business link.
 */
export function LoginForm({ business }: { business?: PublicBusiness }) {
  const params = useSearchParams();
  const next = params.get("next") ?? "/";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [totp, setTotp] = useState("");
  const [needTotp, setNeedTotp] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error"));
  const [busy, setBusy] = useState(false);
  const [useLink, setUseLink] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password, totpCode: totp, business: business?.slug }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (data?.error?.code === "totp_required") return setNeedTotp(true);
    if (data?.error?.code === "use_business_link") return setUseLink(data.error.details?.loginPath ?? null);
    if (!res.ok) return setError(data?.error?.message ?? "Sign-in failed");
    window.location.href = data.mustEnroll2fa ? "/account" : next.startsWith("/") && !next.startsWith("//") ? next : "/";
  };

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight text-navy">{business ? "Staff sign in" : "Sign in"}</h1>
      <p className="mb-7 mt-2 text-[15px] text-stone-600">{business ? `For the ${business.name} team: cashiers, managers and everyone else. Use the email and password your employer gave you.` : "For business owners and Precodes staff. Your staff sign in on your business's own login page."}</p>
      {useLink && (
        <div className="ap-fade mb-5 rounded-2xl border border-accent/40 bg-accent/10 p-4 text-sm text-navy">
          <p className="font-semibold">Staff sign in on their business's page.</p>
          <p className="mt-1 text-stone-700">Your account belongs to a business with its own login link. It was in the email with your account details.</p>
          <a href={useLink} className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-navy px-4 font-semibold text-white">Go to {useLink.replace(/\/login$/, "").slice(1)} login</a>
        </div>
      )}
      <GoogleButton next={next} business={business?.slug} />
      <OrDivider />
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email">
          <Input type="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label htmlFor="pw" className="text-sm font-medium text-stone-700">Password</label>
            <Link href="/forgot" className="text-sm text-navy underline-offset-2 hover:underline">Forgot password?</Link>
          </div>
          <div className="relative">
            <Input id="pw" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className="pr-16" />
            <button type="button" onClick={() => setShow(!show)} className="absolute inset-y-0 right-2 my-auto h-8 rounded-lg px-2 text-xs font-semibold text-stone-500 hover:text-navy" aria-label={show ? "Hide password" : "Show password"}>
              {show ? "Hide" : "Show"}
            </button>
          </div>
        </div>
        {needTotp && (
          <div className="ap-fade">
            <Field label="Authenticator code" hint="6 digits from your authenticator app">
              <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={totp} onChange={(e) => setTotp(e.target.value)} autoFocus className="tracking-[0.4em]" />
            </Field>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={busy} className="min-h-12 w-full text-[15px]">
          {busy ? <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-label="Signing in" /> : "Sign in"}
        </Button>
      </form>
      {!business && (
        <p className="mt-8 text-sm text-stone-600">
          New business? <Link href="/register" className="font-semibold text-navy underline underline-offset-2">Start a 14-day free trial</Link>
        </p>
      )}
    </>
  );
}
