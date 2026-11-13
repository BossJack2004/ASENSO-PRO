/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatCodeInput, parsePairingCode, prettyCode } from "@/lib/pairing";
import { useMe } from "@/components/me";
import { QrScanner } from "@/components/qr-scanner";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";

interface Found {
  code: string;
  platform: string;
  deviceLabel: string;
  hasPin: boolean;
}
interface Done {
  name: string;
  terminalCode: string;
  branchName: string;
}

const PLATFORM_ICON: Record<string, string> = { android: "📱", ios: "📱", windows: "💻", macos: "💻", linux: "💻", web: "🌐" };

/**
 * Connect a tablet, phone or computer to the business: scan the QR code the
 * app shows (or type its code), pick the branch, done. The app then signs
 * staff in by PIN and shows each person what their role allows.
 */
function Connect() {
  const router = useRouter();
  const params = useSearchParams();
  const { branches, branchId, can, me } = useMe();
  const [camera, setCamera] = useState(() => !parsePairingCode(params.get("code") ?? ""));
  const [cameraNote, setCameraNote] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [branch, setBranch] = useState("");
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");

  useEffect(() => {
    if (!branch && branches.length) setBranch(branchId ?? branches[0].id);
  }, [branches, branchId, branch]);

  const lookUp = useCallback(async (code: string) => {
    setError(null);
    setBusy(true);
    try {
      const f = await api<Found>(`/device-pairings/by-code/${code}`);
      setFound(f);
      setName(f.deviceLabel);
      setCamera(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  // Opened from the phone's own camera app, or from "Approve on this device" in the app: the code is in the link.
  useEffect(() => {
    const code = parsePairingCode(params.get("code") ?? "");
    if (code) {
      setCamera(false);
      void lookUp(code);
    }
  }, [params, lookUp]);

  const submitTyped = (e: React.FormEvent) => {
    e.preventDefault();
    const code = parsePairingCode(typed);
    if (!code) return setError("The code has 8 letters and numbers, like ABCD-EFGH. It is under the QR code on the device.");
    void lookUp(code);
  };

  const approve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!found) return;
    if (!found.hasPin && !/^\d{4,6}$/.test(pin)) return setError("Choose a PIN of 4 to 6 digits. You will use it to sign in on the device.");
    setError(null);
    setBusy(true);
    try {
      const r = await api<{ name: string; terminalCode: string; branchId: string }>("/device-pairings/approve", { body: { code: found.code, branchId: branch, name: name.trim() || undefined, pin: found.hasPin ? undefined : pin } });
      setDone({ name: r.name, terminalCode: r.terminalCode, branchName: branches.find((b) => b.id === r.branchId)?.name ?? "" });
      setFound(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setFound(null);
    setDone(null);
    setError(null);
    setTyped("");
    setPin("");
    setCameraNote(null);
    setCamera(true);
    if (params.get("code")) router.replace("/connect");
  };

  const shell = (children: React.ReactNode) => (
    <div className="mx-auto max-w-md space-y-5 pb-10">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-navy">Connect a device</h1>
        <p className="mt-1 text-[15px] text-stone-600">Open the AsensoPro app on the tablet, phone or computer. It shows a QR code. Scan it here.</p>
      </div>
      {children}
    </div>
  );

  if (me && !can("devices.manage")) {
    return shell(
      <div className="rounded-3xl border border-stone-200 bg-white p-6 text-[15px] text-stone-700">
        <p className="font-semibold text-navy">Only the owner can connect a device.</p>
        <p className="mt-1">Ask the owner to sign in here and scan the code, or to give you permission to manage devices.</p>
      </div>,
    );
  }

  if (done) {
    return shell(
      <div className="ap-fade rounded-3xl border border-stone-200 bg-white p-7 text-center">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-3xl text-navy" aria-hidden>✓</div>
        <h2 className="mt-4 text-xl font-bold text-navy">{done.name} is connected</h2>
        <p className="mt-1 text-[15px] text-stone-600">
          Terminal {done.terminalCode}{done.branchName ? `, ${done.branchName}` : ""}. It is loading your products and staff now. Sign in on it with your PIN.
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <Button onClick={reset} className="min-h-12">Connect another device</Button>
          <Link href="/branches" className="inline-flex min-h-11 items-center justify-center rounded-xl text-sm font-semibold text-navy hover:bg-stone-100">See all devices</Link>
        </div>
      </div>,
    );
  }

  if (found) {
    return shell(
      <form onSubmit={approve} className="ap-fade space-y-5 rounded-3xl border border-stone-200 bg-white p-6">
        <div className="flex items-center gap-4">
          <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-3xl" aria-hidden>{PLATFORM_ICON[found.platform] ?? "📱"}</div>
          <div>
            <p className="text-lg font-bold text-navy">{found.deviceLabel}</p>
            <p className="text-sm text-stone-500">Code {prettyCode(found.code)}</p>
          </div>
        </div>
        {branches.length > 1 && (
          <Field label="Which branch is it in?">
            <Select value={branch} onChange={(e) => setBranch(e.target.value)}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
          </Field>
        )}
        <Field label="Name for this device" hint="So you can tell your devices apart, like Counter 1 or Kitchen tablet.">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </Field>
        {!found.hasPin && (
          <Field label="Choose your PIN" hint="4 to 6 digits. You sign in on the device with this PIN instead of your password.">
            <Input inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="tracking-[0.4em]" autoFocus />
          </Field>
        )}
        <ErrorText>{error}</ErrorText>
        <div className="flex flex-col gap-2">
          <Button type="submit" disabled={busy || !branch} className="min-h-12 text-[15px]">{busy ? "Connecting…" : "Connect this device"}</Button>
          <Button type="button" variant="ghost" onClick={reset}>Cancel</Button>
        </div>
        <p className="text-xs text-stone-500">Only connect a device you can see in front of you. It will be able to sell and view records for your business.</p>
      </form>,
    );
  }

  return shell(
    <div className="space-y-4 rounded-3xl border border-stone-200 bg-white p-5">
      {camera ? (
        <>
          <QrScanner accept={parsePairingCode} onResult={(code) => void lookUp(code)} onUnavailable={(why) => { setCameraNote(why); setCamera(false); }} />
          <p className="text-center text-sm text-stone-600">Point the camera at the QR code on the device.</p>
        </>
      ) : (
        <div className="rounded-2xl bg-emerald-50 p-4 text-center">
          {cameraNote && <p className="mb-3 text-sm text-stone-700">{cameraNote}</p>}
          <Button type="button" onClick={() => { setCameraNote(null); setError(null); setCamera(true); }} className="min-h-12 w-full text-[15px]">Scan QR code with camera</Button>
        </div>
      )}
      <div className="flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-stone-400"><span className="h-px flex-1 bg-stone-200" />or type the code<span className="h-px flex-1 bg-stone-200" /></div>
      <form onSubmit={submitTyped} className="flex gap-2">
        <Input value={typed} onChange={(e) => setTyped(formatCodeInput(e.target.value))} placeholder="ABCD-EFGH" aria-label="Code shown on the device" autoCapitalize="characters" autoCorrect="off" spellCheck={false} className="text-center font-mono text-lg tracking-[0.25em] md:text-lg" />
        <Button type="submit" disabled={busy || typed.length < 9}>{busy ? "Checking…" : "Continue"}</Button>
      </form>
      <ErrorText>{error}</ErrorText>
      <p className="text-center text-sm text-stone-500">
        No app on the device yet? <Link href="/downloads" className="font-semibold text-navy underline underline-offset-2">Download it here</Link>
      </p>
    </div>,
  );
}

export default function ConnectPage() {
  return (
    <Suspense>
      <Connect />
    </Suspense>
  );
}
