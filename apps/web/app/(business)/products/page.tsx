"use client";

import { useState } from "react";
import { api, useApi, qs } from "@/lib/api";
import { peso, toCentavos } from "@/lib/format";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, useToast } from "@/components/ui";

type Product = Record<string, any>;
const empty = { name: "", selling_price: "", cost_price: "", category_id: "", sku: "", barcode: "", unit: "pc", min_stock: "0", track_stock: true, vat_exempt: false, is_ingredient: false, grabfood: "", foodpanda: "" };

export default function ProductsPage() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const products = useApi<{ items: Product[] }>(`/products${qs({ q, includeArchived: archived ? 1 : null, limit: 500 })}`);
  const cats = useApi<any[]>("/categories");
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<typeof empty>(empty);
  const [catName, setCatName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const open = (p?: Product) => {
    setError(null);
    setEditing(p ?? {});
    const cp = p ? JSON.parse(p.channel_prices || "{}") : {};
    setForm(
      p
        ? { name: p.name, selling_price: (p.selling_price / 100).toFixed(2), cost_price: (p.cost_price / 100).toFixed(2), category_id: p.category_id ?? "", sku: p.sku ?? "", barcode: p.barcode ?? "", unit: p.unit, min_stock: String(p.min_stock), track_stock: !!p.track_stock, vat_exempt: !!p.vat_exempt, is_ingredient: !!p.is_ingredient, grabfood: cp.grabfood ? (cp.grabfood / 100).toFixed(2) : "", foodpanda: cp.foodpanda ? (cp.foodpanda / 100).toFixed(2) : "" }
        : empty,
    );
  };

  const save = async () => {
    const price = toCentavos(form.selling_price);
    if (!form.name || price === null) return setError("Name and selling price are required");
    const channel_prices: Record<string, number> = {};
    for (const ch of ["grabfood", "foodpanda"] as const) {
      const v = form[ch] ? toCentavos(form[ch]) : null;
      if (v !== null) channel_prices[ch] = v;
    }
    const body: Record<string, unknown> = {
      name: form.name,
      selling_price: price,
      cost_price: toCentavos(form.cost_price || "0") ?? 0,
      category_id: form.category_id || null,
      sku: form.sku || null,
      barcode: form.barcode || null,
      unit: form.unit || "pc",
      min_stock: Number(form.min_stock) || 0,
      track_stock: form.track_stock,
      vat_exempt: form.vat_exempt,
      is_ingredient: form.is_ingredient,
      channel_prices,
    };
    try {
      if (editing?.id) await api(`/products/${editing.id}`, { method: "PATCH", body: { ...body, version: editing.version } });
      else await api("/products", { body });
      toast("Saved");
      setEditing(null);
      products.reload();
    } catch (e: any) {
      setError(e.code === "conflict" && e.details?.current ? "Someone changed this product while you were editing. Close and open it again to see their version." : e.message);
    }
  };

  const archive = async (p: Product) => {
    await api(`/products/${p.id}`, { method: "DELETE" });
    toast(`${p.name} archived`);
    setEditing(null);
    products.reload();
  };

  const addCategory = async () => {
    if (!catName.trim()) return;
    try {
      await api("/categories", { body: { name: catName.trim() } });
      setCatName("");
      cats.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  const catLabel = (id: string | null) => cats.data?.find((c) => c.id === id)?.name ?? "";
  const f = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  return (
    <div className="space-y-6">
      <PageHeader title="Products" description="Changes reach every terminal at its next sync." actions={<Button onClick={() => open()}>Add product</Button>} />
      <div className="grid gap-6 lg:grid-cols-4">
        <Card className="lg:col-span-3">
          <div className="mb-4 flex flex-wrap gap-3">
            <Input placeholder="Search name, SKU or barcode" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived</label>
          </div>
          <Table
            rows={products.data?.items}
            onRowClick={open}
            columns={[
              { key: "name", header: "Name", render: (r) => <>{r.name} {r.is_ingredient ? <Badge>ingredient</Badge> : null} {r.archived_at ? <Badge tone="bad">archived</Badge> : null}</> },
              { key: "category_id", header: "Category", render: (r) => catLabel(r.category_id) },
              { key: "sku", header: "SKU" },
              { key: "cost_price", header: "Cost", align: "right", render: (r) => peso(r.cost_price) },
              { key: "selling_price", header: "Price", align: "right", render: (r) => peso(r.selling_price) },
            ]}
          />
        </Card>
        <Card title="Categories">
          <ul className="mb-3 space-y-1 text-sm">{cats.data?.map((c) => <li key={c.id}>{c.name}</li>)}</ul>
          <div className="flex gap-2"><Input value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="New category" /><Button variant="secondary" onClick={addCategory}>Add</Button></div>
        </Card>
      </div>

      <Modal
        open={!!editing}
        title={editing?.id ? `Edit ${editing.name}` : "New product"}
        onClose={() => setEditing(null)}
        footer={
          <>
            {editing?.id && !editing.archived_at && <Button variant="ghost" onClick={() => archive(editing)}>Archive</Button>}
            <Button onClick={save}>Save</Button>
          </>
        }
      >
        <Field label="Name"><Input value={form.name} onChange={f("name")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Selling price (₱, VAT included if VAT-registered)"><Input inputMode="decimal" value={form.selling_price} onChange={f("selling_price")} /></Field>
          <Field label="Cost (₱)"><Input inputMode="decimal" value={form.cost_price} onChange={f("cost_price")} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="GrabFood price (₱, optional)"><Input inputMode="decimal" value={form.grabfood} onChange={f("grabfood")} /></Field>
          <Field label="foodpanda price (₱, optional)"><Input inputMode="decimal" value={form.foodpanda} onChange={f("foodpanda")} /></Field>
        </div>
        <Field label="Category"><Select value={form.category_id} onChange={f("category_id")}><option value="">None</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="SKU"><Input value={form.sku} onChange={f("sku")} /></Field>
          <Field label="Barcode"><Input value={form.barcode} onChange={f("barcode")} /></Field>
          <Field label="Unit"><Input value={form.unit} onChange={f("unit")} /></Field>
        </div>
        <Field label="Low-stock alert at"><Input type="number" step="any" value={form.min_stock} onChange={f("min_stock")} /></Field>
        <div className="space-y-1 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={form.track_stock} onChange={f("track_stock")} /> Track stock</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={form.vat_exempt} onChange={f("vat_exempt")} /> VAT-exempt item</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={form.is_ingredient} onChange={f("is_ingredient")} /> Ingredient (hidden from POS, used in recipes)</label>
        </div>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}
