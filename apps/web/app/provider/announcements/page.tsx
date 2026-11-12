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
import { manilaTime } from "@/lib/format";
import { Badge, Button, Card, ErrorText, Field, Input, PageHeader, Select, Table, useToast } from "@/components/ui";

/** Messages shown on top of business dashboards: maintenance, new features, reminders. */
export default function AnnouncementsAdmin() {
  const toast = useToast();
  const list = useApi<any[]>("/provider/announcements");
  const biz = useApi<any[]>("/provider/businesses");
  const [f, setF] = useState({ title: "", body: "", tone: "info", endsAt: "", who: "all", tenantIds: [] as string[] });
  const [error, setError] = useState<string | null>(null);
  const post = async () => {
    setError(null);
    try {
      await api("/provider/announcements", { body: { title: f.title, body: f.body, tone: f.tone, endsAt: f.endsAt ? new Date(`${f.endsAt}T23:59:00+08:00`).toISOString() : undefined, tenantIds: f.who === "some" ? f.tenantIds : undefined } });
      toast("Posted. Businesses see it the next time a page opens.");
      setF({ title: "", body: "", tone: "info", endsAt: "", who: "all", tenantIds: [] });
      list.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const live = (a: any) => !a.ends_at || Date.parse(a.ends_at) > Date.now();
  return (
    <div className="space-y-5">
      <PageHeader title="Announcements" description="Shown on top of every page of the business dashboard until the person closes it or it ends." />
      <Card title="New announcement">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title"><Input value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Maintenance on Sunday, 2 to 3 AM" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Kind"><Select value={f.tone} onChange={(e) => setF({ ...f, tone: e.target.value })}><option value="info">Information</option><option value="warning">Warning</option><option value="new">New feature</option></Select></Field>
            <Field label="Show until (optional)"><Input type="date" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
          </div>
          <div className="sm:col-span-2"><Field label="Message"><textarea className="w-full rounded-xl border border-stone-300 p-3 text-sm" rows={3} maxLength={1000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field></div>
          <Field label="Who sees it"><Select value={f.who} onChange={(e) => setF({ ...f, who: e.target.value })}><option value="all">Every business</option><option value="some">Only the businesses I pick</option></Select></Field>
          {f.who === "some" && (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-line p-2 sm:col-span-2">
              {(biz.data ?? []).map((b) => <label key={b.tenant_id} className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={f.tenantIds.includes(b.tenant_id)} onChange={(e) => setF({ ...f, tenantIds: e.target.checked ? [...f.tenantIds, b.tenant_id] : f.tenantIds.filter((x) => x !== b.tenant_id) })} />{b.name}</label>)}
            </div>
          )}
        </div>
        <ErrorText>{error}</ErrorText>
        <Button className="mt-3" onClick={post} disabled={!f.title || !f.body || (f.who === "some" && !f.tenantIds.length)}>Post announcement</Button>
      </Card>
      <Card title="Posted">
        <Table rows={list.data} empty="None yet" columns={[
          { key: "title", header: "Title", render: (r) => <><div className="font-medium">{r.title}</div><div className="text-xs text-slate-500">{r.body}</div></> },
          { key: "audience", header: "For", render: (r) => (r.audience ? `${JSON.parse(r.audience).length} business(es)` : "Everyone") },
          { key: "dismissed", header: "Closed by", align: "right" },
          { key: "ends_at", header: "Status", render: (r) => <Badge tone={live(r) ? "good" : "neutral"}>{live(r) ? (r.ends_at ? `until ${manilaTime(r.ends_at)}` : "showing") : "ended"}</Badge> },
          { key: "id", header: "", render: (r) => live(r) ? <Button variant="ghost" onClick={async () => { await api(`/provider/announcements/${r.id}/end`, { body: {} }); list.reload(); }}>End now</Button> : null },
        ]} />
      </Card>
    </div>
  );
}
