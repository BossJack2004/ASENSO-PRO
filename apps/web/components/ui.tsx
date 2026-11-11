"use client";

import { createContext, useCallback, useContext, useState, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes } from "react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Button({ variant = "primary", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  const styles = {
    primary: "bg-emerald-800 text-white hover:bg-emerald-900 disabled:bg-emerald-800/50",
    secondary: "border border-stone-300 bg-white text-stone-800 hover:bg-stone-50 disabled:opacity-50",
    danger: "bg-red-700 text-white hover:bg-red-800 disabled:opacity-50",
    ghost: "text-stone-700 hover:bg-stone-100 disabled:opacity-50",
  }[variant];
  return <button {...p} className={cx("inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed", styles, className)} />;
}

export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx("w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20", className)} />;
}

export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...p} className={cx("w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-700", className)}>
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
    <section className={cx("rounded-xl border border-stone-200 bg-white", className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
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
      <div className="text-sm text-stone-500">{label}</div>
      <div className="mt-1 text-3xl font-bold tracking-tight tabular-nums text-navy">{value}</div>
      {note && <div className="mt-1 text-xs text-stone-500">{note}</div>}
    </>
  );
  if (href) return <a href={href} className="block rounded-xl border border-stone-200 bg-white p-4 hover:border-emerald-700">{body}</a>;
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4">
      <div className="text-sm text-stone-500">{label}</div>
      <div className="mt-1 text-3xl font-bold tracking-tight tabular-nums text-navy">{value}</div>
      {note && <div className="mt-1 text-xs text-stone-500">{note}</div>}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "good" | "warn" | "bad" }) {
  const t = { neutral: "bg-stone-100 text-stone-700", good: "bg-emerald-100 text-emerald-800", warn: "bg-amber-100 text-amber-800", bad: "bg-red-100 text-red-800" }[tone];
  return <span className={cx("inline-block rounded px-2 py-0.5 text-xs font-medium", t)}>{children}</span>;
}

export function statusTone(s: string | null | undefined): "neutral" | "good" | "warn" | "bad" {
  if (!s) return "neutral";
  if (["active", "completed", "connected", "approved", "received", "succeeded", "processed", "resolved", "accepted"].includes(s)) return "good";
  if (["suspended", "cancelled", "revoked", "voided", "failed", "dead_letter", "rejected", "error", "expired"].includes(s)) return "bad";
  if (["pending", "open", "partially_refunded", "partially_received", "in_transit", "unused", "trial", "grace", "new", "pending_acceptance", "preparing"].includes(s)) return "warn";
  return "neutral";
}

export interface Column<T> {
  key: string;
  header: string;
  render?: (row: T) => ReactNode;
  align?: "right";
}

export function Table<T extends Record<string, any>>({ rows, columns, onRowClick, empty = "Nothing here yet" }: { rows: T[] | undefined; columns: Column<T>[]; onRowClick?: (r: T) => void; empty?: string }) {
  if (!rows) return <p className="text-sm text-stone-500">Loading…</p>;
  if (rows.length === 0) return <p className="text-sm text-stone-500">{empty}</p>;
  return (
    <div className="overflow-x-auto">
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
  );
}

export function Modal({ open, title, onClose, children, footer }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white shadow-xl" onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
          <h2 className="font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="text-stone-500 hover:text-stone-800">
            ✕
          </button>
        </header>
        <div className="space-y-3 p-4">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-stone-200 px-4 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-navy">{title}</h1>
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
      <div className="fixed bottom-4 right-4 z-[60] space-y-2" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={cx("rounded-md px-4 py-2 text-sm text-white shadow-lg", t.error ? "bg-red-700" : "bg-stone-900")}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
