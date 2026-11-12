/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { peso, toCentavos } from "@/lib/format";
import { Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table } from "@/components/ui";

const FEATURES = ["*", "pos", "inventory", "reports.basic", "reports.advanced", "multi_terminal", "multi_branch", "purchasing", "backup.local", "backup.cloud", "integrations"];

export default function ProviderPlans() {
  const plans = useApi<any[]>("/provider/plans");
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ code: "", name: "", billingPeriod: "monthly", price: "", maxBranches: "1", maxTerminals: "1", maxUsers: "3", trialDays: "0", renewalGraceDays: "7", offlineGraceDays: "7", features: ["pos", "inventory"] as string[] });
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    try {
      await api("/provider/plans", { body: { ...f, price: toCentavos(f.price) ?? 0, maxBranches: Number(f.maxBranches), maxTerminals: Number(f.maxTerminals), maxUsers: Number(f.maxUsers), trialDays: Number(f.trialDays), renewalGraceDays: Number(f.renewalGraceDays), offlineGraceDays: Number(f.offlineGraceDays) } });
      setOpen(false);
      plans.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const n = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="space-y-6">
      <PageHeader title="Plans" description="New keys copy a plan's limits. Existing licenses keep theirs until changed." actions={<Button onClick={() => setOpen(true)}>New plan</Button>} />
      <Card>
        <Table rows={plans.data} columns={[{ key: "code", header: "Code" }, { key: "name", header: "Name" }, { key: "billing_period", header: "Billing" }, { key: "price", header: "Price", align: "right", render: (r) => peso(r.price) }, { key: "limits", header: "Branches/Terminals/Users", render: (r) => `${r.max_branches}/${r.max_terminals}/${r.max_users}` }, { key: "grace", header: "Renewal / offline grace", render: (r) => `${r.renewal_grace_days} / ${r.offline_grace_days} days` }, { key: "features", header: "Features", render: (r) => r.features.join(", ") }]} />
      </Card>
      <Modal open={open} title="New plan" onClose={() => setOpen(false)} footer={<Button onClick={save} disabled={!f.code || !f.name}>Save</Button>}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Code"><Input value={f.code} onChange={n("code")} /></Field>
          <Field label="Name"><Input value={f.name} onChange={n("name")} /></Field>
          <Field label="Billing"><Select value={f.billingPeriod} onChange={n("billingPeriod")}>{["monthly", "yearly", "trial", "custom"].map((b) => <option key={b}>{b}</option>)}</Select></Field>
          <Field label="Price (₱)"><Input value={f.price} onChange={n("price")} /></Field>
          <Field label="Max branches"><Input type="number" value={f.maxBranches} onChange={n("maxBranches")} /></Field>
          <Field label="Max terminals"><Input type="number" value={f.maxTerminals} onChange={n("maxTerminals")} /></Field>
          <Field label="Max users"><Input type="number" value={f.maxUsers} onChange={n("maxUsers")} /></Field>
          <Field label="Trial days"><Input type="number" value={f.trialDays} onChange={n("trialDays")} /></Field>
          <Field label="Renewal grace (days)"><Input type="number" value={f.renewalGraceDays} onChange={n("renewalGraceDays")} /></Field>
          <Field label="Offline grace (days)"><Input type="number" value={f.offlineGraceDays} onChange={n("offlineGraceDays")} /></Field>
        </div>
        <fieldset className="grid grid-cols-2 gap-1">{FEATURES.map((x) => <label key={x} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.features.includes(x)} onChange={(e) => setF({ ...f, features: e.target.checked ? [...f.features, x] : f.features.filter((y) => y !== x) })} /> {x === "*" ? "everything" : x}</label>)}</fieldset>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}
