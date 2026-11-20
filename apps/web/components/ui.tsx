/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { createPortal } from "react-dom";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode, type Ref, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes } from "react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Button({ variant = "primary", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  const styles = {
    primary: "bg-emerald-800 text-white hover:bg-emerald-900 disabled:bg-emerald-800/50",
    secondary: "border border-stone-300 bg-white text-stone-800 hover:bg-stone-50 disabled:opacity-50",
    danger: "bg-red-700 text-white hover:bg-red-800 disabled:opacity-50",
    ghost: "text-stone-700 hover:bg-stone-100 disabled:opacity-50",
  }[variant];
  return <button {...p} className={cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-[15px] font-semibold md:min-h-10 md:text-sm transition active:scale-[0.98] disabled:cursor-not-allowed", styles, className)} />;
}

export function Input({ className, ref, ...p }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input ref={ref} {...p} className={cx("w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-base md:py-2 md:text-sm outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20", className)} />;
}

export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...p} className={cx("w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-base md:py-2 md:text-sm outline-none focus:border-emerald-700", className)}>
      {children}
    </select>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-stone-700">{label}</span>
      {children}
      {hint && <span className="block text-xs text-stone-500">{hint}</span>}
    </label>
  );
}

export function Card({ title, actions, children, className }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-2xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(2,32,95,0.04)]", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
          {title && <h2 className="font-semibold text-navy">{title}</h2>}
          <div className="flex gap-2">{actions}</div>
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Stat({ label, value, note, href }: { label: string; value: ReactNode; note?: string; href?: string }) {
  const body = (
    <>
      <div className="text-[13px] text-stone-500 md:text-sm">{label}</div>
      <div className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-navy md:text-3xl">{value}</div>
      {note && <div className="mt-1 text-xs text-stone-500">{note}</div>}
    </>
  );
  if (href) return <a href={href} className="block rounded-2xl border border-stone-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(2,32,95,0.04)] hover:border-emerald-700">{body}</a>;
  return (
    <div className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(2,32,95,0.04)]">
      <div className="text-[13px] text-stone-500 md:text-sm">{label}</div>
      <div className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-navy md:text-3xl">{value}</div>
      {note && <div className="mt-1 text-xs text-stone-500">{note}</div>}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "good" | "warn" | "bad" }) {
  const t = { neutral: "bg-stone-100 text-stone-700", good: "bg-green-100 text-green-800", warn: "bg-amber-100 text-amber-800", bad: "bg-red-100 text-red-800" }[tone];
  return <span className={cx("inline-block rounded px-2 py-0.5 text-xs font-medium", t)}>{children}</span>;
}

export function statusTone(s: string | null | undefined): "neutral" | "good" | "warn" | "bad" {
  if (!s) return "neutral";
  if (["active", "completed", "connected", "approved", "received", "succeeded", "processed", "resolved", "accepted"].includes(s)) return "good";
  if (["suspended", "cancelled", "revoked", "voided", "failed", "dead_letter", "rejected", "error", "expired"].includes(s)) return "bad";
  if (["pending", "open", "partially_refunded", "partially_received", "in_transit", "unused", "trial", "grace", "new", "pending_acceptance", "preparing"].includes(s)) return "warn";
  return "neutral";
}

/** Grey placeholder shown while data loads. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx("ap-skeleton", className ?? "h-4 w-full")} />;
}

/** A row of number tiles while they load. */
export function StatSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-stone-200/80 bg-white p-4">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="mt-3 h-7 w-28" />
          <Skeleton className="mt-3 h-3 w-20" />
        </div>
      ))}
    </div>
  );
}

export interface Column<T> {
  key: string;
  header: string;
  render?: (row: T) => ReactNode;
  align?: "right";
}

export function Table<T extends Record<string, any>>({ rows, columns, onRowClick, empty = "Nothing here yet" }: { rows: T[] | undefined; columns: Column<T>[]; onRowClick?: (r: T) => void; empty?: string }) {
  if (!rows)
    return (
      <div className="space-y-3 py-2" aria-busy="true" aria-label="Loading">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4">
            <Skeleton className="h-4 flex-[2]" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="hidden h-4 flex-1 md:block" />
          </div>
        ))}
      </div>
    );
  if (rows.length === 0) return <p className="text-sm text-stone-500">{empty}</p>;
  const [first, ...rest] = columns;
  return (
    <>
    {/* Phones: each row is a card. The first column is the title, the rest are label and value pairs. */}
    <ul className="divide-y divide-stone-100 md:hidden">
      {rows.map((r, i) => (
        <li key={(r.id as string) ?? i} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cx("py-3", onRowClick && "cursor-pointer active:bg-stone-50")}>
          <div className="text-[15px] font-medium">{first.render ? first.render(r) : String(r[first.key] ?? "–")}</div>
          <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {rest.map((c) => {
              const v = c.render ? c.render(r) : String(r[c.key] ?? "–");
              if (v === null || v === undefined || v === false || v === "") return null;
              return c.header ? (
                <div key={c.key} className="contents"><dt className="text-stone-500">{c.header}</dt><dd className="text-right tabular-nums">{v}</dd></div>
              ) : (
                <dd key={c.key} className="col-span-2">{v}</dd>
              );
            })}
          </dl>
        </li>
      ))}
    </ul>
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-stone-200 text-left text-xs text-stone-500">
            {columns.map((c) => (
              <th key={c.key} className={cx("px-2 py-2 font-medium", c.align === "right" && "text-right")}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={(r.id as string) ?? i} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cx("border-b border-stone-100", onRowClick && "cursor-pointer hover:bg-stone-50")}>
              {columns.map((c) => (
                <td key={c.key} className={cx("px-2 py-2", c.align === "right" && "text-right tabular-nums")}>
                  {c.render ? c.render(r) : String(r[c.key] ?? "–")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

export function Modal({ open, title, onClose, children, footer }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  if (!open || typeof document === "undefined") return null;
  // Portalled to <body> so page animations (which create a stacking context)
  // never put the phone tab bar on top of the sheet.
  return createPortal(
    <div className="ap-fade fixed inset-0 z-50 flex items-end justify-center bg-navy/40 backdrop-blur-[2px] md:items-center md:p-4" onMouseDown={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="ap-sheet max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl md:rounded-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
          <h2 className="font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="text-stone-500 hover:text-stone-800">
            ✕
          </button>
        </header>
        <div className="space-y-3 p-4">{children}</div>
        {footer && <footer className="sticky bottom-0 flex justify-end gap-2 border-t border-stone-200 bg-white px-4 py-3">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-[26px] font-bold leading-tight tracking-tight text-navy md:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-stone-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{children}</p>;
}

// Toasts ---------------------------------------------------------------------

type Toast = { id: number; text: string; error?: boolean };
const ToastCtx = createContext<(text: string, error?: boolean) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, error = false) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, error }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed inset-x-4 bottom-24 z-[60] space-y-2 md:inset-x-auto md:bottom-4 md:right-4" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={cx("ap-toast rounded-xl px-4 py-3 text-sm text-white shadow-lg", t.error ? "bg-red-700" : "bg-navy")}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

/** "Live · updated 4s ago": shows that numbers refresh by themselves. */
export function LiveBadge({ at }: { at: number | null | undefined }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  const ago = at ? Math.max(0, Math.round((Date.now() - at) / 1000)) : null;
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-semibold text-stone-600" aria-live="off">
      <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-emerald-500" /></span>
      Live{ago !== null ? ` · updated ${ago < 60 ? `${ago}s` : `${Math.round(ago / 60)}m`} ago` : ""}
    </span>
  );
}
