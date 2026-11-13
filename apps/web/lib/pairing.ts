/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/** The letters and numbers a device code can contain (no 0/O or 1/I). */
const CODE = /^[A-HJ-NP-Z2-9]{8}$/;

/**
 * The 8-character code from what a camera read or a person typed: the QR on a
 * device holds `https://…/connect?code=ABCDEFGH`; people type `abcd-efgh`.
 * Returns null for anything else, so other QR codes in view are ignored.
 */
export function parsePairingCode(raw: string): string | null {
  const text = raw.trim();
  const fromUrl = /[?&]code=([A-Za-z0-9-]{8,9})(?:[&#]|$)/.exec(text)?.[1];
  // A typed code may have a dash or spaces; a URL without ?code= is some other QR.
  if (!fromUrl && /[/:?]/.test(text)) return null;
  const code = (fromUrl ?? text).toUpperCase().replace(/[\s-]/g, "");
  return CODE.test(code) ? code : null;
}

/** ABCD-EFGH, the way the device shows it. */
export function prettyCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** Formats what the person is typing: upper case, dash after four characters. */
export function formatCodeInput(typed: string): string {
  const c = typed.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}
