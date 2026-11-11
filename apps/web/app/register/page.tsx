"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";

const TYPES = { grocery: "Grocery / sari-sari / minimart", cafe: "Café / coffee / milk tea", restaurant: "Restaurant", fast_food: "Fast food", retail: "Retail", pharmacy: "Pharmacy", salon: "Salon / spa / barbershop", hotel: "Hotel", other: "Other" };
const MODES = { standalone_tablet: "One Android tablet", tablet_with_printer: "Tablet with printer", desktop: "Desktop POS", multi_terminal: "Several terminals, one branch", multi_branch: "Several branches" };

export default function RegisterPage() {
  const [f, setF] = useState({ businessName: "", ownerName: "", email: "", password: "", contactNumber: "", address: "", businessType: "grocery", deploymentMode: "standalone_tablet", vatRegistered: false, tin: "", licenseKey: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = { ...f, tin: f.tin || undefined, licenseKey: f.licenseKey || undefined };
    const res = await fetch("/api/auth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data?.error?.message ?? "Registration failed");
    window.location.href = "/products?welcome=1";
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-stone-50 p-4">
      <form onSubmit={submit} className="w-full max-w-lg space-y-4 rounded-lg border border-stone-200 bg-white p-6">
        <h1 className="text-xl font-semibold text-emerald-900">Create your business account</h1>
        <p className="text-sm text-stone-600">Start with one tablet. Add a printer, terminals or branches whenever you need them. Leave the license key empty for a 14-day trial.</p>
        <Field label="Business name"><Input value={f.businessName} onChange={set("businessName")} required /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type of business">
            <Select value={f.businessType} onChange={set("businessType")}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          </Field>
          <Field label="How you will start">
            <Select value={f.deploymentMode} onChange={set("deploymentMode")}>{Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          </Field>
        </div>
        <Field label="Address (printed on receipts)"><Input value={f.address} onChange={set("address")} required /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Owner name"><Input value={f.ownerName} onChange={set("ownerName")} required /></Field>
          <Field label="Contact number"><Input value={f.contactNumber} onChange={set("contactNumber")} required /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email"><Input type="email" value={f.email} onChange={set("email")} required /></Field>
          <Field label="Password" hint="At least 8 characters"><Input type="password" minLength={8} value={f.password} onChange={set("password")} required /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.vatRegistered} onChange={set("vatRegistered")} /> VAT-registered (prices include 12% VAT)
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="TIN (optional)"><Input value={f.tin} onChange={set("tin")} /></Field>
          <Field label="License key (optional)"><Input value={f.licenseKey} onChange={set("licenseKey")} placeholder="PCPOS-XXXX-XXXX-XXXX-XXXX" /></Field>
        </div>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={busy} className="w-full">{busy ? "Creating…" : "Create account"}</Button>
        <p className="text-sm text-stone-600">Already registered? <Link href="/login" className="text-emerald-800 underline">Sign in</Link></p>
      </form>
    </div>
  );
}
