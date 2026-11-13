/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { INDUSTRIES, INDUSTRY_GROUPS, MODULES } from "@precodes/core";
import { useEffect, useState } from "react";
import { api, useApi } from "@/lib/api";
import { label } from "@/lib/format";
import { LoginLinkCard } from "@/components/login-link-card";
import { useMe } from "@/components/me";
import { Button, Card, ErrorText, Field, Input, PageHeader, Select, useToast, Skeleton } from "@/components/ui";

export default function SettingsPage() {
  const toast = useToast();
  const { profile, reloadBusiness } = useMe();
  const isFreelance = profile.archetype === "freelance";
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
      await api("/businesses/me", {
        method: "PATCH",
        body: {
          name: f.name,
          contact_number: f.contact_number,
          address: f.address,
          tin: f.tin ?? "",
          receipt_header: f.receipt_header ?? "",
          receipt_footer: f.receipt_footer ?? "",
          website: f.website ?? "",
          industry: f.industry || undefined,
          ...(f.industry === "custom" ? { industry_label: f.industry_label ?? "" } : {}),
          vat_registered: !!f.vat_registered,
          sc_pwd_vat_exempt: !!f.sc_pwd_vat_exempt,
          deployment_mode: f.deployment_mode,
          enabled_modules: f.enabled_modules,
          loyalty_pesos_per_point: Math.max(0, Math.floor(Number(f.loyalty_pesos_per_point) || 0)),
          daily_summary_email: !!f.daily_summary_email,
        },
      });
      toast("Saved. Workspace menus and terminals updated.");
      biz.reload();
      await reloadBusiness();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title={profile.nav.settings} />
      <OwnerOnly><LoginLinkCard /></OwnerOnly>
      <Card title={isFreelance ? "Practice and invoice header" : "Business and receipts"}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={isFreelance ? "Practice or studio name" : "Business name"}><Input value={f.name} onChange={set("name")} /></Field>
          <Field label="Business category">
            <Select value={f.industry ?? ""} onChange={set("industry")}>
              <option value="">Select category…</option>
              {INDUSTRY_GROUPS.map((g) => (
                <optgroup key={g} label={g}>
                  {INDUSTRIES.filter((i) => i.group === g).map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
                </optgroup>
              ))}
            </Select>
          </Field>
          <Field label="Contact number"><Input value={f.contact_number} onChange={set("contact_number")} /></Field>
          <Field label={isFreelance ? "Registered address (printed on invoices)" : "Address"}><Input value={f.address} onChange={set("address")} /></Field>
          <Field label="TIN"><Input value={f.tin ?? ""} onChange={set("tin")} autoCorrect="off" autoCapitalize="none" spellCheck={false} /></Field>
          <Field label={isFreelance ? "Website or portfolio (optional)" : "Business website (optional)"}><Input value={f.website ?? ""} onChange={set("website")} placeholder="https://" autoCorrect="off" autoCapitalize="none" spellCheck={false} /></Field>
          <Field label={isFreelance ? "Invoice header" : "Receipt header"}><Input value={f.receipt_header ?? ""} onChange={set("receipt_header")} /></Field>
          <Field label={isFreelance ? "Invoice footer / bank details" : "Receipt footer"}><Input value={f.receipt_footer ?? ""} onChange={set("receipt_footer")} /></Field>
          {f.industry === "custom" && <Field label="Custom category name"><Input value={f.industry_label ?? ""} onChange={set("industry_label")} maxLength={60} /></Field>}
        </div>
      </Card>
      <Card title="Tax">
        <p className="mb-3 text-sm text-stone-600">Confirm these with your accountant. The settings control how invoices, receipts, and reports compute VAT and Senior/PWD discounts.</p>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.vat_registered} onChange={set("vat_registered")} /> VAT-registered ({f.vat_rate_bps / 100}% included in prices)</label>
        {!isFreelance && <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.sc_pwd_vat_exempt} onChange={set("sc_pwd_vat_exempt")} /> Senior/PWD purchases are VAT-exempt ({f.sc_pwd_discount_bps / 100}% discount after removing VAT)</label>}
      </Card>
      <Card title="Daily summary">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={!!f.daily_summary_email} onChange={set("daily_summary_email")} />
          <span>Email me yesterday&apos;s {profile.terms.salePlural.toLowerCase()} every morning at 9<br /><span className="text-xs text-stone-500">Total, how customers paid and the best sellers, sent to {f.email}. No email on days with no {profile.terms.salePlural.toLowerCase()}.</span></span>
        </label>
      </Card>
      {!isFreelance && (
        <Card title="Suki points">
          <p className="mb-3 text-sm text-stone-600">Named customers earn points when they pay. Use them for rewards from the {profile.nav.customers} page. Points are taken back if a sale is voided.</p>
          <Field label="1 point for every … pesos spent (0 = off)" hint={Number(f.loyalty_pesos_per_point) > 0 ? `A ₱500 sale earns ${Math.floor(500 / Number(f.loyalty_pesos_per_point))} points.` : "Points are off."}>
            <Input type="number" min={0} step={1} inputMode="numeric" value={f.loyalty_pesos_per_point ?? 0} onChange={set("loyalty_pesos_per_point")} className="max-w-[10rem]" />
          </Field>
        </Card>
      )}
      <Card title="Setup & active modules">
        <Field label="Deployment"><Select value={f.deployment_mode} onChange={set("deployment_mode")}>{["standalone_tablet", "tablet_with_printer", "desktop", "multi_terminal", "multi_branch"].map((m) => <option key={m} value={m}>{label(m)}</option>)}</Select></Field>
        <fieldset className="mt-4 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          <legend className="mb-1 text-sm font-medium">Enabled modules</legend>
          {MODULES.map((m) => <label key={m.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.enabled_modules.includes(m.id)} onChange={(e) => setF({ ...f, enabled_modules: e.target.checked ? [...f.enabled_modules, m.id] : f.enabled_modules.filter((x: string) => x !== m.id) })} /> {m.label}</label>)}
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
