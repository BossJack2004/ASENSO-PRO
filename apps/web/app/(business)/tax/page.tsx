/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { api, useApi } from "@/lib/api";
import { manilaToday, peso, toCentavos } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Card, Field, Input, PageHeader, Select, Skeleton, Table, useToast } from "@/components/ui";
import { BarList, Kpi, SERIES } from "@/components/charts";
import { CpallyPanel } from "@/components/cpally";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmt = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;
const daysTo = (d: string) => Math.round((Date.parse(`${d}T00:00:00+08:00`) - Date.parse(`${manilaToday()}T00:00:00+08:00`)) / 86_400_000);
const REGIMES = {
  eight_percent: "8% flat on gross over ₱250k (freelancer / sole proprietor)",
  graduated: "Graduated rates (sole proprietor)",
  corporate: "Corporation or partnership",
} as const;

/**
 * Taxes at a glance: quarterly VAT / percentage tax, income tax estimate,
 * side-by-side 8% vs 40% OSD vs Itemized comparison for freelancers and sole
 * proprietors, BIR Form 2307 Creditable Withholding Tax (CWT) certificates,
 * and upcoming BIR deadlines.
 */
export default function TaxPage() {
  const { me, profile } = useMe();
  const isFreelance = profile.archetype === "freelance";
  const toast = useToast();
  const [year, setYear] = useState(Number(manilaToday().slice(0, 4)));
  const t = useApi<any>(`/tax/overview?year=${year}`);
  const cases = useApi<any[]>("/compliance");
  const d = t.data;

  const [cwtForm, setCwtForm] = useState({
    clientName: "",
    clientTin: "",
    certificateDate: manilaToday(),
    atcCode: "WI010",
    grossAmount: "",
    taxWithheld: "",
    notes: "",
  });
  const [cwtError, setCwtError] = useState<string | null>(null);
  const [cwtBusy, setCwtBusy] = useState(false);
  const clientRef = useRef<HTMLInputElement | null>(null);
  const withheldRef = useRef<HTMLInputElement | null>(null);

  const setRegime = async (regime: string) => {
    await api("/tax/settings", { method: "PUT", body: { regime } });
    toast("Saved. Estimates now use this tax regime.");
    t.reload();
  };

  const addCwt = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCwtError(null);
    if (!cwtForm.clientName.trim()) {
      setCwtError("Enter the client or company name on Form 2307.");
      clientRef.current?.focus();
      return;
    }
    const withheld = toCentavos(cwtForm.taxWithheld);
    const gross = cwtForm.grossAmount.trim() ? toCentavos(cwtForm.grossAmount) : 0;
    if (!withheld || withheld <= 0) {
      setCwtError("Enter the tax withheld amount from Form 2307.");
      withheldRef.current?.focus();
      return;
    }
    if (gross !== null && gross > 0 && withheld > gross) {
      setCwtError("Tax withheld cannot exceed the gross payment.");
      withheldRef.current?.focus();
      return;
    }
    setCwtBusy(true);
    try {
      await api("/tax/cwt", {
        body: {
          clientName: cwtForm.clientName.trim(),
          clientTin: cwtForm.clientTin.trim() || undefined,
          certificateDate: cwtForm.certificateDate,
          atcCode: cwtForm.atcCode.trim() || undefined,
          grossAmount: gross ?? 0,
          taxWithheld: withheld,
          notes: cwtForm.notes.trim() || undefined,
        },
      });
      setCwtForm({ ...cwtForm, clientName: "", clientTin: "", grossAmount: "", taxWithheld: "", notes: "" });
      toast("Form 2307 credit recorded.");
      t.reload();
    } catch (err) {
      setCwtError((err as Error).message);
    } finally {
      setCwtBusy(false);
    }
  };

  const removeCwt = async (id: string) => {
    if (!confirm("Remove this Form 2307 certificate?")) return;
    await api(`/tax/cwt/${id}`, { method: "DELETE" });
    toast("Certificate removed.");
    t.reload();
  };

  const next = d?.deadlines?.[0];
  const ytdBusiness = d?.ytd.businessTax ?? 0;
  const hasCwtOrFreelance = isFreelance || (d?.ytd.cwtWithheld ?? 0) > 0;
  const cmp = d?.regimeComparison;

  return (
    <div className="space-y-5">
      <PageHeader
        title={profile.nav.taxes}
        description="Calculated from your invoices, sales, expenses, payroll, and Form 2307 certificates. Use these numbers for planning and have your CPA verify before filing."
        actions={
          <Select value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Tax year">
            {[0, 1, 2].map((k) => {
              const y = Number(manilaToday().slice(0, 4)) - k;
              return <option key={y} value={y}>{y}</option>;
            })}
          </Select>
        }
      />
      <div id="cpally" className="scroll-mt-20"><CpallyPanel /></div>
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
            <Kpi label={d.vatRegistered ? "Receipts ex-VAT" : isFreelance ? "Gross receipts YTD" : "Gross sales YTD"} accent={SERIES.sales} value={d.ytd.grossSales} />
            <Kpi
              label={d.vatRegistered ? "VAT payable" : d.regime === "eight_percent" ? "Percentage tax (2551Q)" : "Percentage tax (3%)"}
              accent={SERIES.expenses}
              value={ytdBusiness}
              note={d.regime === "eight_percent" && !d.vatRegistered ? <span>waived under 8% flat rate</span> : undefined}
            />
            <Kpi
              label={hasCwtOrFreelance ? "Net income tax due" : "Income tax estimate"}
              value={hasCwtOrFreelance ? d.ytd.netIncomeTaxPayable : d.ytd.incomeTaxEstimate}
              note={
                <span>
                  {hasCwtOrFreelance && d.ytd.cwtWithheld > 0
                    ? `${peso(d.ytd.incomeTaxEstimate)} less ${peso(d.ytd.cwtWithheld)} Form 2307`
                    : d.regime === "eight_percent"
                      ? "8% of gross over ₱250k"
                      : `on ${peso(d.ytd.taxableIncome)} taxable`}
                </span>
              }
            />
            {hasCwtOrFreelance ? (
              <Kpi
                label="Form 2307 credits"
                value={d.ytd.cwtWithheld ?? 0}
                note={<span>{d.ytd.cwtCarryover > 0 ? `${peso(d.ytd.cwtCarryover)} excess credit` : `${(d.cwtCertificates ?? []).length} certificate(s)`}</span>}
              />
            ) : (
              <Kpi label="Withheld from salaries" value={d.ytd.withheldOnSalaries} note={<span>for 1601-C</span>} />
            )}
          </div>

          {cmp && (
            <Card title="BIR tax option comparison (8% flat vs 40% OSD vs itemized)">
              <p className="mb-3 text-sm text-slate-600">
                Non-VAT freelancers and sole proprietors under ₱3M/year can elect <b>8% flat tax</b> (replaces both graduated income tax and 3% percentage tax), <b>Graduated + 40% OSD</b> (no expense receipts required), or <b>Graduated + Itemized Expenses</b>.
              </p>
              <div className="grid gap-3 md:grid-cols-3">
                {([cmp.eightPercent, cmp.osd, cmp.itemized] as any[]).map((opt) => {
                  const isBest = opt.eligible && cmp.recommended === opt.id;
                  return (
                    <div key={opt.id} className={`rounded-2xl border p-4 ${isBest ? "border-emerald-700 bg-emerald-50/40" : "border-line bg-white"} ${!opt.eligible ? "opacity-60" : ""}`}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-navy">{opt.label}</p>
                        {isBest && <Badge tone="good">Lowest tax</Badge>}
                        {!opt.eligible && <Badge tone="neutral">Ineligible</Badge>}
                      </div>
                      {opt.reason ? (
                        <p className="mt-2 text-xs text-slate-600">{opt.reason}</p>
                      ) : (
                        <>
                          <p className="mt-3 text-2xl font-bold tabular-nums text-navy">{peso(opt.totalTax)}</p>
                          <dl className="mt-2 space-y-0.5 text-xs text-slate-600">
                            <div className="flex justify-between"><dt>Taxable base</dt><dd className="tabular-nums">{peso(opt.taxableIncome)}</dd></div>
                            <div className="flex justify-between"><dt>Income tax</dt><dd className="tabular-nums">{peso(opt.incomeTax)}</dd></div>
                            <div className="flex justify-between"><dt>3% percentage tax</dt><dd className="tabular-nums">{peso(opt.percentageTax)}</dd></div>
                          </dl>
                          {isBest && cmp.savingsVsNext > 0 && (
                            <p className="mt-2 text-xs font-semibold text-emerald-800">Saves {peso(cmp.savingsVsNext)} vs the next option</p>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
              {me?.isOwner && cmp.eightPercent.eligible && cmp.recommended === "eight_percent" && d.regime !== "eight_percent" && (
                <div className="mt-3">
                  <Button variant="secondary" onClick={() => setRegime("eight_percent")}>Switch estimate to 8% flat rate</Button>
                </div>
              )}
            </Card>
          )}

          {!d.vatRegistered && (
            <Card title="₱3,000,000 non-VAT threshold">
              <div className="h-3 overflow-hidden rounded-full bg-page"><div className="h-3 rounded-full transition-[width] duration-700" style={{ width: `${Math.min(100, (d.ytd.grossSales / d.vatThreshold) * 100)}%`, background: d.nearVatThreshold ? SERIES.expenses : SERIES.sales }} /></div>
              <p className="mt-2 text-sm text-slate-700"><b className="tabular-nums">{peso(d.ytd.grossSales)}</b> of {peso(d.vatThreshold)} this year. {d.nearVatThreshold ? <b className="text-red-700">Approaching ₱3M — exceeding ₱3M requires VAT registration.</b> : "Non-VAT status and the 8% option apply up to ₱3,000,000 in annual gross receipts."}</p>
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
                      <div className="flex justify-between"><dt className="text-slate-600">{isFreelance ? "Gross receipts" : "Sales"}</dt><dd className="tabular-nums">{peso(q.grossSales)}</dd></div>
                      {d.vatRegistered && <div className="flex justify-between"><dt className="text-slate-600">Output VAT</dt><dd className="tabular-nums">{peso(q.outputVat)}</dd></div>}
                      {d.vatRegistered && <div className="flex justify-between"><dt className="text-slate-600">Input VAT</dt><dd className="tabular-nums">− {peso(q.inputVat)}</dd></div>}
                      <div className="flex justify-between"><dt className="text-slate-600">Costs and expenses</dt><dd className="tabular-nums">{peso(q.cogs + q.expenses + q.payroll)}</dd></div>
                      {q.cwtWithheld > 0 && <div className="flex justify-between text-emerald-800"><dt>Form 2307 credits</dt><dd className="tabular-nums">− {peso(q.cwtWithheld)}</dd></div>}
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

          <Card>
            <h2 id="cwt-form-title" className="text-base font-bold text-navy">BIR Form 2307 creditable withholding tax (CWT)</h2>
            <p className="mt-1 text-sm text-slate-600">
              When a corporate client withholds 2%, 5%, or 10% expanded withholding tax and issues BIR Form 2307, log it here. Each certificate deducts peso-for-peso from your quarterly 1701Q and annual 1701/1701A income tax due.
            </p>
            <form aria-labelledby="cwt-form-title" method="post" action="/api/v1/tax/cwt" onSubmit={addCwt} className="mt-4 space-y-3 rounded-2xl bg-page p-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label htmlFor="cwt-client" className="mb-1 block text-xs font-medium text-slate-700">Client / payor name *</label>
                  <Input
                    ref={clientRef}
                    id="cwt-client"
                    name="clientName"
                    value={cwtForm.clientName}
                    onChange={(e) => { setCwtForm({ ...cwtForm, clientName: e.target.value }); if (cwtError) setCwtError(null); }}
                    placeholder="Acme Philippines Inc."
                  />
                </div>
                <div>
                  <label htmlFor="cwt-tin" className="mb-1 block text-xs font-medium text-slate-700">Client TIN (optional)</label>
                  <Input
                    id="cwt-tin"
                    name="clientTin"
                    type="text"
                    inputMode="numeric"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={cwtForm.clientTin}
                    onChange={(e) => setCwtForm({ ...cwtForm, clientTin: e.target.value })}
                    placeholder="000-123-456-000"
                  />
                </div>
                <div>
                  <label htmlFor="cwt-date" className="mb-1 block text-xs font-medium text-slate-700">Certificate date *</label>
                  <Input
                    id="cwt-date"
                    name="certificateDate"
                    type="date"
                    value={cwtForm.certificateDate}
                    onChange={(e) => setCwtForm({ ...cwtForm, certificateDate: e.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor="cwt-gross" className="mb-1 block text-xs font-medium text-slate-700">Gross income paid (₱)</label>
                  <Input
                    id="cwt-gross"
                    name="grossAmount"
                    type="text"
                    inputMode="decimal"
                    value={cwtForm.grossAmount}
                    onChange={(e) => setCwtForm({ ...cwtForm, grossAmount: e.target.value })}
                    placeholder="50000.00"
                  />
                </div>
                <div>
                  <label htmlFor="cwt-withheld" className="mb-1 block text-xs font-medium text-slate-700">Tax withheld on 2307 (₱) *</label>
                  <Input
                    ref={withheldRef}
                    id="cwt-withheld"
                    name="taxWithheld"
                    type="text"
                    inputMode="decimal"
                    value={cwtForm.taxWithheld}
                    onChange={(e) => { setCwtForm({ ...cwtForm, taxWithheld: e.target.value }); if (cwtError) setCwtError(null); }}
                    placeholder="2500.00"
                  />
                </div>
                <div>
                  <label htmlFor="cwt-atc" className="mb-1 block text-xs font-medium text-slate-700">ATC code</label>
                  <Input
                    id="cwt-atc"
                    name="atcCode"
                    type="text"
                    autoCorrect="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    value={cwtForm.atcCode}
                    onChange={(e) => setCwtForm({ ...cwtForm, atcCode: e.target.value })}
                    placeholder="WI010 (5% / 10% prof fee)"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div aria-live="polite" className="text-sm text-red-700">{cwtError}</div>
                <Button type="submit" disabled={cwtBusy}>{cwtBusy ? "Recording…" : "Record Form 2307 credit"}</Button>
              </div>
            </form>
            <div className="mt-4">
              <Table
                rows={d.cwtCertificates ?? []}
                empty={`No Form 2307 certificates logged for ${year}.`}
                columns={[
                  { key: "certificate_date", header: "Date", render: (r: any) => `${r.certificate_date} (Q${r.quarter})` },
                  { key: "client_name", header: "Client / Payor", render: (r: any) => <><span className="font-medium">{r.client_name}</span>{r.client_tin ? <span className="block text-xs text-slate-500">TIN {r.client_tin}</span> : null}</> },
                  { key: "atc_code", header: "ATC", render: (r: any) => r.atc_code || "–" },
                  { key: "gross_amount", header: "Gross paid", align: "right", render: (r: any) => (r.gross_amount ? peso(r.gross_amount) : "–") },
                  { key: "tax_withheld", header: "Tax withheld", align: "right", render: (r: any) => <b className="tabular-nums text-emerald-800">{peso(r.tax_withheld)}</b> },
                  { key: "id", header: "", align: "right", render: (r: any) => <button type="button" onClick={() => removeCwt(r.id)} className="text-xs text-red-700 underline">Remove</button> },
                ]}
              />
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
              <p className="mt-2 text-xs text-slate-500">Dates on a weekend or holiday move to the next working day. Attach SAWT (Summary Alphalist of Withholding Taxes) when claiming Form 2307 credits on 1701Q / 1701.</p>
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
                <Field label="Income tax regime" hint="Confirm with your CPA. Switching updates the planning estimates above.">
                  <Select value={d.regime} onChange={(e) => setRegime(e.target.value)}>
                    {Object.entries(REGIMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </Select>
                </Field>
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
