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
import { label, manilaTime } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Table, statusTone, useToast } from "@/components/ui";
import { Thread } from "@/components/thread";

export default function SupportPage() {
  const { can } = useMe();
  const toast = useToast();
  const tickets = useApi<any[]>("/support/tickets");
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [grant, setGrant] = useState<any | null>(null);
  const [hours, setHours] = useState("24");
  const [view, setView] = useState<string | null>(null);
  const ticket = useApi<any>(view ? `/support/tickets/${view}` : null);

  const send = async () => {
    await api("/support/tickets", { body: { subject, body, diagnostics: { userAgent: navigator.userAgent, page: location.pathname } } });
    toast("Sent. Precodes support replies here and by email.");
    setOpen(false);
    setSubject("");
    setBody("");
    tickets.reload();
  };
  const doGrant = async () => {
    await api(`/support/tickets/${grant.id}/grant-access`, { body: { hours: Number(hours) } });
    toast("Support can read diagnostics for this ticket until the time runs out.");
    setGrant(null);
    tickets.reload();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Support" description="Precodes support cannot see your sales or customers. For a ticket, you can let them read sync and device diagnostics for a limited time." actions={<Button onClick={() => setOpen(true)}>New ticket</Button>} />
      <Card>
        <Table rows={tickets.data} onRowClick={(r) => setView(r.id)} empty="No tickets" columns={[{ key: "subject", header: "Subject" }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> }, { key: "access_granted_until", header: "Support access until", render: (r) => manilaTime(r.access_granted_until) }, { key: "created_at", header: "Opened", render: (r) => manilaTime(r.created_at) }]} />
      </Card>
      <Modal open={open} title="New support ticket" onClose={() => setOpen(false)} footer={<Button onClick={send} disabled={!subject || !body}>Send</Button>}>
        <Field label="Subject"><Input value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
        <Field label="What happened?"><textarea className="w-full rounded-md border border-stone-300 p-2 text-sm" rows={6} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
      </Modal>
      <Modal open={!!view} title={ticket.data?.subject ?? ""} onClose={() => setView(null)}>
        {ticket.data && (
          <Thread mine="business" first={ticket.data} messages={ticket.data.messages ?? []} onSend={async (b) => { await api(`/support/tickets/${view}/messages`, { body: { body: b } }); ticket.reload(); tickets.reload(); }}>
            {can("business.manage") && <Button variant="secondary" onClick={() => { setGrant(ticket.data); setView(null); }}>Let support read diagnostics</Button>}
          </Thread>
        )}
      </Modal>
      <Modal open={!!grant} title="Let support read diagnostics" onClose={() => setGrant(null)} footer={<Button onClick={doGrant}>Allow</Button>}>
        <p className="text-sm">Support will see sync errors and device details for this ticket only. Sales, customers and prices stay hidden.</p>
        <Field label="For how long"><Select value={hours} onChange={(e) => setHours(e.target.value)}>{["4", "24", "72"].map((h) => <option key={h} value={h}>{h} hours</option>)}</Select></Field>
      </Modal>
    </div>
  );
}
