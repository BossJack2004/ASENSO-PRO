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
    <div className="grid min-h-screen md:grid-cols-[1fr_480px]">
      <div className="hidden flex-col justify-between bg-navy p-12 text-white md:flex">
        <div className="flex items-center gap-4">
          <img src="/logo.png" alt="AsensoPro, Sell Manage Grow" width={112} height={112} className="h-28 w-28" />
          <div className="text-sm text-white/70">by Precodes IT Solutions</div>
        </div>
        <div className="max-w-md">
          <p className="text-4xl font-bold leading-tight tracking-tight">Your sales, stock and staff, from the counter or from home.</p>
          <p className="mt-4 text-white/70">Owners and managers see reports for every branch. Cashiers go straight to the sell screen. Precodes staff manage licenses and support.</p>
        </div>
        <a href="https://asensopro.com" className="text-sm text-white/60 hover:text-white">asensopro.com</a>
      </div>
      <div className="flex items-center justify-center bg-white p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 md:hidden">
            <img src="/logo.png" alt="AsensoPro, Sell Manage Grow" width={96} height={96} className="mb-2 h-24 w-24" />
            <div className="text-sm text-stone-500">by Precodes IT Solutions</div>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-navy">Sign in</h1>
          <p className="mb-6 mt-1 text-sm text-stone-600">Use the email and password from your owner or from Precodes.</p>
          <Suspense>
            <LoginForm />
          </Suspense>
          <p className="mt-8 text-sm text-stone-600">
            New business? <Link href="/register" className="font-medium text-emerald-800 underline">Start a 14-day free trial</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
