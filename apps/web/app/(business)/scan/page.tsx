/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { parseCode } from "@precodes/core";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { Button, Card, ErrorText, Input, PageHeader } from "@/components/ui";

/** Where each kind of scanned code opens. */
const OPEN: Record<string, (id: string) => string> = {
  job_order: (id) => `/job-orders?open=${id}`,
  deposit: (id) => `/deposits?open=${id}`,
  membership: (id) => `/members?open=${id}`,
  quotation: (id) => `/quotations?open=${id}`,
  booking: (id) => `/events?open=${id}`,
  menu_order: (id) => `/pos?menuOrder=${id}`,
};

/**
 * Scan a claim stub, deposit slip, pass, quotation or booking receipt.
 * Works with a USB or Bluetooth barcode scanner (it types into the box), or
 * with the camera on phones and browsers that can read QR codes.
 */
function Scan() {
  const router = useRouter();
  const params = useSearchParams();
  const [text, setText] = useState(params.get("code") ?? "");
  const [error, setError] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  const open = async (raw: string) => {
    setError(null);
    // A typed menu order number ("123" or "OR-000123").
    if (/^\s*(OR-?)?\d{1,6}\s*$/i.test(raw)) {
      try { const o = await api(`/menu-orders/by-number/${encodeURIComponent(raw.trim())}`); return router.push(`/pos?menuOrder=${o.id}`); }
      catch (e) { return setError((e as Error).message); }
    }
    const c = parseCode(raw);
    if (!c) return setError("That is not an AsensoPro code. Product barcodes are scanned on the Sell screen.");
    try {
      const r = await api(`/codes/${encodeURIComponent(c.code)}`);
      const to = OPEN[r.kind];
      if (!to) return setError(`${r.title}: this kind of code opens on the next update.`);
      router.push(to(r.id));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => { if (params.get("code")) void open(params.get("code")!); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!camera) return;
    const Detector = (window as any).BarcodeDetector;
    if (!Detector) { setError("This browser cannot use the camera for codes. Use a barcode scanner or type the code."); setCamera(false); return; }
    let stop = false;
    let stream: MediaStream | null = null;
    (async () => {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      if (!video.current) return;
      video.current.srcObject = stream;
      await video.current.play();
      const det = new Detector({ formats: ["qr_code", "code_128"] });
      while (!stop) {
        const found = await det.detect(video.current).catch(() => []);
        const hit = found.map((f: any) => f.rawValue).find((v: string) => parseCode(v));
        if (hit) { stop = true; setCamera(false); void open(hit); break; }
        await new Promise((r) => setTimeout(r, 250));
      }
    })().catch(() => { setError("Camera not allowed. Allow camera access, or type the code."); setCamera(false); });
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [camera]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <PageHeader title="Scan" description="Claim stubs and other AsensoPro codes" />
      <Card>
        <form onSubmit={(e) => { e.preventDefault(); void open(text); }} className="flex gap-2">
          <Input autoFocus placeholder="Scan a code, or type a menu order number" value={text} onChange={(e) => setText(e.target.value)} />
          <Button type="submit">Open</Button>
        </form>
        <div className="mt-3">
          {camera ? <video ref={video} className="w-full rounded-xl bg-black" playsInline muted /> : <Button variant="secondary" onClick={() => setCamera(true)}>Use camera</Button>}
        </div>
        <ErrorText>{error}</ErrorText>
      </Card>
    </div>
  );
}

export default function Page() {
  return <Suspense><Scan /></Suspense>;
}
