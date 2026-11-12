/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useEffect, useState } from "react";
import { api, useApi } from "@/lib/api";
import { label } from "@/lib/format";
import { LoginLinkCard } from "@/components/login-link-card";
import { useMe } from "@/components/me";
import { Button, Card, ErrorText, Field, Input, PageHeader, Select, useToast, Skeleton } from "@/components/ui";

const MODULES = ["barcode", "bulk_pricing", "purchasing", "variants", "modifiers", "recipes", "order_queue", "tables", "kitchen_tickets", "split_bill", "combos", "pickup_numbers", "transfers", "batches", "expiry", "appointments", "rooms", "delivery"];

export default function SettingsPage() {
  const toast = useToast();
  const biz = useApi("/businesses/me");
  const [f, setF] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (biz.data) setF({ ...biz.data, enabled_modules: JSON.parse(biz.data.enabled_modules || "[]") });
  }, [biz.data]);
  if (!f) return <div className="space-y-4"><Skeleton className="h-8 w-56" /><Skeleton className="h-64" /><Skeleton className="h-40" /></div>;

  const save = async () => {
    setError(null);
    try {
      await api("/businesses/me", { method: "PATCH", body: { name: f.name, contact_number: f.contact_number, address: f.address, tin: f.tin ?? "", receipt_header: f.receipt_header ?? "", receipt_footer: f.receipt_footer ?? "", website: f.website ?? "", ...(f.industry === "custom" ? { industry_label: f.industry_label ?? "" } : {}), vat_registered: !!f.vat_registered, sc_pwd_vat_exempt: !!f.sc_pwd_vat_exempt, deployment_mode: f.deployment_mode, enabled_modules: f.enabled_modules } });
      toast("Saved. Terminals pick this up at their next sync.");
      biz.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Business settings" />
      <OwnerOnly><LoginLinkCard /></OwnerOnly>
      <Card title="Business and receipts">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Business name"><Input value={f.name} onChange={set("name")} /></Field>
          <Field label="Contact number"><Input value={f.contact_number} onChange={set("contact_number")} /></Field>
          <Field label="Address"><Input value={f.address} onChange={set("address")} /></Field>
          <Field label="TIN"><Input value={f.tin ?? ""} onChange={set("tin")} /></Field>
          <Field label="Receipt header"><Input value={f.receipt_header ?? ""} onChange={set("receipt_header")} /></Field>
          <Field label="Receipt footer"><Input value={f.receipt_footer ?? ""} onChange={set("receipt_footer")} /></Field>
          {f.industry === "custom" && <Field label="Kind of business"><Input value={f.industry_label ?? ""} onChange={set("industry_label")} maxLength={60} /></Field>}
          <Field label="Business website (optional)"><Input value={f.website ?? ""} onChange={set("website")} placeholder="https://" /></Field>
        </div>
      </Card>
      <Card title="Tax">
        <p className="mb-3 text-sm text-stone-600">Confirm these with your accountant. AsensoPro is not BIR-accredited; the settings control how receipts and reports compute VAT and Senior/PWD discounts.</p>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.vat_registered} onChange={set("vat_registered")} /> VAT-registered ({f.vat_rate_bps / 100}% included in prices)</label>
        <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.sc_pwd_vat_exempt} onChange={set("sc_pwd_vat_exempt")} /> Senior/PWD purchases are VAT-exempt ({f.sc_pwd_discount_bps / 100}% discount after removing VAT)</label>
      </Card>
      <Card title="Setup">
        <Field label="Deployment"><Select value={f.deployment_mode} onChange={set("deployment_mode")}>{["standalone_tablet", "tablet_with_printer", "desktop", "multi_terminal", "multi_branch"].map((m) => <option key={m} value={m}>{label(m)}</option>)}</Select></Field>
        <fieldset className="mt-4 grid grid-cols-2 gap-1 sm:grid-cols-3">
          <legend className="mb-1 text-sm font-medium">Modules</legend>
          {MODULES.map((m) => <label key={m} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.enabled_modules.includes(m)} onChange={(e) => setF({ ...f, enabled_modules: e.target.checked ? [...f.enabled_modules, m] : f.enabled_modules.filter((x: string) => x !== m) })} /> {label(m)}</label>)}
        </fieldset>
      </Card>
      <ErrorText>{error}</ErrorText>
      <Button onClick={save}>Save settings</Button>
    </div>
  );
}

function OwnerOnly({ children }: { children: React.ReactNode }) {
  const { me } = useMe();
  return me?.isOwner ? <>{children}</> : null;
}
