/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useCallback, useEffect, useState } from "react";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

/** Calls the API through the same-origin proxy. `path` is relative to /api/v1, e.g. "/sales". */
export async function api<T = any>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/proxy${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: { "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  if (res.status === 401 && typeof window !== "undefined") {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    throw new ApiError(401, "unauthorized", "session ended");
  }
  const text = await res.text();
  const data = text ? (res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text) : null;
  if (!res.ok) {
    const e = data?.error ?? {};
    throw new ApiError(res.status, e.code ?? "error", e.message ?? `HTTP ${res.status}`, e.details);
  }
  return data as T;
}

/**
 * Fetch-on-mount with reload. `path` null skips the request (e.g. until a branch is picked).
 * `live` (milliseconds) refetches quietly on that interval while the tab is
 * visible, and right away when it becomes visible again, so sales made on the
 * tablets show up without pressing refresh.
 */
export function useApi<T = any>(path: string | null, opts: { live?: number } = {}) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      setData(await api<T>(path));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    void load();
  }, [load]);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  useEffect(() => {
    if (data !== undefined) setUpdatedAt(Date.now());
  }, [data]);
  const live = opts.live;
  useEffect(() => {
    if (!path || !live) return;
    let busy = false;
    const quiet = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        setData(await api<T>(path));
        setError(null);
      } catch {
        // Keep the last numbers on screen; the next tick tries again.
      } finally {
        busy = false;
      }
    };
    const t = window.setInterval(quiet, live);
    const onShow = () => document.visibilityState === "visible" && void quiet();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [path, live]);
  return { data, error, loading, reload: load, updatedAt };
}

export function downloadCsv(path: string) {
  const sep = path.includes("?") ? "&" : "?";
  window.location.href = `/api/proxy${path}${sep}format=csv`;
}

export function qs(params: Record<string, string | number | null | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/**
 * Re-runs `reload` every `ms` while the tab is visible, and once right away
 * when the tab comes back. A hidden tab makes no requests, which keeps
 * screens left open overnight from using up the Cloudflare request budget.
 */
export function usePolling(reload: () => unknown, ms: number) {
  useEffect(() => {
    let t: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      if (t) clearInterval(t);
      t = setInterval(() => {
        if (!document.hidden) void reload();
      }, ms);
    };
    const onVis = () => {
      if (!document.hidden) void reload();
    };
    start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      if (t) clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [reload, ms]);
}
