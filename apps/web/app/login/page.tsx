"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, ErrorText, Field, Input } from "@/components/ui";

function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [needTotp, setNeedTotp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password, totpCode: totp }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (data?.error?.code === "totp_required") return setNeedTotp(true);
    if (!res.ok) return setError(data?.error?.message ?? "Sign-in failed");
    const next = params.get("next");
    window.location.href = data.mustEnroll2fa ? "/account" : next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Email">
        <Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </Field>
      <Field label="Password">
        <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </Field>
      {needTotp && (
        <Field label="Authenticator code" hint="6 digits from your authenticator app">
          <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={totp} onChange={(e) => setTotp(e.target.value)} autoFocus />
        </Field>
      )}
      <ErrorText>{error}</ErrorText>
      <Button type="submit" disabled={busy} className="w-full">
        {busy ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-stone-50 p-4">
      <div className="w-full max-w-sm rounded-lg border border-stone-200 bg-white p-6">
        <h1 className="mb-1 text-xl font-semibold text-emerald-900">AsensoPro</h1>
        <p className="mb-3 text-xs text-stone-500">by Precodes IT Solutions</p>
        <p className="mb-6 text-sm text-stone-600">Sign in to your business or Precodes account.</p>
        <Suspense>
          <LoginForm />
        </Suspense>
        <p className="mt-6 text-sm text-stone-600">
          New business? <Link href="/register" className="text-emerald-800 underline">Start a 14-day free trial</Link>
        </p>
      </div>
    </div>
  );
}
