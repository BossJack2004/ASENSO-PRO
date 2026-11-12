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
import { Button, Field, Input } from "@/components/ui";
import { AuthFrame } from "@/components/auth-frame";

export default function ForgotPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await fetch("/api/auth/password/forgot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) }).catch(() => undefined);
    setBusy(false);
    setSent(true);
  };
  return (
    <AuthFrame>
      <h1 className="text-3xl font-bold tracking-tight text-navy">Reset your password</h1>
      {sent ? (
        <div className="ap-fade mt-4 rounded-2xl bg-emerald-50 p-4 text-[15px] text-navy">
          If <b>{email}</b> has an AsensoPro account, a reset link is on its way. The link works for 30 minutes. Check your spam folder if it does not arrive.
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4">
          <p className="text-[15px] text-stone-600">Enter the email you sign in with. We will send a link to choose a new password.</p>
          <Field label="Email"><Input type="email" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></Field>
          <Button type="submit" disabled={busy} className="min-h-12 w-full">{busy ? "Sending…" : "Send reset link"}</Button>
        </form>
      )}
      <p className="mt-8 text-sm"><Link href="/login" className="font-semibold text-navy underline underline-offset-2">Back to sign in</Link></p>
      <p className="mt-3 text-xs text-stone-500">Cashiers who sign in with a PIN: ask your owner or manager to reset it in Staff.</p>
    </AuthFrame>
  );
}
