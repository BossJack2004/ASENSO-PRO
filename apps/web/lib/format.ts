import { formatPHP } from "@precodes/core";

export const peso = (centavos: number | null | undefined) => (centavos === null || centavos === undefined ? "–" : formatPHP(centavos));

/** "₱1,250.50" or "1250.5" → 125050 centavos. */
export function toCentavos(input: string): number | null {
  const n = Number(input.replace(/[₱,\s]/g, ""));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

/** Today's date in Asia/Manila as YYYY-MM-DD. Report filters use Manila dates. */
export function manilaToday(offsetDays = 0): string {
  return new Date(Date.now() + 8 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

export function manilaTime(iso: string | null | undefined): string {
  if (!iso) return "–";
  return new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });
}

export const label = (s: string | null | undefined) => (s ?? "").replace(/_/g, " ");
