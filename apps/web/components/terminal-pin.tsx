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

/** A person's own PIN for signing in on tablets and computers running the app. */
export function TerminalPin({ hasPin }: { hasPin: boolean }) {
  const toast = useToast();
  const [pin, setPin] = useState("");
  const [saved, setSaved] = useState(hasPin);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(pin)) return setError("Use 4 to 6 digits.");
    setError(null);
    setBusy(true);
    try {
      await api("/auth/pin", { method: "PUT", body: { pin } });
      setSaved(true);
      setPin("");
      toast("PIN saved. Your devices pick it up within a few minutes.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="PIN for the app">
      <form onSubmit={save} className="space-y-3">
        <p className="text-sm text-stone-700">
          {saved ? "You have a PIN. Enter a new one to change it." : "You sign in on the tablet or computer app with this PIN instead of your password. You have not set one yet."}
        </p>
        <Field label={saved ? "New PIN" : "PIN"} hint="4 to 6 digits. Do not share it: it shows who made each sale and approval.">
          <Input inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="max-w-40 tracking-[0.4em]" />
        </Field>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={busy || pin.length < 4}>{busy ? "Saving…" : "Save PIN"}</Button>
      </form>
    </Card>
  );
}
