/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useMe } from "@/components/me";
import { ChangePassword } from "@/components/change-password";
import { TerminalPin } from "@/components/terminal-pin";
import { Button, Card, ErrorText, Field, Input, PageHeader, useToast } from "@/components/ui";

/** Password and two-factor setup. */
export default function AccountPage() {
  const { me, isProvider } = useMe();
  const toast = useToast();
  const [setup, setSetup] = useState<{ secret: string; otpauth: string; pending: string } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const start = async () => setSetup(await api("/auth/2fa/setup", { method: "POST", body: {} }));

  useEffect(() => {
    if (me && isProvider && !me.user.has_2fa && !setup) {
      start().catch(() => undefined);
    }
  }, [me, isProvider, setup]);

  const enable = async () => {
    try {
      await api("/auth/2fa/enable", { body: { pending: setup!.pending, code } });
      toast("Two-factor authentication is on. Sign in again to continue.");
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.href = "/login?next=/provider";
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="max-w-xl space-y-6">
      <PageHeader title="My account" description={me ? `${me.user.full_name} · ${me.user.email}` : undefined} />
      {isProvider && !me?.user.has_2fa && (
        <div className="rounded-2xl border border-accent/40 bg-accent/10 p-4 text-sm text-navy">
          <p className="font-semibold">Provider Admin security step required</p>
          <p className="mt-1 text-stone-700">Turn on two-factor authentication below to unlock the Provider Console (/provider). Add the setup key to Google Authenticator, Microsoft Authenticator, or iPhone Passwords, then enter the 6-digit code.</p>
        </div>
      )}
      <ChangePassword />
      {me && !isProvider && <TerminalPin hasPin={!!me.user.has_pin} />}
      <Card title="Two-factor authentication">
        {me?.user.has_2fa ? (
          <p className="text-sm">On. You will be asked for a code from your authenticator app at each sign-in.</p>
        ) : !setup ? (
          <div className="space-y-3">
            <p className="text-sm text-stone-700">Adds a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy) to every sign-in.</p>
            <Button onClick={start}>Set up</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm">In your authenticator app, add an account with this setup key, or open the link on your phone:</p>
            <code className="block break-all rounded bg-stone-100 p-2 text-sm">{setup.secret}</code>
            <a href={setup.otpauth} className="text-sm text-emerald-800 underline">Open in authenticator app</a>
            <Field label="Code from the app"><Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></Field>
            <ErrorText>{error}</ErrorText>
            <Button onClick={enable} disabled={code.length !== 6}>Turn on</Button>
          </div>
        )}
      </Card>
    </div>
  );
}
