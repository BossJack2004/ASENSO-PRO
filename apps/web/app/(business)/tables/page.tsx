/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, useApi, usePolling, qs } from "@/lib/api";
import { manilaTime, peso } from "@/lib/format";
import { useBranchRequired, useMe } from "@/components/me";
import { Button, Card, Field, Input, Modal, PageHeader, Select, useToast } from "@/components/ui";

/** Floor view. Tap a free table to start an order; tap a busy one to continue or bill it. */
export default function TablesPage() {
  const { branchId, prompt } = useBranchRequired();
  const { can } = useMe();
  const router = useRouter();
  const toast = useToast();
  const board = useApi<any[]>(branchId ? `/tables/board${qs({ branchId })}` : null);
  const [addOpen, setAddOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [seats, setSeats] = useState("4");
  const [moving, setMoving] = useState<any | null>(null);
  const [moveTo, setMoveTo] = useState("");

  usePolling(board.reload, 30_000);

  if (!branchId) return <div><PageHeader title="Tables" />{prompt}</div>;

  const add = async () => {
    try {
      await api("/tables", { body: { branchId, label, seats: Number(seats) } });
      setAddOpen(false);
      setLabel("");
      board.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const transfer = async () => {
    try {
      await api(`/tables/${moving.id}/transfer`, { body: { toTableId: moveTo } });
      toast(`Moved to ${board.data?.find((t) => t.id === moveTo)?.label}`);
      setMoving(null);
      board.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const orderTotal = (o: any) => (o?.cart?.items ?? []).reduce((a: number, i: any) => a + (i.line.unitPrice + (i.line.modifierTotal ?? 0)) * i.line.quantity, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Tables" description="Refreshes every 15 seconds. Orders on a table are kept until they are billed." actions={can("tables.manage") ? <Button onClick={() => setAddOpen(true)}>Add table</Button> : undefined} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {board.data?.map((t) => (
          <Card key={t.id} className={t.order ? "border-amber-400 bg-amber-50" : ""}>
            <button className="w-full text-left" onClick={() => router.push(`/pos?table=${t.id}${t.order ? `&held=${t.order.id}` : ""}`)}>
              <div className="text-lg font-semibold">{t.label}</div>
              <div className="text-xs text-stone-600">{t.seats} seats</div>
              {t.order ? (
                <div className="mt-2 text-sm">
                  <div>{t.order.guests ?? "?"} guest(s) · {peso(orderTotal(t.order))}</div>
                  <div className="text-xs text-stone-500">since {manilaTime(t.order.created_at)}</div>
                </div>
              ) : (
                <div className="mt-2 text-sm text-emerald-800">Free</div>
              )}
            </button>
            {t.order && <button className="mt-2 text-xs text-stone-600 underline" onClick={() => (setMoving(t), setMoveTo(""))}>Move to another table</button>}
          </Card>
        ))}
      </div>
      {board.data?.length === 0 && <p className="text-sm text-stone-500">No tables yet.</p>}
      <Modal open={addOpen} title="Add table" onClose={() => setAddOpen(false)} footer={<Button onClick={add} disabled={!label}>Add</Button>}>
        <Field label="Label"><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="T1, Bar 2, Kubo 3" /></Field>
        <Field label="Seats"><Input type="number" min={1} value={seats} onChange={(e) => setSeats(e.target.value)} /></Field>
      </Modal>
      <Modal open={!!moving} title={`Move order from ${moving?.label ?? ""}`} onClose={() => setMoving(null)} footer={<Button onClick={transfer} disabled={!moveTo}>Move</Button>}>
        <Select value={moveTo} onChange={(e) => setMoveTo(e.target.value)}><option value="">Free table…</option>{board.data?.filter((t) => !t.order).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select>
      </Modal>
    </div>
  );
}
