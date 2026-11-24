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
import { Badge, Button, Card, Field, Input, PageHeader, Select, Skeleton, Table, useToast } from "@/components/ui";

interface Item { key: string; label: string; secret: boolean; example: string; set: boolean; source: "console" | "environment" | null; value: string | null; hint: string | null; updatedAt: string | null }
interface Data { items: Item[]; status: { google: boolean; brevo: boolean; hitpay: boolean; alerts: boolean }; copy: { googleRedirectUri: string; googleOrigin: string; hitpayWebhook: string } }

const GROUPS: { id: keyof Data["status"] | "app"; title: string; about: string; keys: string[]; steps: (c: Data["copy"]) => React.ReactNode }[] = [
  {
    id: "alerts",
    title: "Alerts to you: email and Viber",
    about: "You get a message for each demo request, sign-up and support ticket, when storage passes 80%, and 3 days before a PTU or tax task is due.",
    keys: ["notify.email", "notify.phone", "viber.bot_token"],
    steps: () => (
      <ol className="list-decimal space-y-1 pl-5">
        <li>Viber can only message people who messaged the bot first, so a phone number alone is not enough. Create a bot account at partners.viber.com and copy its token here, then Save.</li>
        <li>Press Connect Viber. A code appears. On your phone, open the bot in Viber and send it that code within 15 minutes.</li>
        <li>Press Send test to Viber. Alerts also go to the email above when Brevo is set up.</li>
      </ol>
    ),
  },
  {
    id: "app",
    title: "Addresses",
    about: "Used in email links, Google sign-in and HitPay redirects.",
    keys: ["app.web_url", "app.api_url"],
    steps: () => null,
  },
  {
    id: "google",
    title: "Google sign-in",
    about: "Adds Continue with Google to the login and sign-up pages.",
    keys: ["google.client_id", "google.client_secret"],
    steps: (c) => (
      <ol className="list-decimal space-y-1 pl-5">
        <li>Google Cloud Console, APIs and Services, Credentials, Create OAuth client ID, type Web application.</li>
        <li>Authorized JavaScript origin: <Copy text={c.googleOrigin} /></li>
        <li>Authorized redirect URI: <Copy text={c.googleRedirectUri} /></li>
        <li>Paste the client ID and secret here.</li>
      </ol>
    ),
  },
  {
    id: "brevo",
    title: "Email (Brevo)",
    about: "Welcome emails, trial reminders, password resets, payment and license emails.",
    keys: ["brevo.api_key", "brevo.sender_email", "brevo.sender_name"],
    steps: () => (
      <ol className="list-decimal space-y-1 pl-5">
        <li>In Brevo, open SMTP &amp; API, then API keys. Create a key and paste it in Brevo API key below. Save.</li>
        <li>Sender email and name are already set to hello@asensopro.online and AsensoPro. Change them only if you want another address.</li>
        <li>In Brevo, open Senders, Domains, and add asensopro.online. Copy the DNS records it shows into Cloudflare DNS, then press Verify in Brevo.</li>
        <li>Press Send test email to me. If it says why it failed, follow that.</li>
      </ol>
    ),
  },
  {
    id: "hitpay",
    title: "Payments (HitPay)",
    about: "Owners pay for a plan with GCash, Maya, cards or online banking. The license activates when HitPay confirms.",
    keys: ["hitpay.mode", "hitpay.api_key", "hitpay.salt"],
    steps: (c) => (
      <ol className="list-decimal space-y-1 pl-5">
        <li>HitPay dashboard, Settings, Payment Gateway, API Keys: copy the API key and salt. Sandbox and live have different keys.</li>
        <li>Developers, Webhook Endpoints, New Webhook, event payment_request.completed: <Copy text={c.hitpayWebhook} /></li>
        <li>Test with sandbox first, then switch mode to live and paste the live keys.</li>
      </ol>
    ),
  },
];

function Copy({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); } catch { /* clipboard blocked */ } }} className="break-all rounded-md bg-stone-100 px-1.5 py-0.5 text-left font-mono text-xs text-navy hover:bg-stone-200">
      {text} <span className="font-sans text-stone-500">{ok ? "copied" : "copy"}</span>
    </button>
  );
}

