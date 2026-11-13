/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Live camera that reads QR codes. `accept` turns what the camera read into
 * the value wanted, or null to keep looking (other QR codes may be in view).
 *
 * Uses the browser's own detector where it has one (Chrome on Android) and a
 * bundled reader everywhere else (iPhone, Windows, Mac), so it works on any
 * phone or laptop with a camera.
 */
export function QrScanner<T>({ accept, onResult, onUnavailable }: { accept: (raw: string) => T | null; onResult: (value: T) => void; onUnavailable: (why: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  // The latest callbacks, without restarting the camera when the parent re-renders.
  const cb = useRef({ accept, onResult, onUnavailable });
  cb.current = { accept, onResult, onUnavailable };

  useEffect(() => {
    let stop = false;
    let stream: MediaStream | null = null;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return cb.current.onUnavailable("This browser cannot open the camera. Type the code instead.");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch (e) {
        const denied = (e as DOMException)?.name === "NotAllowedError";
        return cb.current.onUnavailable(denied ? "Camera access is off. Allow the camera for this site, or type the code instead." : "No camera found on this device. Type the code instead.");
      }
      const el = video.current;
      if (stop || !el) return stream.getTracks().forEach((t) => t.stop());
      el.srcObject = stream;
      await el.play().catch(() => undefined);
      setReady(true);

      let read: () => Promise<string[]>;
      const Native = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> }; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
      const nativeOk = Native && (!Native.getSupportedFormats || (await Native.getSupportedFormats().catch(() => [] as string[])).includes("qr_code"));
      if (Native && nativeOk) {
        const det = new Native({ formats: ["qr_code"] });
        read = async () => (await det.detect(el)).map((f) => f.rawValue);
      } else {
        const jsQR = (await import("jsqr")).default;
        const canvas = document.createElement("canvas");
        const g = canvas.getContext("2d", { willReadFrequently: true });
        read = async () => {
          if (!g || !el.videoWidth) return [];
          // 640 px across is plenty for a QR that fills a third of the frame, and keeps old phones smooth.
          const scale = Math.min(1, 640 / el.videoWidth);
          canvas.width = Math.round(el.videoWidth * scale);
          canvas.height = Math.round(el.videoHeight * scale);
          g.drawImage(el, 0, 0, canvas.width, canvas.height);
          const img = g.getImageData(0, 0, canvas.width, canvas.height);
          const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
          return hit?.data ? [hit.data] : [];
        };
      }

      while (!stop) {
        const found = await read().catch(() => [] as string[]);
        for (const raw of found) {
          const value = cb.current.accept(raw);
          if (value !== null) {
            stop = true;
            navigator.vibrate?.(60);
            return cb.current.onResult(value);
          }
        }
        await new Promise((r) => setTimeout(r, 200));
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-3xl bg-navy">
      <video ref={video} className="h-full w-full object-cover" playsInline muted aria-label="Camera view" />
      {!ready && <div className="absolute inset-0 grid place-items-center text-sm text-white/80">Opening the camera…</div>}
      {/* Corner guides: where to hold the code. */}
      <div className="pointer-events-none absolute inset-[14%]" aria-hidden>
        {["left-0 top-0 border-l-4 border-t-4 rounded-tl-2xl", "right-0 top-0 border-r-4 border-t-4 rounded-tr-2xl", "left-0 bottom-0 border-l-4 border-b-4 rounded-bl-2xl", "right-0 bottom-0 border-r-4 border-b-4 rounded-br-2xl"].map((c) => (
          <span key={c} className={`absolute h-10 w-10 border-accent ${c}`} />
        ))}
      </div>
    </div>
  );
}
