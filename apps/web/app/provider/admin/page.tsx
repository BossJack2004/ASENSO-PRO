/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { PROVIDER_PERMISSIONS } from "@precodes/core";
import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { manilaTime } from "@/lib/format";
import { useMe } from "@/components/me";
import { Button, Card, ErrorText, Field, Input, PageHeader, Select, Table, useToast } from "@/components/ui";

export default function ProviderAdmin() {
  const { can } = useMe();
  const toast = useToast();
  const versions = useApi<any[]>("/app/versions/history");
  const team = useApi<any[]>(can("provider.staff.manage") ? "/provider/staff" : null);
  const setTeamStatus = async (r: any) => {
    try {
      await api(`/provider/staff/${r.id}/status`, { body: { status: r.status === "active" ? "disabled" : "active" } });
      toast(r.status === "active" ? `${r.full_name} can no longer sign in.` : `${r.full_name} can sign in again.`);
      team.reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const [staff, setStaff] = useState({ fullName: "", email: "", password: "", permissions: [] as string[] });
  const [ver, setVer] = useState({ platform: "android", version: "", minSupported: "", downloadUrl: "", releaseNotes: "" });
  const [error, setError] = useState<string | null>(null);

  const addStaff = async () => {
    setError(null);
    try {
      await api("/provider/staff", { body: staff });
      toast("Staff added. They must turn on 2FA at first sign-in.");
      setStaff({ fullName: "", email: "", password: "", permissions: [] });
      team.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const publish = async () => {
    setError(null);
    try {
      await api("/provider/versions", { body: { ...ver, downloadUrl: ver.downloadUrl || undefined } });
      toast("Version published");
      versions.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Staff & app versions" />
      <ErrorText>{error}</ErrorText>
      {can("provider.staff.manage") && (
        <Card title="Precodes team">
          <Table rows={team.data} empty="Only you so far" columns={[{ key: "full_name", header: "Name" }, { key: "email", header: "Email" }, { key: "permissions", header: "Can do", render: (r) => r.system_role === "provider_admin" ? "Everything" : r.permissions.map((p: string) => p.replace("provider.", "").replace(".", " ")).join(", ") }, { key: "has_2fa", header: "2FA", render: (r) => (r.has_2fa ? "On" : "Not yet") }, { key: "last_login_at", header: "Last sign-in", render: (r) => manilaTime(r.last_login_at) }, { key: "status", header: "", render: (r) => r.system_role === "provider_admin" ? null : <Button variant="ghost" onClick={() => setTeamStatus(r)}>{r.status === "active" ? "Disable" : "Enable"}</Button> }]} />
        </Card>
      )}
      {can("provider.staff.manage") && (
        <Card title="Add Precodes staff">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Full name"><Input value={staff.fullName} onChange={(e) => setStaff({ ...staff, fullName: e.target.value })} /></Field>
            <Field label="Email"><Input value={staff.email} onChange={(e) => setStaff({ ...staff, email: e.target.value })} /></Field>
            <Field label="Temporary password" hint="12+ characters"><Input type="password" value={staff.password} onChange={(e) => setStaff({ ...staff, password: e.target.value })} /></Field>
          </div>
          <fieldset className="mt-3 grid grid-cols-2 gap-1 sm:grid-cols-3">{PROVIDER_PERMISSIONS.map((p) => <label key={p} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={staff.permissions.includes(p)} onChange={(e) => setStaff({ ...staff, permissions: e.target.checked ? [...staff.permissions, p] : staff.permissions.filter((x) => x !== p) })} /> {p.replace("provider.", "")}</label>)}</fieldset>
          <Button className="mt-3" onClick={addStaff} disabled={!staff.fullName || !staff.email || staff.password.length < 12}>Add staff</Button>
        </Card>
      )}
      {can("provider.versions.manage") && (
        <Card title="Publish an app version">
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Platform"><Select value={ver.platform} onChange={(e) => setVer({ ...ver, platform: e.target.value })}>{["android", "ios", "windows", "macos", "linux"].map((p) => <option key={p}>{p}</option>)}</Select></Field>
            <Field label="Version"><Input value={ver.version} onChange={(e) => setVer({ ...ver, version: e.target.value })} placeholder="0.2.0" /></Field>
            <Field label="Oldest supported"><Input value={ver.minSupported} onChange={(e) => setVer({ ...ver, minSupported: e.target.value })} /></Field>
            <Field label="Download URL"><Input value={ver.downloadUrl} onChange={(e) => setVer({ ...ver, downloadUrl: e.target.value })} /></Field>
          </div>
          <Field label="Release notes"><textarea className="w-full rounded-md border border-stone-300 p-2 text-sm" rows={4} value={ver.releaseNotes} onChange={(e) => setVer({ ...ver, releaseNotes: e.target.value })} /></Field>
          <Button className="mt-3" onClick={publish} disabled={!ver.version || !ver.minSupported || !ver.releaseNotes}>Publish</Button>
        </Card>
      )}
      <Card title="Published versions">
        <Table rows={versions.data} columns={[{ key: "platform", header: "Platform" }, { key: "version", header: "Version" }, { key: "min_supported", header: "Oldest supported" }, { key: "released_at", header: "Released", render: (r) => manilaTime(r.released_at) }]} />
      </Card>
    </div>
  );
}
