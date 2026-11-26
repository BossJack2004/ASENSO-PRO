/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { downloadCsv, useApi, qs } from "@/lib/api";
import { label, manilaToday, peso } from "@/lib/format";
import { useMe } from "@/components/me";
import { Card, Field, Input, PageHeader, Select, Stat, Table, Button } from "@/components/ui";
import { CpallyStrip } from "@/components/cpally";

export default function ReportsPage() {
  const { branchId, branches, can } = useMe();
  const [from, setFrom] = useState(manilaToday(-6));
  const [to, setTo] = useState(manilaToday());
  const [channel, setChannel] = useState("");
  const [groupBy, setGroupBy] = useState("day");
  const f = { from, to, branchId, channel };
  const summary = useApi<any[]>(`/reports/sales-summary${qs({ ...f, groupBy })}`);
  const fin = useApi(can("reports.financial") ? `/reports/financial${qs(f)}` : null);
  const products = useApi<any[]>(`/reports/sales-by-product${qs(f)}`);
  const payments = useApi<any[]>(`/reports/sales-by-payment${qs(f)}`);
  const cashiers = useApi<any[]>(`/reports/cashiers${qs(f)}`);
  const delivery = useApi<any[]>(can("reports.financial") ? `/reports/delivery${qs({ from, to, branchId })}` : null);
  const bucketLabel = (b: string) => (groupBy === "branch" ? branches.find((x) => x.id === b)?.name ?? b : groupBy === "channel" ? label(b) : b);

  return (
    <div className="space-y-6">
      <PageHeader title="Reports" description="Dates are Manila business days. Gross sales, discounts, refunds, platform fees and settlements are kept separate." />
      <CpallyStrip />
      <Card>
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="From"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="Sales channel"><Select value={channel} onChange={(e) => setChannel(e.target.value)}><option value="">All</option>{["dine_in", "takeout", "delivery", "pickup", "grabfood", "foodpanda", "precodes_online", "other"].map((c) => <option key={c} value={c}>{label(c)}</option>)}</Select></Field>
          <Field label="Group by"><Select value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>{["day", "week", "month", "year", "branch", "cashier", "channel"].map((g) => <option key={g} value={g}>{g}</option>)}</Select></Field>
        </div>
      </Card>

      {fin.data && (
        <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
          <Stat label="Gross sales" value={peso(fin.data.gross_sales)} />
          <Stat label="Discounts (regular + SC/PWD)" value={peso(fin.data.discounts + fin.data.sc_pwd_discounts)} note={`SC/PWD VAT exemption ${peso(fin.data.sc_pwd_vat_exemption)}`} />
          <Stat label="Refunds" value={peso(fin.data.refunds)} />
          <Stat label="Net sales" value={peso(fin.data.net_sales)} note={`VAT ${peso(fin.data.vat)}`} />
          <Stat label="Cost of goods sold" value={peso(fin.data.cost_of_goods_sold)} />
          <Stat label="Gross profit" value={peso(fin.data.gross_profit)} note="Net of VAT minus cost" />
          <Stat label="Expenses" value={peso(fin.data.expenses)} />
          <Stat label="Estimated profit" value={peso(fin.data.estimated_profit)} note={fin.data.note} />
        </div>
      )}

      <Card title={`Sales by ${groupBy}`} actions={<Button variant="secondary" onClick={() => downloadCsv(`/reports/sales-summary${qs({ ...f, groupBy })}`)}>CSV</Button>}>
        <Table rows={summary.data} columns={[{ key: "bucket", header: groupBy, render: (r) => bucketLabel(r.bucket) }, { key: "transactions", header: "Sales", align: "right" }, { key: "gross_sales", header: "Gross", align: "right", render: (r) => peso(r.gross_sales) }, { key: "discounts", header: "Discounts", align: "right", render: (r) => peso(r.discounts) }, { key: "vat", header: "VAT", align: "right", render: (r) => peso(r.vat) }, { key: "total_sales", header: "Total", align: "right", render: (r) => peso(r.total_sales) }]} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="By product" actions={<Button variant="secondary" onClick={() => downloadCsv(`/reports/sales-by-product${qs(f)}`)}>CSV</Button>}>
          <Table rows={products.data} columns={[{ key: "name", header: "Product" }, { key: "category", header: "Category" }, { key: "quantity", header: "Qty", align: "right" }, { key: "net_sales", header: "Net", align: "right", render: (r) => peso(r.net_sales) }, { key: "cost", header: "Cost", align: "right", render: (r) => peso(r.cost) }]} />
        </Card>
        <Card title="By payment method" actions={<Button variant="secondary" onClick={() => downloadCsv(`/reports/sales-by-payment${qs(f)}`)}>CSV</Button>}>
          <Table rows={payments.data} columns={[{ key: "method", header: "Method", render: (r) => label(r.method) }, { key: "count", header: "Payments", align: "right" }, { key: "amount", header: "Amount", align: "right", render: (r) => peso(r.amount) }]} />
          <p className="mt-3 text-xs text-stone-500">GCash, Maya and bank transfers are totals of reference numbers typed by cashiers. Match them against your e-wallet and bank statements.</p>
        </Card>
        <Card title="Cashiers" actions={<Button variant="secondary" onClick={() => downloadCsv(`/reports/cashiers${qs(f)}`)}>CSV</Button>}>
          <Table rows={cashiers.data} columns={[{ key: "full_name", header: "Cashier" }, { key: "transactions", header: "Sales", align: "right" }, { key: "sales", header: "Total", align: "right", render: (r) => peso(r.sales) }, { key: "discounts", header: "Discounts", align: "right", render: (r) => peso(r.discounts) }, { key: "refunds", header: "Refunds", align: "right", render: (r) => peso(r.refunds) }, { key: "cash_discrepancy", header: "Cash over/short", align: "right", render: (r) => peso(r.cash_discrepancy) }]} />
        </Card>
        {delivery.data && (
          <Card title="Delivery platforms (production orders only)" actions={<Button variant="secondary" onClick={() => downloadCsv(`/reports/delivery${qs({ from, to, branchId })}`)}>CSV</Button>}>
            <Table rows={delivery.data} empty="No production delivery orders" columns={[{ key: "platform", header: "Platform" }, { key: "orders", header: "Orders", align: "right" }, { key: "gross_order_value", header: "Gross", align: "right", render: (r) => peso(r.gross_order_value) }, { key: "commissions", header: "Commission", align: "right", render: (r) => peso(r.commissions) }, { key: "estimated_settlement", header: "Est. settlement", align: "right", render: (r) => peso(r.estimated_settlement) }, { key: "actual_settlement", header: "Actual", align: "right", render: (r) => peso(r.actual_settlement) }]} />
            <p className="mt-3 text-xs text-stone-500">Gross order value is not what the platform pays you. Actual settlement appears once the platform reports it.</p>
          </Card>
        )}
      </div>
    </div>
  );
}
