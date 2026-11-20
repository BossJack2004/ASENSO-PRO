/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { PERMISSIONS, OWNER_ONLY } from "@precodes/core";
import Link from "next/link";
import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { label } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, statusTone, useToast } from "@/components/ui";

/** The jobs on the Add staff form: a built-in role plus an access preset. */
const JOBS: { id: string; label: string; note: string; role: string; preset?: string }[] = [
  { id: "cashier", label: "Cashier", note: "Sells, shifts, own sales", role: "cashier", preset: "cashier" },
  { id: "cashier_stock", label: "Cashier and stock", note: "Also receives deliveries", role: "cashier", preset: "cashier_stock" },
  { id: "kitchen", label: "Kitchen or bar", note: "Order screen only", role: "cashier", preset: "kitchen_only" },
  { id: "stock", label: "Stock keeper", note: "Products and stock only", role: "cashier", preset: "stock_only" },
  { id: "manager", label: "Manager", note: "Approves refunds, reports, staff", role: "branch_manager" },
];

export default function StaffPage() {
  const { branches, can, me, modules } = useMe();
  const toast = useToast();
  const users = useApi<any[]>("/users");
  const roles = useApi<any[]>("/roles");
  const [userOpen, setUserOpen] = useState(false);
  const [u, setU] = useState({ fullName: "", email: "", password: "", pin: "", job: "cashier", roleId: "", branchIds: [] as string[], sendEmail: true, withEmail: false });
  // Shown once after making an account or resetting a password.
  const [issued, setIssued] = useState<{ name: string; email: string; password: string; emailed: boolean; reset?: boolean } | null>(null);
  const [resetting, setResetting] = useState<any | null>(null);
  const [pinFor, setPinFor] = useState<any | null>(null);
  const [newPin, setNewPin] = useState("");
  const savePin = async () => {
    setError(null);
    try {
      await api(`/users/${pinFor.id}`, { method: "PATCH", body: { pin: newPin } });
      toast(`PIN saved for ${pinFor.full_name}. Your devices get it at their next sync.`);
      setPinFor(null);
      setNewPin("");
      users.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const [roleEdit, setRoleEdit] = useState<any | null>(null);
  const [perms, setPerms] = useState<Set<string>>(new Set());
  const [roleName, setRoleName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const saveUser = async () => {
    setError(null);
    try {
      const job = JOBS.find((j) => j.id === u.job);
      const roleId = job ? roles.data?.find((r) => r.system_role === job.role)?.id : u.roleId;
      const body = { fullName: u.fullName, pin: u.pin || undefined, roleId, preset: job?.preset, branchIds: u.branchIds, ...(u.withEmail ? { email: u.email, password: u.password || undefined, sendEmail: u.sendEmail } : {}) };
      const r = await api<{ tempPassword?: string; emailed: boolean }>("/users", { body });
      if (r.tempPassword) setIssued({ name: u.fullName, email: u.email, password: r.tempPassword, emailed: r.emailed });
      else toast(u.withEmail ? (r.emailed ? `Added. We emailed ${u.email} their sign-in details.` : "Added.") : `${u.fullName} is added. They sign in on your devices with PIN ${"•".repeat(u.pin.length)}.`);
      setUserOpen(false);
      setU({ fullName: "", email: "", password: "", pin: "", job: "cashier", roleId: "", branchIds: [], sendEmail: true, withEmail: false });
      users.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const toggleUser = async (row: any) => {
    await api(`/users/${row.id}`, { method: "PATCH", body: { status: row.status === "active" ? "disabled" : "active" } });
    users.reload();
  };

  const openRole = (r?: any) => {
    setError(null);
    setRoleEdit(r ?? {});
    setRoleName(r?.name ?? "");
    setPerms(new Set(r?.permissions ?? []));
  };

  const saveRole = async () => {
    setError(null);
    try {
      if (roleEdit.id) await api(`/roles/${roleEdit.id}/permissions`, { method: "PUT", body: { permissions: [...perms] } });
      else await api("/roles", { body: { name: roleName, permissions: [...perms] } });
      setRoleEdit(null);
      roles.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const resetPassword = async () => {
    const row = resetting;
    setResetting(null);
    try {
      const r = await api<{ tempPassword: string; emailed: boolean }>(`/users/${row.id}/password`, { body: {} });
      setIssued({ name: row.full_name, email: row.email, password: r.tempPassword, emailed: r.emailed, reset: true });
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const assignable = roles.data?.filter((r) => r.system_role !== "owner" && (me?.isOwner || r.system_role !== "branch_manager")) ?? [];
  // Group permission codes by their first segment for the editor.
  const groups = PERMISSIONS.reduce<Record<string, (typeof PERMISSIONS)[number][]>>((g, p) => ((g[p.split(".")[0]] ??= []).push(p), g), {});

  return (
    <div className="space-y-6">
      {me?.isOwner && !modules.includes("payroll") && (users.data?.filter((u: any) => u.status === "active").length ?? 0) > 1 && (
        <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-accent/40 bg-accent/10 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-navy"><b>You have {users.data!.filter((u: any) => u.status === "active").length - 1} staff now.</b> Turn on Payroll to make payslips with SSS, PhilHealth, Pag-IBIG and tax from their time records.</p>
          <a href="/features" className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl bg-navy px-4 font-semibold text-white">Turn on Payroll</a>
        </div>
      )}
      <PageHeader title="Staff & roles" description="Everyone who works with you, and the PIN they use on your devices." actions={<Button onClick={() => setUserOpen(true)}>Add staff</Button>} />
      <div className="grid gap-3 md:grid-cols-3">
        {[
          ["1", "Add a person here", "Name, PIN and what they do. No email needed for cashiers or kitchen staff."],
          ["2", "They sign in on any device with their PIN", "Every connected PC, tablet or phone in their branch. You use your own PIN the same way."],
          ["3", "They see only their screens", "A cashier sees Sell, Sales and Shift. Press Access to change exactly what each person sees."],
        ].map(([n, t, d]) => (
          <div key={n} className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-4">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-white">{n}</span>
            <div><p className="font-semibold text-navy">{t}</p><p className="mt-0.5 text-sm text-stone-600">{d}</p></div>
          </div>
        ))}
      </div>
      <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-navy">Your plan counts <b>devices</b>, not people. One tablet can have as many staff signing in with their own PIN as you need.</p>
      <Card title="Staff">
        <Table rows={users.data} columns={[{ key: "full_name", header: "Name" }, { key: "email", header: "Sign-in", render: (r) => r.email ?? <span className="text-stone-500">PIN only</span> }, { key: "has_pin", header: "Device PIN", render: (r) => (r.has_pin ? <Badge tone="good">Set</Badge> : <Badge tone="warn">No PIN yet</Badge>) }, { key: "roles", header: "Role", render: (r) => r.roles.join(", ") }, { key: "branchIds", header: "Branches", render: (r) => r.branchIds.map((id: string) => branches.find((b) => b.id === id)?.name ?? "").join(", ") || "All" }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> }, { key: "a", header: "", render: (r) => (r.id === me?.user.id ? <span className="flex justify-end"><Link href="/account" className="inline-flex min-h-10 items-center rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold text-navy">{r.has_pin ? "Change my PIN" : "Set my PIN"}</Link></span> : r.id !== me?.user.id && !r.roles.includes("Owner") ? <span className="flex justify-end gap-1"><Link href={`/staff/${r.id}/access`} className="inline-flex min-h-10 items-center rounded-xl bg-navy px-3 text-sm font-semibold text-white">Access</Link><Button variant="secondary" onClick={() => { setError(null); setNewPin(""); setPinFor(r); }}>{r.has_pin ? "Change PIN" : "Set PIN"}</Button>{(me?.isOwner || !r.roles.includes("Branch Manager")) && <Button variant="ghost" onClick={() => setResetting(r)}>Reset password</Button>}<Button variant="ghost" onClick={() => toggleUser(r)}>{r.status === "active" ? "Disable" : "Enable"}</Button></span> : null) }]} />
      </Card>
      {can("roles.manage") && (
        <Card title="Roles" actions={<Button variant="secondary" onClick={() => openRole()}>New role</Button>}>
          <Table rows={roles.data} onRowClick={(r) => r.system_role !== "owner" && openRole(r)} columns={[{ key: "name", header: "Role" }, { key: "system_role", header: "Type", render: (r) => (r.system_role ? "built-in" : "custom") }, { key: "permissions", header: "Permissions", align: "right", render: (r) => r.permissions.length }]} />
        </Card>
      )}

      <Modal open={userOpen} title="Add staff" onClose={() => setUserOpen(false)} footer={<Button onClick={saveUser} disabled={!u.fullName.trim() || (!u.withEmail && !/^\d{6}$/.test(u.pin)) || (u.withEmail && !u.email.includes("@")) || (u.password.length > 0 && u.password.length < 8) || (u.job === "custom" && !u.roleId)}>Add {u.fullName.trim().split(" ")[0] || "staff"}</Button>}>
        <Field label="Name"><Input value={u.fullName} onChange={(e) => setU({ ...u, fullName: e.target.value })} autoFocus placeholder="Joy Santos" /></Field>
        <Field label="PIN" hint="6 digits. They sign in on your tablets and computers with this."><Input inputMode="numeric" autoComplete="off" maxLength={6} value={u.pin} onChange={(e) => setU({ ...u, pin: e.target.value.replace(/\D/g, "") })} className="max-w-40 tracking-[0.4em]" /></Field>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium text-stone-700">What will they do?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {[...JOBS.filter((j) => j.role !== "branch_manager" || me?.isOwner), { id: "custom", label: "Other role", note: "One of your own roles", role: null, preset: undefined }].map((j) => (
              <button key={j.id} type="button" onClick={() => setU({ ...u, job: j.id })} aria-pressed={u.job === j.id} className={`rounded-2xl border p-3 text-left transition ${u.job === j.id ? "border-navy bg-emerald-50 ring-2 ring-navy" : "border-stone-200 hover:border-navy/40"}`}>
                <span className="block text-sm font-semibold text-navy">{j.label}</span>
                <span className="block text-xs text-stone-500">{j.note}</span>
              </button>
            ))}
          </div>
          {u.job === "custom" && <Select value={u.roleId} onChange={(e) => setU({ ...u, roleId: e.target.value })}><option value="">Choose a role…</option>{assignable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>}
          <p className="text-xs text-stone-500">You can fine-tune exactly what they see later with Access.</p>
        </fieldset>
        {branches.length > 1 && (
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium text-stone-700">Branches <span className="font-normal text-stone-500">(none ticked = all)</span></legend>
            {branches.map((b) => <label key={b.id} className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={u.branchIds.includes(b.id)} onChange={(e) => setU({ ...u, branchIds: e.target.checked ? [...u.branchIds, b.id] : u.branchIds.filter((x) => x !== b.id) })} /> {b.name}</label>)}
          </fieldset>
        )}
        <label className="flex min-h-11 items-center gap-3 rounded-xl bg-page px-3 text-sm"><input type="checkbox" className="size-5" checked={u.withEmail} onChange={(e) => setU({ ...u, withEmail: e.target.checked })} /> They also need to sign in on this website (reports, managing)</label>
        {u.withEmail && (
          <div className="space-y-3 rounded-2xl border border-stone-200 p-3">
            <Field label="Email"><Input type="email" value={u.email} onChange={(e) => setU({ ...u, email: e.target.value })} /></Field>
            <Field label="Password (optional)" hint="Leave blank and we make a temporary one. They choose their own after signing in."><Input type="password" value={u.password} onChange={(e) => setU({ ...u, password: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={u.sendEmail} onChange={(e) => setU({ ...u, sendEmail: e.target.checked })} /> Email them their sign-in details</label>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={!!pinFor} title={`${pinFor?.has_pin ? "Change" : "Set"} PIN for ${pinFor?.full_name ?? ""}`} onClose={() => setPinFor(null)} footer={<Button onClick={savePin} disabled={!/^\d{6}$/.test(newPin)}>Save PIN</Button>}>
        <p className="text-sm text-stone-600">They type this on any connected device to sign in. Each person needs a different PIN. Tell it to them in person.</p>
        <Field label="New PIN" hint="6 digits"><Input inputMode="numeric" autoComplete="off" autoFocus maxLength={6} value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))} className="max-w-40 tracking-[0.4em]" /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={!!resetting} title={`Reset ${resetting?.full_name ?? ""}'s password?`} onClose={() => setResetting(null)} footer={<Button onClick={resetPassword}>Reset password</Button>}>
        <p className="text-sm text-slate-700">They are signed out on every device and get a temporary password by email. They choose a new one when they sign in.</p>
      </Modal>

      <Modal open={!!issued} title={issued?.reset ? "New temporary password" : "Account made"} onClose={() => setIssued(null)} footer={<Button onClick={() => { navigator.clipboard?.writeText(`${issued!.email}\n${issued!.password}`); toast("Copied"); }}>Copy sign-in details</Button>}>
        <p className="text-sm text-slate-700">{issued?.emailed ? `We emailed this to ${issued?.email}. You can also hand it over in person.` : `Email is not set up, so give this to ${issued?.name} yourself.`} This is the only time it is shown.</p>
        <div className="rounded-2xl border border-line bg-page p-4">
          <p className="text-xs text-slate-500">Email</p>
          <p className="font-semibold break-all">{issued?.email}</p>
          <p className="mt-3 text-xs text-slate-500">Temporary password</p>
          <p className="font-mono text-xl font-bold tracking-wide text-navy">{issued?.password}</p>
        </div>
      </Modal>

      <Modal open={!!roleEdit} title={roleEdit?.id ? `Permissions: ${roleEdit.name}` : "New role"} onClose={() => setRoleEdit(null)} footer={<Button onClick={saveRole} disabled={!roleEdit?.id && !roleName}>Save</Button>}>
        {!roleEdit?.id && <Field label="Role name"><Input value={roleName} onChange={(e) => setRoleName(e.target.value)} placeholder="Inventory staff, Accountant, Kitchen" /></Field>}
        {Object.entries(groups).map(([g, list]) => (
          <fieldset key={g}>
            <legend className="text-xs font-semibold uppercase text-stone-500">{label(g)}</legend>
            {list.map((p) => (
              <label key={p} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={perms.has(p)} disabled={OWNER_ONLY.has(p) && !me?.isOwner} onChange={(e) => { const n = new Set(perms); e.target.checked ? n.add(p) : n.delete(p); setPerms(n); }} />
                {p}{OWNER_ONLY.has(p) && <span className="text-xs text-stone-500">(owner only)</span>}
              </label>
            ))}
          </fieldset>
        ))}
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}
