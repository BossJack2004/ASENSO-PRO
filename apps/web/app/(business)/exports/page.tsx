/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { useApi } from "@/lib/api";
import { manilaToday } from "@/lib/format";
import { useMe } from "@/components/me";
import { Card, Field, Input, PageHeader, Select, Skeleton } from "@/components/ui";
import { CpallyStrip } from "@/components/cpally";

const ABOUT: Record<string, string> = {
  sales: "One row per receipt: date, cashier, customer, discounts, VAT breakdown, total, how it was paid",
  sale_items: "Every item sold, with quantity, price, discount, cost",
  payments: "Every payment: method, amount, reference number",
  products: "Your product list with prices and costs; edit it and import it back",
  stock: "Stock on hand per branch, low-stock flags and stock value",
  stock_movements: "Every stock change: sales, deliveries, transfers, counts",
  expenses: "Expenses with input VAT, supplier and TIN",
  customers: "Customers with contact details, points and palista balances",
  palista: "Every utang and payment",
  shifts: "Cashier shifts with expected and counted cash, over and short",
  attendance: "Time in and out per staff per day",
  payslips: "Released payslips with government numbers, for SSS, PhilHealth and Pag-IBIG reports",
  audit: "Who did what, and when",
};

/** Every list, as a file that opens in Excel or Google Sheets. */
export default function ExportsPage() {
  const { branchId, branches } = useMe();
  const list = useApi<{ id: string; label: string; dated: boolean }[]>("/exports");
  const [from, setFrom] = useState(`${manilaToday().slice(0, 7)}-01`);
  const [to, setTo] = useState(manilaToday());
  const [branch, setBranch] = useState(branchId ?? "");
  const href = (id: string, dated: boolean) => `/api/proxy/exports/${id}?${new URLSearchParams({ ...(dated ? { from, to } : {}), ...(branch ? { branchId: branch } : {}) })}`;
  return (
    <div className="space-y-5">
      <PageHeader title="Download your data" description="CSV files that open in Excel, Google Sheets and Numbers. Peso amounts come with two decimals so totals add up. Every download is in the audit log." />
      <CpallyStrip />
      <Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="From"><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To"><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="Branch"><Select value={branch} onChange={(e) => setBranch(e.target.value)}><option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        </div>
      </Card>
      {!list.data ? <Skeleton className="h-60 rounded-2xl" /> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.data.map((d) => (
            <a key={d.id} href={href(d.id, d.dated)} download className="group flex flex-col rounded-2xl border border-line bg-white p-4 transition hover:border-navy">
              <span className="flex items-center justify-between gap-2"><span className="font-semibold text-navy">{d.label}</span><span className="rounded-full bg-page px-2.5 py-1 text-xs font-semibold text-slate-600 group-hover:bg-navy group-hover:text-white">CSV</span></span>
              <span className="mt-1 text-sm text-slate-600">{ABOUT[d.id]}</span>
              <span className="mt-2 text-xs text-slate-500">{d.dated ? `${from} to ${to}` : "Everything, as of now"}</span>
            </a>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">Reports, the tax page and payroll also have their own print and download buttons. For BIR forms, your CPA uses these files with the readings and journal kept by the POS.</p>
    </div>
  );
}
