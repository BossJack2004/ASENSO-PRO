/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { Button, Card, ErrorText, Field, Input, useToast } from "@/components/ui";

/** Used here and on the first sign-in with a temporary password. */
export function ChangePassword({ onDone, first = false }: { onDone?: () => void; first?: boolean }) {
  const toast = useToast();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mismatch = again.length > 0 && again !== next;
  const save = async () => {
    setError(null);
    setBusy(true);
    try {
      await api("/me/password", { body: { currentPassword: cur, newPassword: next } });
      toast("Password changed. Other devices were signed out.");
      setCur(""); setNext(""); setAgain("");
      onDone?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={first ? "Choose your own password" : "Change password"}>
      <div className="space-y-3">
        {first && <p className="text-sm text-slate-700">You signed in with a temporary password. Pick one only you know before you continue.</p>}
        <Field label={first ? "Temporary password" : "Current password"}><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
        <Field label="New password" hint="At least 8 characters"><Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        <Field label="Type it again" hint={mismatch ? "These do not match yet" : undefined}><Input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
        <ErrorText>{error}</ErrorText>
        <Button className="w-full sm:w-auto" onClick={save} disabled={busy || !cur || next.length < 8 || next !== again}>Save new password</Button>
      </div>
    </Card>
  );
}
