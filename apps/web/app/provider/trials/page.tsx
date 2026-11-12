/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { api, useApi } from "@/lib/api";
import { manilaTime } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Card, PageHeader, Table, useToast } from "@/components/ui";

/** Trials ending in the next 14 days or ended in the last 14, with how much each business has used AsensoPro. */
export default function Trials() {
  const { can } = useMe();
  const toast = useToast();
  const list = useApi<any[]>("/provider/trials");
  const extend = async (r: any, days: number) => {
    await api(`/provider/licenses/${r.license_id}/actions`, { body: { action: "extend", days } });
    toast(`${r.name}: trial extended ${days} days`);
    list.reload();
  };
  const warm = (r: any) => (r.sales > 20 ? "Using it daily" : r.sales > 0 ? "Tried selling" : r.products > 0 ? "Set up, no sales" : "Signed up only");
  return (
    <div className="space-y-5">
      <PageHeader title="Trials to follow up" description="Call the ones using it daily first. Each trial gets an email 3 days and 1 day before it ends." />
      <Card>
        <Table rows={list.data} empty="No trials ending soon" columns={[
          { key: "name", header: "Business", render: (r) => <Link className="font-medium underline" href={`/provider/businesses/${r.tenant_id}`}>{r.name}</Link> },
          { key: "daysLeft", header: "Ends", render: (r) => <Badge tone={r.daysLeft < 0 ? "bad" : r.daysLeft <= 3 ? "warn" : "neutral"}>{r.daysLeft < 0 ? `ended ${-r.daysLeft}d ago` : `in ${r.daysLeft}d`}</Badge> },
          { key: "sales", header: "Use", render: (r) => <><div>{warm(r)}</div><div className="text-xs text-slate-500">{r.sales} sales, {r.products} products, {r.users} users{r.last_sale_at ? `, last ${manilaTime(r.last_sale_at)}` : ""}</div></> },
          { key: "owner_name", header: "Owner", render: (r) => <><div>{r.owner_name}</div><div className="flex gap-3 text-xs"><a className="underline" href={`tel:${String(r.contact_number).replace(/[^\d+]/g, "")}`}>{r.contact_number}</a><a className="underline" href={`mailto:${r.email}`}>Email</a></div></> },
          { key: "license_id", header: "", render: (r) => can("provider.licenses.manage") ? <div className="flex gap-1"><Button variant="ghost" onClick={() => extend(r, 7)}>+7 days</Button></div> : null },
        ]} />
      </Card>
    </div>
  );
}
