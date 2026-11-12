/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { manilaToday, peso } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Card, Field, PageHeader, Select, Skeleton, useToast } from "@/components/ui";
import { BarList, Kpi, SERIES } from "@/components/charts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmt = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;
const daysTo = (d: string) => Math.round((Date.parse(`${d}T00:00:00+08:00`) - Date.parse(`${manilaToday()}T00:00:00+08:00`)) / 86_400_000);
const REGIMES = { graduated: "Graduated rates (sole proprietor)", eight_percent: "8% on gross sales (sole proprietor)", corporate: "Corporation or partnership" } as const;

/**
 * Taxes at a glance: what the records say the business owes this year, by
 * quarter, and which BIR returns are due next. Estimates for planning; the
 * CPA or the Precodes tax team checks them before filing.
 */
export default function TaxPage() {
  const { me } = useMe();
  const toast = useToast();
  const [year, setYear] = useState(Number(manilaToday().slice(0, 4)));
  const t = useApi<any>(`/tax/overview?year=${year}`);
  const cases = useApi<any[]>("/compliance");
  const d = t.data;

  const setRegime = async (regime: string) => {
    await api("/tax/settings", { method: "PUT", body: { regime } });
    toast("Saved. Estimates now use this.");
    t.reload();
  };

  const next = d?.deadlines?.[0];
  const ytdBusiness = d?.ytd.businessTax ?? 0;
  return (
    <div className="space-y-5">
      <PageHeader title="Taxes" description="Worked out from your sales, expenses and payroll in AsensoPro. These are estimates to plan with; your CPA or our tax team checks them before anything is filed." actions={<Select value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">{[0, 1, 2].map((k) => { const y = Number(manilaToday().slice(0, 4)) - k; return <option key={y} value={y}>{y}</option>; })}</Select>} />
      {!d ? (
        <div className="space-y-3"><Skeleton className="h-28 rounded-2xl" /><Skeleton className="h-60 rounded-2xl" /></div>
      ) : (
        <>
          {next && (
            <div className="flex flex-col gap-3 rounded-3xl bg-navy p-5 text-white sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm text-white/70">Next BIR deadline</p>
                <p className="mt-1 text-2xl font-bold tracking-tight">{next.form}, {next.label.toLowerCase()}</p>
                <p className="text-white/80">For {next.covers}. Due {fmt(next.due)}.</p>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right"><p className="text-4xl font-bold tabular-nums">{Math.max(0, daysTo(next.due))}</p><p className="text-sm text-white/70">days left</p></div>
                <Link href="/support" className="inline-flex min-h-12 items-center rounded-xl bg-accent px-4 font-semibold text-navy">Let our tax team file it</Link>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label={d.vatRegistered ? "Sales without VAT" : "Gross sales"} accent={SERIES.sales} value={d.ytd.grossSales} />
            <Kpi label={d.vatRegistered ? "VAT payable" : d.regime === "eight_percent" ? "Percentage tax" : "Percentage tax (3%)"} accent={SERIES.expenses} value={ytdBusiness} note={d.regime === "eight_percent" && !d.vatRegistered ? <span>covered by the 8% option</span> : undefined} />
            <Kpi label="Income tax, estimate" value={d.ytd.incomeTaxEstimate} note={<span>{d.regime === "eight_percent" ? "8% of gross over ₱250k" : `on ${peso(d.ytd.taxableIncome)} taxable`}</span>} />
            <Kpi label="Withheld from salaries" value={d.ytd.withheldOnSalaries} note={<span>for 1601-C</span>} />
          </div>

          {!d.vatRegistered && (
            <Card title="VAT registration threshold">
              <div className="h-3 overflow-hidden rounded-full bg-page"><div className="h-3 rounded-full transition-[width] duration-700" style={{ width: `${Math.min(100, (d.ytd.grossSales / d.vatThreshold) * 100)}%`, background: d.nearVatThreshold ? SERIES.expenses : SERIES.sales }} /></div>
              <p className="mt-2 text-sm text-slate-700"><b className="tabular-nums">{peso(d.ytd.grossSales)}</b> of {peso(d.vatThreshold)} this year. {d.nearVatThreshold ? <b className="text-red-700">You are close. Past ₱3M a year the business has to register for VAT.</b> : "Past ₱3M a year the business has to register for VAT."}</p>
            </Card>
          )}

          <Card title={`By quarter, ${year}`}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {d.quarters.map((q: any) => {
                const owed = d.vatRegistered ? q.vatPayable : q.percentageTax;
                return (
                  <div key={q.quarter} className={`rounded-2xl border p-4 ${q.state === "open" ? "border-navy" : "border-line"}`}>
                    <div className="flex items-center justify-between"><p className="font-bold text-navy">Q{q.quarter}</p><Badge tone={q.state === "closed" ? "neutral" : q.state === "open" ? "warn" : "neutral"}>{q.state === "open" ? "this quarter" : q.state === "closed" ? "closed" : "coming"}</Badge></div>
                    <p className="text-xs text-slate-500">{fmt(q.from)} to {fmt(q.to)}</p>
                    <dl className="mt-3 space-y-1 text-sm">
                      <div className="flex justify-between"><dt className="text-slate-600">Sales</dt><dd className="tabular-nums">{peso(q.grossSales)}</dd></div>
                      {d.vatRegistered && <div className="flex justify-between"><dt className="text-slate-600">Output VAT</dt><dd className="tabular-nums">{peso(q.outputVat)}</dd></div>}
                      {d.vatRegistered && <div className="flex justify-between"><dt className="text-slate-600">Input VAT</dt><dd className="tabular-nums">− {peso(q.inputVat)}</dd></div>}
                      <div className="flex justify-between"><dt className="text-slate-600">Costs and expenses</dt><dd className="tabular-nums">{peso(q.cogs + q.expenses + q.payroll)}</dd></div>
                    </dl>
                    {q.businessTaxForm && (
                      <div className="mt-3 border-t border-dashed border-line pt-3">
                        <p className="text-xs text-slate-500">{q.businessTaxForm}, due {fmt(q.businessTaxDue)}</p>
                        <p className="text-xl font-bold tabular-nums text-navy">{peso(owed)}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Coming deadlines">
              <ul className="divide-y divide-line">
                {d.deadlines.slice(0, 8).map((x: any) => {
                  const n = daysTo(x.due);
                  return (
                    <li key={`${x.form}-${x.due}`} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0"><p className="font-semibold text-slate-900">{x.form} <span className="font-normal text-slate-600">{x.label}</span></p><p className="text-xs text-slate-500">For {x.covers}</p></div>
                      <div className="shrink-0 text-right"><p className="text-sm tabular-nums">{fmt(x.due)}</p><p className={`text-xs ${n <= 7 ? "font-semibold text-red-700" : "text-slate-500"}`}>{n <= 0 ? "today" : `in ${n} day${n === 1 ? "" : "s"}`}</p></div>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-slate-500">Dates on a weekend or holiday move to the next working day, and the BIR sometimes extends them. eFPS filers may have a different day for 1601-C.</p>
            </Card>
            <Card title="Tax withheld from salaries">
              <BarList rows={d.withheldByMonth.map((m: any) => ({ label: `${MONTHS[Number(m.month.slice(5)) - 1]} ${m.month.slice(0, 4)}`, value: m.amount }))} color={SERIES.other} empty="No released payroll with tax withheld yet" />
            </Card>
          </div>

          {!!cases.data?.length && (
            <Card title="What Precodes is handling for you">
              <ul className="divide-y divide-line">
                {cases.data.map((c: any) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0"><p className="font-semibold text-slate-900">{c.title}</p><p className="text-xs text-slate-500">{c.due_date ? `Due ${fmt(c.due_date)}` : "No due date"}{c.reference ? `, ref ${c.reference}` : ""}</p></div>
                    <Badge tone={["done", "approved", "filed"].includes(c.status) ? "good" : c.status === "waiting_documents" ? "warn" : "neutral"}>{c.status === "waiting_documents" ? "We need documents from you" : c.status.replace(/_/g, " ")}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {me?.isOwner && (
            <Card title="How the business is taxed">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Income tax" hint="Ask your CPA which applies. This only changes the estimates here."><Select value={d.regime} onChange={(e) => setRegime(e.target.value)}>{Object.entries(REGIMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <div className="rounded-2xl bg-page p-3 text-sm text-slate-700">VAT-registered: <b>{d.vatRegistered ? "yes" : "no"}</b>. TIN: <b>{d.tin ?? "not set"}</b>. Change these in <Link href="/settings" className="underline">Settings</Link>.</div>
              </div>
              <p className="mt-3 text-xs text-slate-500">{d.note}</p>
              <div className="mt-3"><Link href="/support" className="inline-flex min-h-11 items-center rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-navy">Talk to the Precodes tax team</Link></div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
