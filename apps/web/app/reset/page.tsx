/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { AuthFrame } from "@/components/auth-frame";

function ResetForm() {
  const token = useSearchParams().get("token") ?? "";
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState<string | null>(token ? null : "This link is missing its token. Ask for a new one.");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) return setError("The two passwords do not match");
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/password/reset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, password: pw }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data?.error?.message ?? "Could not reset the password");
    setDone(true);
  };
  if (done)
    return (
      <div className="ap-fade">
        <h1 className="text-3xl font-bold tracking-tight text-navy">Password changed</h1>
        <p className="mt-3 text-[15px] text-stone-600">Every device that used the old password has been signed out.</p>
        <Link href="/login" className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-navy font-semibold text-white">Sign in</Link>
      </div>
    );
  return (
    <form onSubmit={submit} className="space-y-4">
      <h1 className="text-3xl font-bold tracking-tight text-navy">Choose a new password</h1>
      <Field label="New password" hint="At least 8 characters"><Input type="password" autoComplete="new-password" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} required autoFocus /></Field>
      <Field label="Type it again"><Input type="password" autoComplete="new-password" minLength={8} value={pw2} onChange={(e) => setPw2(e.target.value)} required /></Field>
      <ErrorText>{error}</ErrorText>
      <Button type="submit" disabled={busy || !token} className="min-h-12 w-full">{busy ? "Saving…" : "Save new password"}</Button>
    </form>
  );
}

export default function ResetPage() {
  return (
    <AuthFrame>
      <Suspense>
        <ResetForm />
      </Suspense>
    </AuthFrame>
  );
}
