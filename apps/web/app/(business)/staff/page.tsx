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

export default function StaffPage() {
  const { branches, can, me, modules } = useMe();
  const toast = useToast();
  const users = useApi<any[]>("/users");
  const roles = useApi<any[]>("/roles");
  const [userOpen, setUserOpen] = useState(false);
  const [u, setU] = useState({ fullName: "", email: "", password: "", pin: "", roleId: "", branchIds: [] as string[], sendEmail: true });
  // Shown once after making an account or resetting a password.
  const [issued, setIssued] = useState<{ name: string; email: string; password: string; emailed: boolean; reset?: boolean } | null>(null);
  const [resetting, setResetting] = useState<any | null>(null);
  const [roleEdit, setRoleEdit] = useState<any | null>(null);
  const [perms, setPerms] = useState<Set<string>>(new Set());
  const [roleName, setRoleName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const saveUser = async () => {
    setError(null);
    try {
      const r = await api<{ tempPassword?: string; emailed: boolean }>("/users", { body: { ...u, password: u.password || undefined, pin: u.pin || undefined } });
      if (r.tempPassword) setIssued({ name: u.fullName, email: u.email, password: r.tempPassword, emailed: r.emailed });
      else toast(r.emailed ? `Account made. We emailed ${u.email} their sign-in details.` : "Account made.");
      setUserOpen(false);
      setU({ fullName: "", email: "", password: "", pin: "", roleId: "", branchIds: [], sendEmail: true });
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
      <PageHeader title="Staff & roles" description="Press Access on a person to choose what they can use, by dragging features on or off. The server checks it on every request and every terminal." actions={<Button onClick={() => setUserOpen(true)}>Add staff</Button>} />
      <Card title="Staff">
        <Table rows={users.data} columns={[{ key: "full_name", header: "Name" }, { key: "email", header: "Email" }, { key: "roles", header: "Role", render: (r) => r.roles.join(", ") }, { key: "branchIds", header: "Branches", render: (r) => r.branchIds.map((id: string) => branches.find((b) => b.id === id)?.name ?? "").join(", ") || "All" }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> }, { key: "a", header: "", render: (r) => (r.id !== me?.user.id && !r.roles.includes("Owner") ? <span className="flex justify-end gap-1"><Link href={`/staff/${r.id}/access`} className="inline-flex min-h-10 items-center rounded-xl bg-navy px-3 text-sm font-semibold text-white">Access</Link>{(me?.isOwner || !r.roles.includes("Branch Manager")) && <Button variant="ghost" onClick={() => setResetting(r)}>Reset password</Button>}<Button variant="ghost" onClick={() => toggleUser(r)}>{r.status === "active" ? "Disable" : "Enable"}</Button></span> : null) }]} />
      </Card>
      {can("roles.manage") && (
        <Card title="Roles" actions={<Button variant="secondary" onClick={() => openRole()}>New role</Button>}>
          <Table rows={roles.data} onRowClick={(r) => r.system_role !== "owner" && openRole(r)} columns={[{ key: "name", header: "Role" }, { key: "system_role", header: "Type", render: (r) => (r.system_role ? "built-in" : "custom") }, { key: "permissions", header: "Permissions", align: "right", render: (r) => r.permissions.length }]} />
        </Card>
      )}

      <Modal open={userOpen} title="Add staff" onClose={() => setUserOpen(false)} footer={<Button onClick={saveUser} disabled={!u.fullName || !u.email || (u.password.length > 0 && u.password.length < 8) || !u.roleId || !u.branchIds.length}>Make account</Button>}>
        <Field label="Full name"><Input value={u.fullName} onChange={(e) => setU({ ...u, fullName: e.target.value })} /></Field>
        <Field label="Email (for dashboard sign-in)"><Input type="email" value={u.email} onChange={(e) => setU({ ...u, email: e.target.value })} /></Field>
        <Field label="Password (optional)" hint="Leave blank and we make a temporary one. They choose their own after signing in."><Input type="password" value={u.password} onChange={(e) => setU({ ...u, password: e.target.value })} /></Field>
        <Field label="Terminal PIN" hint="4 to 6 digits. Used to sign in on POS terminals and to approve refunds."><Input inputMode="numeric" maxLength={6} value={u.pin} onChange={(e) => setU({ ...u, pin: e.target.value.replace(/\D/g, "") })} /></Field>
        <Field label="Role"><Select value={u.roleId} onChange={(e) => setU({ ...u, roleId: e.target.value })}><option value="">Choose…</option>{assignable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></Field>
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium text-stone-700">Branches</legend>
          {branches.map((b) => <label key={b.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={u.branchIds.includes(b.id)} onChange={(e) => setU({ ...u, branchIds: e.target.checked ? [...u.branchIds, b.id] : u.branchIds.filter((x) => x !== b.id) })} /> {b.name}</label>)}
        </fieldset>
        <label className="flex min-h-11 items-center gap-3 rounded-xl bg-page px-3 text-sm"><input type="checkbox" className="size-5" checked={u.sendEmail} onChange={(e) => setU({ ...u, sendEmail: e.target.checked })} /> Email them their name, role, branch and sign-in details</label>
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