export default function ProviderSettings() {
  const toast = useToast();
  const s = useApi<Data>("/provider/settings");
  const emails = useApi<any[]>("/provider/emails");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const save = async (keys: string[], group: string) => {
    const body: Record<string, string | null> = {};
    for (const k of keys) if (k in draft) body[k] = draft[k];
    if (!Object.keys(body).length) return toast("Nothing changed");
    setBusy(group);
    try {
      await api("/provider/settings", { method: "PUT", body });
      setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !keys.includes(k))));
      toast("Saved");
      await s.reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(null);
    }
  };
  const testEmail = async () => {
    setBusy("test");
    try {
      const r = await api("/provider/settings/test-email", { body: {} });
      toast(r.status === "sent" ? `Test email sent to ${r.to}. Check the inbox and the spam folder.` : `Not sent. ${r.hint ?? r.error ?? r.status}`, r.status !== "sent");
      emails.reload();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Settings and API keys" description="Keys are encrypted before they are stored. After saving, secrets show only their last four characters." />
      {!s.data && <div className="space-y-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-48" />)}</div>}
      {s.data &&
        GROUPS.map((g) => {
          const items = g.keys.map((k) => s.data!.items.find((i) => i.key === k)!).filter(Boolean);
          const on = g.id === "app" ? null : s.data!.status[g.id];
          return (
            <Card key={g.id} title={g.title} actions={on === null ? undefined : <Badge tone={on ? "good" : "neutral"}>{on ? "Connected" : "Not set up"}</Badge>}>
              <p className="mb-4 text-sm text-stone-600">{g.about}</p>
              <div className="grid gap-4 md:grid-cols-2">
                {items.map((i) => (
                  <Field key={i.key} label={i.label} hint={i.secret ? (i.hint ? `Saved, ${i.hint}${i.source === "environment" ? " (from Worker secret)" : ""}. Type a new value to replace it.` : "Not saved yet") : i.source === "environment" ? "From Worker variable" : undefined}>
                    {i.key === "hitpay.mode" ? (
                      <Select value={draft[i.key] ?? i.value ?? "sandbox"} onChange={(e) => setDraft({ ...draft, [i.key]: e.target.value })}>
                        <option value="sandbox">Sandbox (testing)</option>
                        <option value="live">Live (real payments)</option>
                      </Select>
                    ) : (
                      <Input type={i.secret ? "password" : "text"} autoComplete="off" placeholder={i.secret && i.set ? "••••••••" : i.example} value={draft[i.key] ?? (i.secret ? "" : (i.value ?? ""))} onChange={(e) => setDraft({ ...draft, [i.key]: e.target.value })} />
                    )}
                  </Field>
                ))}
              </div>
              {g.steps(s.data!.copy) && <div className="mt-4 rounded-xl bg-stone-50 p-4 text-sm text-stone-700">{g.steps(s.data!.copy)}</div>}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => save(g.keys, g.id)} disabled={busy === g.id}>{busy === g.id ? "Saving…" : "Save"}</Button>
                {g.id === "alerts" && <ViberButtons connected={!!s.data!.items.find((i) => i.key === "viber.receiver_id")?.set} onDone={s.reload} />}
                {g.id === "brevo" && <Button variant="secondary" onClick={testEmail} disabled={!s.data!.status.brevo || busy === "test"}>{busy === "test" ? "Sending…" : "Send test email to me"}</Button>}
              </div>
            </Card>
          );
        })}
      <Card title="Recent emails">
        <Table rows={emails.data} empty="No emails sent yet." columns={[
          { key: "template", header: "Email", render: (r) => <><div className="font-medium capitalize">{String(r.template).replace(/_/g, " ")}</div><div className="text-xs text-stone-500">{r.to_email}{r.business_name ? `, ${r.business_name}` : ""}</div></> },
          { key: "status", header: "Status", render: (r) => <Badge tone={r.status === "sent" ? "good" : r.status === "failed" ? "bad" : "neutral"}>{r.status}</Badge> },
          { key: "error", header: "Note", render: (r) => r.error ?? "" },
          { key: "created_at", header: "When", render: (r) => manilaTime(r.created_at) },
        ]} />
      </Card>
    </div>
  );
}

function ViberButtons({ connected, onDone }: { connected: boolean; onDone: () => void }) {
  const toast = useToast();
  const [code, setCode] = useState<string | null>(null);
  return (
    <>
      <Button variant="secondary" onClick={async () => { try { const r = await api<{ code: string }>("/provider/viber/connect", { body: {} }); setCode(r.code); } catch (e) { toast((e as Error).message); } }}>{connected ? "Reconnect Viber" : "Connect Viber"}</Button>
      {connected && <Button variant="secondary" onClick={async () => { try { const r = await api<{ ok: boolean }>("/provider/viber/test", { body: {} }); toast(r.ok ? "Sent. Check Viber." : "Viber did not accept the message."); } catch (e) { toast((e as Error).message); } }}>Send test to Viber</Button>}
      {code && <p className="w-full rounded-xl bg-accent/10 p-3 text-sm text-navy">Send <b className="font-mono text-base">{code}</b> to your bot in Viber within 15 minutes, then <button className="underline" onClick={() => { setCode(null); onDone(); }}>refresh</button>.</p>}
    </>
  );
}
