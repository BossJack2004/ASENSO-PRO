/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useEffect, useState } from "react";
import { api, useApi, qs } from "@/lib/api";
import { manilaTime, manilaToday, peso } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table } from "@/components/ui";
import { CpallyStrip } from "@/components/cpally";

export default function ReadingsPage() {
  const { branchId, can } = useMe();
  const devices = useApi<any[]>(can("devices.manage") || can("readings.x") ? "/devices" : null);
  const activeDevices = (devices.data ?? []).filter((d) => d.status === "active" && (!branchId || d.branch_id === branchId));
  const [deviceId, setDeviceId] = useState("");
  useEffect(() => {
    if (!deviceId && activeDevices.length === 1) setDeviceId(activeDevices[0].id);
    else if (deviceId && activeDevices.length > 0 && !activeDevices.some((d) => d.id === deviceId)) setDeviceId("");
  }, [deviceId, activeDevices]);
  const [day, setDay] = useState(manilaToday());
  const history = useApi<any[]>(`/readings${qs({ deviceId })}`);
  const [result, setResult] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [verify, setVerify] = useState<any | null>(null);

  const run = async (kind: "x" | "z") => {
    setError(null);
    if (kind === "z" && !confirm(`Run the Z-reading for ${day}? This closes the day for this terminal and can be done once.`)) return;
    try {
      setResult(await api(`/readings/${kind}`, { body: { deviceId, businessDate: day } }));
      history.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="X and Z readings" description="Per terminal. Z-reading runs once per business day and carries the grand total forward. Readings are never edited." />
      <CpallyStrip />
      <Card>
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Terminal"><Select value={deviceId} onChange={(e) => setDeviceId(e.target.value)}><option value="">Choose…</option>{activeDevices.map((d) => <option key={d.id} value={d.id}>{d.terminal_code} · {d.name}</option>)}</Select></Field>
          <Field label="Business date"><Input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
          <div className="flex items-end gap-2 sm:col-span-2">
            <Button variant="secondary" disabled={!deviceId} onClick={() => run("x")}>X-reading</Button>
            {can("readings.z") && <Button disabled={!deviceId} onClick={() => run("z")}>Z-reading</Button>}
            {can("audit.view") && <Button variant="ghost" disabled={!deviceId} onClick={async () => setVerify(await api(`/journal/${deviceId}/verify`))}>Check journal</Button>}
          </div>
        </div>
        <div className="mt-3"><ErrorText>{error}</ErrorText></div>
        {verify && <p className="mt-3 text-sm">{verify.valid ? <Badge tone="good">Journal intact</Badge> : <Badge tone="bad">Journal altered at {verify.brokenAt}</Badge>} {verify.entries} entries checked</p>}
      </Card>
      <Card title="History">
        <Table rows={history.data} columns={[{ key: "created_at", header: "Run", render: (r) => manilaTime(r.created_at) }, { key: "kind", header: "Type", render: (r) => <Badge tone={r.kind === "Z" ? "good" : "neutral"}>{r.kind}{r.z_counter ? ` #${r.z_counter}` : ""}</Badge> }, { key: "business_date", header: "Date" }, { key: "first_doc", header: "From" }, { key: "last_doc", header: "To" }, { key: "grand_total_after", header: "Grand total", align: "right", render: (r) => peso(r.grand_total_after) }]} />
      </Card>
      <Modal open={!!result} title={`${result?.kind}-reading · ${result?.businessDate}`} onClose={() => setResult(null)} footer={<Button onClick={() => window.print()}>Print</Button>}>
        {result && (
          <dl className="space-y-1 text-sm">
            {[["Transactions", null, result.totals.transactions], ["Gross sales", result.totals.gross_sales], ["Regular discounts", result.totals.regular_discounts], ["SC/PWD discounts", result.totals.sc_pwd_discounts], ["SC/PWD VAT exemption", result.totals.sc_pwd_vat_exemption], ["VATable sales", result.totals.vatable_sales], ["VAT", result.totals.vat_amount], ["VAT-exempt sales", result.totals.vat_exempt_sales], ["Refunds", result.totals.refunds.amount], ["Voids", result.totals.voids.amount], ["Net sales", result.totals.net_sales], ["Grand total before", result.grandTotalBefore], ["Grand total after", result.grandTotalAfter]].map(([k, v, raw]) => (
              <div key={k as string} className="flex justify-between"><dt>{k}</dt><dd className="tabular-nums">{raw !== undefined ? String(raw) : peso(v as number)}</dd></div>
            ))}
            <div className="pt-2 text-stone-600">Documents {result.totals.first_doc ?? "–"} to {result.totals.last_doc ?? "–"}</div>
            {result.totals.payments.map((p: any) => <div key={p.method} className="flex justify-between"><dt>{p.method}</dt><dd>{peso(p.amount)}</dd></div>)}
          </dl>
        )}
      </Modal>
    </div>
  );
}
