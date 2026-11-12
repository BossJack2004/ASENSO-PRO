/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";

export interface Me {
  user: { id: string; tenant_id: string | null; email: string; full_name: string; has_2fa: number };
  permissions: string[];
  isOwner: boolean;
  branches: "all" | string[];
  /** True after the owner made the account or reset the password. */
  mustChangePassword?: boolean;
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  address: string | null;
}

interface MeState {
  me: Me | null;
  branches: Branch[];
  /** Branch picked in the top bar; null means all branches the user can see. */
  branchId: string | null;
  /** Industry modules turned on for the business (Settings → Modules). */
  modules: string[];
  /** White label set by Precodes in the Business Builder. */
  brand: { displayName?: string; primary?: string; accent?: string; logo?: string };
  businessName: string | null;
  setBranchId: (id: string | null) => void;
  can: (permission: string) => boolean;
  isProvider: boolean;
  reloadBranches: () => Promise<void>;
}

const Ctx = createContext<MeState | null>(null);

export function MeProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchIdState] = useState<string | null>(null);
  const [modules, setModules] = useState<string[]>([]);
  const [brand, setBrand] = useState<MeState["brand"]>({});
  const [businessName, setBusinessName] = useState<string | null>(null);

  const reloadBranches = async () => {
    const b = await api<Branch[]>("/branches");
    setBranches(b);
    // Users assigned to one branch always work in it.
    if (b.length === 1) setBranchIdState(b[0].id);
  };

  useEffect(() => {
    api<Me>("/auth/me").then(async (m) => {
      setMe(m);
      if (m.user.tenant_id) {
        await reloadBranches();
        const biz = await api<{ enabled_modules: string; brand: string | null; name: string }>("/businesses/me").catch(() => null);
        if (biz) {
          setModules(JSON.parse(biz.enabled_modules || "[]"));
          // Features switched on and allowed by the plan, tools included, for menus.
          api<{ items: { id: string; on: boolean }[] }>("/business/features").then((f) => setModules(f.items.filter((i) => i.on).map((i) => i.id))).catch(() => undefined);
          setBrand(biz.brand ? JSON.parse(biz.brand) : {});
          setBusinessName(biz.name);
        }
      }
      try {
        const saved = localStorage.getItem("pc_branch");
        if (saved) setBranchIdState(saved);
      } catch {
        // storage unavailable; keep the default
      }
    });
  }, []);

  const setBranchId = (id: string | null) => {
    setBranchIdState(id);
    try {
      id ? localStorage.setItem("pc_branch", id) : localStorage.removeItem("pc_branch");
    } catch {
      // ignore
    }
  };

  const value: MeState = {
    me,
    branches,
    branchId: branchId && branches.some((b) => b.id === branchId) ? branchId : branches.length === 1 ? branches[0].id : null,
    setBranchId,
    modules,
    brand,
    businessName,
    can: (p) => !!me?.permissions.includes(p),
    isProvider: !!me && me.user.tenant_id === null,
    reloadBranches,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMe(): MeState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useMe outside MeProvider");
  return v;
}

/** For pages that need one branch (inventory, readings): returns it, or asks the user to pick one. */
export function useBranchRequired(): { branchId: string | null; prompt: ReactNode } {
  const { branchId, branches } = useMe();
  const prompt = branchId ? null : <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Pick a branch in the top bar to continue. You have {branches.length} branches.</p>;
  return { branchId, prompt };
}
