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
import { api, useApi, qs } from "@/lib/api";
import { label, manilaTime, peso, toCentavos } from "@/lib/format";
import { useBranchRequired, useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, useToast } from "@/components/ui";

const TONE: Record<string, "good" | "warn" | "bad" | "neutral"> = { available: "good", occupied: "warn", cleaning: "neutral", maintenance: "bad" };

export default function RoomsPage() {
  const { branchId, prompt, } = useBranchRequired();
  const { can } = useMe();
  const router = useRouter();
  const toast = useToast();
  const board = useApi<any[]>(branchId ? `/rooms/board${qs({ branchId })}` : null);
  const products = useApi<{ items: any[] }>("/products?limit=500");
  const [addOpen, setAddOpen] = useState(false);
  const [room, setRoom] = useState({ number: "", roomType: "Standard", rate: "" });
  const [sel, setSel] = useState<any | null>(null);
  const [guest, setGuest] = useState({ guestName: "", guestPhone: "", guests: "1", nights: "1" });
  const folio = useApi(sel?.stay_id ? `/stays/${sel.stay_id}/folio` : null);
  const [charge, setCharge] = useState({ productId: "", quantity: "1" });
  const [error, setError] = useState<string | null>(null);

  if (!branchId) return <div><PageHeader title="Rooms" />{prompt}</div>;
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setError(null);
    try {
      await fn();
      if (ok) toast(ok);
      board.reload();
      folio.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const checkIn = () => run(async () => {
    const out = new Date(Date.now() + Number(guest.nights) * 86_400_000).toISOString();
    await api("/stays", { body: { roomId: sel.id, guestName: guest.guestName, guestPhone: guest.guestPhone || undefined, guests: Number(guest.guests), expectedCheckOut: out } });
    setSel(null);
  }, "Checked in");

  return (
    <div className="space-y-6">
      <PageHeader title="Rooms" description="Charges post to the guest's folio. At check-out the folio is paid in the POS like any sale, so VAT, receipts and reports stay in one place." actions={can("rooms.manage") ? <Button onClick={() => setAddOpen(true)}>Add room</Button> : undefined} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {board.data?.map((r) => (
          <Card key={r.id}>
            <button className="w-full text-left" onClick={() => (setSel(r), setError(null))}>
              <div className="flex items-center justify-between"><span className="text-lg font-semibold">{r.number}</span><Badge tone={TONE[r.status]}>{label(r.status)}</Badge></div>
              <div className="text-xs text-stone-600">{r.room_type} · {peso(r.rate)}/night</div>
              {r.guest_name && <div className="mt-2 text-sm">{r.guest_name}<div className="text-xs text-stone-500">out {manilaTime(r.expected_check_out)}</div></div>}
            </button>
          </Card>
        ))}
      </div>

      <Modal open={addOpen} title="Add room" onClose={() => setAddOpen(false)} footer={<Button disabled={!room.number || toCentavos(room.rate) === null} onClick={() => run(async () => { await api("/rooms", { body: { branchId, number: room.number, roomType: room.roomType, rate: toCentavos(room.rate) } }); setAddOpen(false); })}>Add</Button>}>
        <Field label="Room number"><Input value={room.number} onChange={(e) => setRoom({ ...room, number: e.target.value })} /></Field>
        <Field label="Type"><Input value={room.roomType} onChange={(e) => setRoom({ ...room, roomType: e.target.value })} /></Field>
        <Field label="Rate per night (₱)"><Input inputMode="decimal" value={room.rate} onChange={(e) => setRoom({ ...room, rate: e.target.value })} /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={!!sel} title={`Room ${sel?.number ?? ""}`} onClose={() => setSel(null)}>
        <ErrorText>{error}</ErrorText>
        {sel?.status === "available" && (
          <>
            <Field label="Guest name"><Input value={guest.guestName} onChange={(e) => setGuest({ ...guest, guestName: e.target.value })} /></Field>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Field label="Phone"><Input value={guest.guestPhone} onChange={(e) => setGuest({ ...guest, guestPhone: e.target.value })} /></Field>
              <Field label="Guests"><Input type="number" min={1} value={guest.guests} onChange={(e) => setGuest({ ...guest, guests: e.target.value })} /></Field>
              <Field label="Nights"><Input type="number" min={1} value={guest.nights} onChange={(e) => setGuest({ ...guest, nights: e.target.value })} /></Field>
            </div>
            <Button onClick={checkIn} disabled={!guest.guestName}>Check in</Button>
          </>
        )}
        {sel?.status === "occupied" && folio.data && (
          <>
            <p className="text-sm">{folio.data.guestName} · {folio.data.nights} night(s) so far</p>
            <Table rows={folio.data.lines.map((l: any) => ({ id: l.lineId, ...l }))} columns={[{ key: "name", header: "Item" }, { key: "quantity", header: "Qty", align: "right" }, { key: "amt", header: "Amount", align: "right", render: (l) => peso(l.unitPrice * l.quantity) }, { key: "x", header: "", render: (l) => (l.lineId !== "room" ? <button className="text-xs underline" onClick={() => run(() => api(`/stays/${sel.stay_id}/charges/${l.lineId}`, { method: "DELETE" }), "Charge removed")}>remove</button> : null) }]} />
            <div className="grid grid-cols-[1fr_5rem_auto] gap-2">
              <Select value={charge.productId} onChange={(e) => setCharge({ ...charge, productId: e.target.value })}><option value="">Add charge…</option>{products.data?.items.filter((p) => !p.is_ingredient && !String(p.sku ?? "").startsWith("ROOM-")).map((p) => <option key={p.id} value={p.id}>{p.name} · {peso(p.selling_price)}</option>)}</Select>
              <Input type="number" min={1} value={charge.quantity} onChange={(e) => setCharge({ ...charge, quantity: e.target.value })} />
              <Button variant="secondary" disabled={!charge.productId} onClick={() => run(() => api(`/stays/${sel.stay_id}/charges`, { body: { productId: charge.productId, quantity: Number(charge.quantity) } }), "Charged to room")}>Post</Button>
            </div>
            <div className="flex justify-between font-semibold"><span>Total</span><span>{peso(folio.data.lines.reduce((a: number, l: any) => a + l.unitPrice * l.quantity, 0))}</span></div>
            <Button onClick={() => router.push(`/pos?stay=${sel.stay_id}`)}>Check out and pay</Button>
          </>
        )}
        {(sel?.status === "cleaning" || sel?.status === "maintenance") && (
          <div className="flex gap-2">
            <Button onClick={() => run(async () => { await api(`/rooms/${sel.id}`, { method: "PATCH", body: { status: "available" } }); setSel(null); }, "Room is available")}>Mark available</Button>
            {sel.status === "cleaning" && <Button variant="ghost" onClick={() => run(async () => { await api(`/rooms/${sel.id}`, { method: "PATCH", body: { status: "maintenance" } }); setSel(null); })}>Maintenance</Button>}
          </div>
        )}
        {sel?.status === "available" && <Button variant="ghost" onClick={() => run(async () => { await api(`/rooms/${sel.id}`, { method: "PATCH", body: { status: "maintenance" } }); setSel(null); })}>Mark under maintenance</Button>}
      </Modal>
    </div>
  );
}
