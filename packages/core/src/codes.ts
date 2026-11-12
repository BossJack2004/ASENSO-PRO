/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Asenso Codes: the QR and barcode printed on claim stubs, deposit slips,
 * membership passes, quotations and booking receipts.
 *
 * A code looks like AP-JO-000123-K7F2Q9XM:
 *   AP      marks it as ours, so the POS Scan button knows what it is
 *   JO      the kind (job order, deposit, membership, quotation, booking, menu order)
 *   000123  the number staff and customers read out ("JO-000123")
 *   K7F2..  8 random characters, so a code cannot be guessed or made up
 *
 * The full code is stored on the record and looked up exactly. Only dashes,
 * capitals and digits are used so USB scanners, phone cameras and typing all work.
 */

export const CODE_KINDS = {
  JO: "job_order",
  DP: "deposit",
  MB: "membership",
  QT: "quotation",
  BK: "booking",
  OR: "menu_order",
} as const;
export type CodePrefix = keyof typeof CODE_KINDS;
export type CodeKind = (typeof CODE_KINDS)[CodePrefix];

const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O or 1/I

export function randomToken(length = 8): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** "JO-000123": the number people say and type. */
export function codeNumber(prefix: CodePrefix, seq: number): string {
  return `${prefix}-${String(seq).padStart(6, "0")}`;
}

export function makeCode(prefix: CodePrefix, seq: number, token = randomToken()): string {
  return `AP-${codeNumber(prefix, seq)}-${token}`;
}

export interface ParsedCode {
  code: string;
  prefix: CodePrefix;
  kind: CodeKind;
  number: string;
  seq: number;
}

/**
 * Reads a scanned or typed code. Accepts the full code, a tracking link that
 * ends in one, lower case, and spaces. Returns null for anything else, so the
 * Scan box can fall back to a product barcode search.
 */
export function parseCode(text: string): ParsedCode | null {
  const m = /AP-?([A-Z]{2})-?(\d{6})-?([2-9A-HJ-NP-Z]{8})\s*$/.exec(text.trim().toUpperCase().replace(/\s+/g, ""));
  if (!m) return null;
  const prefix = m[1] as CodePrefix;
  if (!(prefix in CODE_KINDS)) return null;
  const seq = Number(m[2]);
  return { code: `AP-${prefix}-${m[2]}-${m[3]}`, prefix, kind: CODE_KINDS[prefix], number: `${prefix}-${m[2]}`, seq };
}
