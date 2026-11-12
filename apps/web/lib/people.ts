/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { manilaToday } from "./format";

/** "1h 20m" from minutes. */
export const dur = (min: number | null | undefined) => {
  if (!min) return "0m";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${m ? ` ${m}m` : ""}` : `${m}m`;
};

/** "8:05 AM" in Manila time. */
export const clock = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" }) : "–");

/** "Tue 11" for a YYYY-MM-DD. */
export const dayLabel = (d: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric" }) => new Date(`${d}T12:00:00+08:00`).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", ...opts });

/** 12-hour label for "HH:MM". */
export const hm12 = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
};

export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Monday of the week that holds `d`. */
export const weekStart = (d: string) => {
  const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
  return addDays(d, -((wd + 6) % 7));
};

/** The usual Philippine cutoffs: 1 to 15, and 16 to the last day of the month. */
export function currentCutoff(today = manilaToday()): { from: string; to: string } {
  const [y, m, d] = today.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return d <= 15 ? { from: `${y}-${mm}-01`, to: `${y}-${mm}-15` } : { from: `${y}-${mm}-16`, to: `${y}-${mm}-${last}` };
}

export function previousCutoff(today = manilaToday()) {
  return currentCutoff(addDays(currentCutoff(today).from, -1));
}

export const STATUS_TONE: Record<string, "neutral" | "good" | "warn" | "bad"> = { present: "good", open: "good", leave: "neutral", holiday: "neutral", rest: "neutral", upcoming: "neutral", absent: "bad", pending: "warn", approved: "good", rejected: "bad", cancelled: "neutral", active: "good", paid: "neutral", draft: "warn", released: "good" };

export const STATUS_TEXT: Record<string, string> = { present: "Present", open: "On duty", leave: "On leave", holiday: "Holiday", rest: "Rest day", upcoming: "Scheduled", absent: "Absent" };

/** "2026-11-11T08:05" style local input value from an ISO time, and back. */
export const toLocalInput = (iso: string | null | undefined) => (iso ? new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(0, 16) : "");
export const fromLocalInput = (v: string) => (v ? new Date(`${v}:00+08:00`).toISOString() : null);
