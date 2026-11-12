/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { parseScaleLine, type ScaleReading } from "@precodes/core";

/**
 * Reads a USB or RS-232 weighing scale from the browser with Web Serial
 * (Chrome and Edge on Windows, Mac and Linux). The first time, the browser
 * asks which port the scale is on; after that the port is remembered.
 */
export const webSerialAvailable = () => typeof navigator !== "undefined" && "serial" in navigator;

export async function readScale(onReading: (r: ScaleReading) => void, signal: AbortSignal, baudRate = 9600): Promise<void> {
  const serial = (navigator as any).serial;
  const ports = await serial.getPorts();
  const port = ports[0] ?? (await serial.requestPort());
  if (!port.readable) await port.open({ baudRate });
  const reader = port.readable.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  signal.addEventListener("abort", () => { reader.cancel().catch(() => undefined); });
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const parts = buf.split(/\r?\n|\r/);
      buf = parts.pop() ?? "";
      for (const line of parts) {
        const r = parseScaleLine(line);
        if (r) onReading(r);
      }
    }
  } finally {
    reader.releaseLock();
    await port.close().catch(() => undefined);
  }
}
