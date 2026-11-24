/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { INDUSTRY_BY_ID, parsePriceTiers } from "@precodes/core";
import { useState } from "react";
import { api, useApi, qs } from "@/lib/api";
import { peso, toCentavos } from "@/lib/format";
import { PacksCard } from "@/components/packs-card";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, useToast } from "@/components/ui";
import { OptionsEditor, type Modifier, type Variant } from "@/components/options";
import { imageUrl, uploadProductImage } from "@/lib/image";
import { CSV_TEMPLATE, csvToRows, type ImportRow } from "@/lib/csv";
import { useMe } from "@/components/me";

type Product = Record<string, any>;
const empty = { name: "", selling_price: "", cost_price: "", category_id: "", sku: "", barcode: "", unit: "pc", min_stock: "0", track_stock: true, vat_exempt: false, is_ingredient: false, grabfood: "", foodpanda: "", is_service: false, duration_min: "", commission_pct: "", rx_required: false, track_batches: false, classification: "" };

export default function ProductsPage() {
  const bizForUnits = useApi("/businesses/me");
  const units = Array.from(new Set([...(INDUSTRY_BY_ID[bizForUnits.data?.industry ?? ""]?.units ?? []), "pc", "kg", "g", "liter", "ml", "box", "pack", "set", "service"]));
  const toast = useToast();
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const products = useApi<{ items: Product[] }>(`/products${qs({ q, includeArchived: archived ? 1 : null, limit: 500 })}`);
  const cats = useApi<any[]>("/categories");
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<typeof empty>(empty);
  const [catName, setCatName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { branchId, can, profile, modules } = useMe();
  const canManage = can("products.manage");
  const isFreelance = profile.archetype === "freelance";
  const [detail, setDetail] = useState<any | null>(null);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [modifiers, setModifiers] = useState<Modifier[]>([]);
  /** Wholesale prices being edited: quantity and peso price per unit. */
  const [tiers, setTiers] = useState<{ min: string; price: string }[]>([]);
  /** What goes into this product when sold: a recipe, a pack, or the items of a combo meal. */
  const [recipe, setRecipe] = useState<{ ingredient_id: string; quantity: string }[]>([]);
  const [recipeDirty, setRecipeDirty] = useState(false);
  const [optionsDirty, setOptionsDirty] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ImportRow[] | null>(null);
  const [importInfo, setImportInfo] = useState<{ columns: Record<string, string>; unknown: string[] } | null>(null);
  const [importResult, setImportResult] = useState<any | null>(null);
  const ingredients = (products.data?.items ?? []).filter((x) => x.is_ingredient);

  const loadDetail = async (id: string) => {
    const d = await api(`/products/${id}`);
    setDetail(d);
    setVariants(d.variants);
    setModifiers(d.modifiers);
    setOptionsDirty(false);
    setRecipe((d.recipe ?? []).map((r: { ingredient_id: string; quantity: number }) => ({ ingredient_id: r.ingredient_id, quantity: String(r.quantity) })));
    setRecipeDirty(false);
  };

  const open = (p?: Product) => {
    setError(null);
    setDetail(null);
    setVariants([]);
    setModifiers([]);
    setOptionsDirty(false);
    if (p?.id) void loadDetail(p.id);
    setEditing(p ?? {});
    const cp = p ? JSON.parse(p.channel_prices || "{}") : {};
    setRecipe([]);
    setRecipeDirty(false);
    setTiers(parsePriceTiers(p?.price_tiers).map((t) => ({ min: String(t.min), price: (t.price / 100).toFixed(2) })));
    setForm(
      p
        ? { name: p.name, selling_price: (p.selling_price / 100).toFixed(2), cost_price: (p.cost_price / 100).toFixed(2), category_id: p.category_id ?? "", sku: p.sku ?? "", barcode: p.barcode ?? "", unit: p.unit, min_stock: String(p.min_stock), track_stock: !!p.track_stock, vat_exempt: !!p.vat_exempt, is_ingredient: !!p.is_ingredient, grabfood: cp.grabfood ? (cp.grabfood / 100).toFixed(2) : "", foodpanda: cp.foodpanda ? (cp.foodpanda / 100).toFixed(2) : "", is_service: !!p.is_service, duration_min: p.duration_min ? String(p.duration_min) : "", commission_pct: p.commission_bps ? String(p.commission_bps / 100) : "", rx_required: !!p.rx_required, track_batches: !!p.track_batches, classification: p.classification ?? "" }
        : { ...empty, unit: units[0] || "pc", is_service: profile.serviceFirst, track_stock: !profile.serviceFirst },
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
    const price_tiers: { min: number; price: number }[] = [];
    for (const t of tiers) {
      if (!t.min.trim() && !t.price.trim()) continue;
      const min = Number(t.min);
      const tp = toCentavos(t.price);
      if (!(min > 0) || tp === null) return setError("Each wholesale price needs a quantity and a price");
      price_tiers.push({ min, price: tp });
    }
    const recipeRows = recipe.filter((r) => r.ingredient_id);
    if (recipeRows.some((r) => !(Number(r.quantity) > 0))) return setError("Each item in the combo or recipe needs a quantity above 0");
    const body: Record<string, unknown> = {
      ...(recipeDirty || !editing?.id ? { recipe: recipeRows.map((r) => ({ ingredient_id: r.ingredient_id, quantity: Number(r.quantity) })) } : {}),
      price_tiers,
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
      is_service: form.is_service,
      duration_min: form.is_service && form.duration_min ? Number(form.duration_min) : null,
      commission_bps: Math.round((Number(form.commission_pct) || 0) * 100),
      rx_required: form.rx_required,
      track_batches: form.track_batches,
      classification: form.classification || null,
    };
    try {
      let id = editing?.id as string | undefined;
      if (id) await api(`/products/${id}`, { method: "PATCH", body: { ...body, version: editing!.version } });
      else id = (await api("/products", { body })).id;
      if (optionsDirty || (!editing?.id && (variants.length || modifiers.length))) {
        const bad = modifiers.find((m) => !m.name.trim()) ?? variants.find((v) => !v.name.trim());
        if (bad) return setError("Every size and option needs a name");
        await api(`/products/${id}/options`, { method: "PUT", body: { variants, modifiers } });
      }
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

  const addPhoto = async (file: File | undefined) => {
    if (!file || !editing?.id) return;
    setUploading(true);
    try {
      await uploadProductImage(editing.id, file);
      await loadDetail(editing.id);
      products.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  };
  const removePhoto = async (imageId: string) => {
    await api(`/products/${editing!.id}/images/${imageId}`, { method: "DELETE" });
    await loadDetail(editing!.id);
    products.reload();
  };

  const readCsv = async (file: File | undefined) => {
    if (!file) return;
    const r = csvToRows(await file.text());
    setImportRows(r.rows);
    setImportInfo({ columns: r.columns, unknown: r.unknown });
    setImportResult(null);
  };
  const [addingStarters, setAddingStarters] = useState(false);
  const addStarters = async () => {
    setAddingStarters(true);
    try {
      const r = await api<{ created: number }>("/products/starter", { method: "POST", body: {} });
      toast(`Added ${r.created} sample ${r.created === 1 ? "item" : "items"}. Tap one to change its price.`);
      await Promise.all([products.reload(), cats.reload()]);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setAddingStarters(false);
    }
  };
  const runImport = async () => {
    try {
      const r = await api("/products/import", { body: { rows: importRows, branchId: branchId ?? undefined } });
      setImportResult(r);
      products.reload();
      cats.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const downloadTemplate = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: "text/csv" }));
    a.download = "AsensoPro-products-template.csv";
    a.click();
  };

  const catLabel = (id: string | null) => cats.data?.find((c) => c.id === id)?.name ?? "";
  const f = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  return (
    <div className="space-y-6">
      <PageHeader title={profile.nav.products} description={isFreelance ? "Your services, fixed-price packages, and hourly or monthly retainers." : "Changes reach every terminal at its next sync."} actions={canManage ? <><Button variant="secondary" onClick={() => (setImportOpen(true), setImportRows(null), setImportResult(null))}>Import from Excel / CSV</Button><Button onClick={() => open()}>Add {profile.terms.itemSingular.toLowerCase()}</Button></> : undefined} />
      <div className="grid gap-6 lg:grid-cols-4">
        <Card className="lg:col-span-3">
          <div className="mb-4 flex flex-wrap gap-3">
            <Input placeholder="Search name, SKU or barcode" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived</label>
          </div>
          {canManage && products.data && products.data.items.length === 0 && !q && !archived && (
            <div className="mb-4 rounded-lg border border-dashed border-emerald-300 bg-emerald-50 p-4 text-sm">
              <p className="font-medium text-emerald-900">No {profile.nav.products.toLowerCase()} yet.</p>
              <p className="mt-1 text-emerald-900/80">Start with typical {isFreelance ? "services and rates" : "items and prices"} for your kind of business, then edit them. Or import your list from Excel.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button onClick={addStarters} disabled={addingStarters}>{addingStarters ? "Adding…" : "Add sample items"}</Button>
                <Button variant="secondary" onClick={() => (setImportOpen(true), setImportRows(null), setImportResult(null))}>Import from Excel / CSV</Button>
              </div>
            </div>
          )}
          <Table
            rows={products.data?.items}
            onRowClick={canManage ? open : undefined}
            columns={[
              { key: "image_id", header: "", render: (r) => (r.image_id ? <img src={imageUrl(r.id, r.image_id)} alt="" className="h-10 w-10 rounded object-cover" loading="lazy" /> : <div className="h-10 w-10 rounded bg-stone-100" />) },
              { key: "name", header: "Name", render: (r) => <>{r.name} {r.option_count > 0 ? <Badge>{r.option_count} options</Badge> : null} {r.is_ingredient ? <Badge>ingredient</Badge> : null} {r.archived_at ? <Badge tone="bad">archived</Badge> : null}</> },
              { key: "category_id", header: "Category", render: (r) => catLabel(r.category_id) },
              { key: "sku", header: "SKU" },
              { key: "cost_price", header: "Cost", align: "right", render: (r) => peso(r.cost_price) },
              { key: "selling_price", header: "Price", align: "right", render: (r) => peso(r.selling_price) },
            ]}
          />
        </Card>
        <Card title="Categories">
          <ul className="mb-3 space-y-1 text-sm">{cats.data?.map((c) => <li key={c.id}>{c.name}</li>)}</ul>
          {canManage && <div className="flex gap-2"><Input value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="New category" /><Button variant="secondary" onClick={addCategory}>Add</Button></div>}
        </Card>
      </div>

      <Modal
        open={!!editing}
        title={editing?.id ? `Edit ${editing.name}` : `New ${profile.terms.itemSingular.toLowerCase()}`}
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
          <Field label={isFreelance ? "Rate or package price (₱)" : "Selling price (₱, VAT included if VAT-registered)"}><Input inputMode="decimal" value={form.selling_price} onChange={f("selling_price")} /></Field>
          <Field label={isFreelance ? "Direct cost / subcontractor (₱)" : "Cost (₱)"}><Input inputMode="decimal" value={form.cost_price} onChange={f("cost_price")} /></Field>
        </div>
        {!form.is_ingredient && (modules.includes("bulk_pricing") || tiers.length > 0) && (
          <fieldset className="space-y-2 rounded-2xl border border-stone-200 p-3">
            <legend className="px-1 text-sm font-semibold text-navy">Wholesale prices</legend>
            <p className="text-xs text-stone-500">A lower price per {form.unit || "unit"} when someone buys more. The tablets and Web POS apply it by themselves.</p>
            {tiers.map((t, i) => (
              <div key={i} className="flex items-end gap-2">
                <Field label={`From (${form.unit || "units"})`}><Input inputMode="decimal" value={t.min} onChange={(e) => setTiers(tiers.map((x, j) => (j === i ? { ...x, min: e.target.value } : x)))} /></Field>
                <Field label="Price each (₱)"><Input inputMode="decimal" value={t.price} onChange={(e) => setTiers(tiers.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} /></Field>
                <Button type="button" variant="ghost" onClick={() => setTiers(tiers.filter((_, j) => j !== i))} aria-label="Remove wholesale price">Remove</Button>
              </div>
            ))}
            {tiers.length < 5 && <Button type="button" variant="secondary" onClick={() => setTiers([...tiers, { min: "", price: "" }])}>Add wholesale price</Button>}
          </fieldset>
        )}
        {modules.includes("delivery_platforms") && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="GrabFood price (₱, optional)"><Input inputMode="decimal" value={form.grabfood} onChange={f("grabfood")} /></Field>
            <Field label="foodpanda price (₱, optional)"><Input inputMode="decimal" value={form.foodpanda} onChange={f("foodpanda")} /></Field>
          </div>
        )}
        <Field label="Category"><Select value={form.category_id} onChange={f("category_id")}><option value="">None</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <div className={`grid grid-cols-1 gap-3 ${isFreelance ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
          <Field label={isFreelance ? "Service code (optional)" : "SKU"}><Input value={form.sku} onChange={f("sku")} /></Field>
          {!isFreelance && <Field label="Barcode"><Input value={form.barcode} onChange={f("barcode")} /></Field>}
          <Field label="Unit" hint="Pick or type your own"><Input value={form.unit} onChange={f("unit")} list="unit-options" /><datalist id="unit-options">{units.map((u) => <option key={u} value={u} />)}</datalist></Field>
        </div>
        {form.track_stock && <Field label="Low-stock alert at"><Input type="number" step="any" value={form.min_stock} onChange={f("min_stock")} /></Field>}
        {editing?.id && form.track_stock && <PacksCard productId={editing.id as string} baseUnit={form.unit || "pc"} />}
        <div className="space-y-1 text-sm">
          {!isFreelance && <label className="flex items-center gap-2"><input type="checkbox" checked={form.track_stock} onChange={f("track_stock")} /> Track stock</label>}
          <label className="flex items-center gap-2"><input type="checkbox" checked={form.vat_exempt} onChange={f("vat_exempt")} /> VAT-exempt item</label>
          {modules.includes("recipes") && <label className="flex items-center gap-2"><input type="checkbox" checked={form.is_ingredient} onChange={f("is_ingredient")} /> Ingredient (hidden from POS, used in recipes)</label>}
          <label className="flex items-center gap-2"><input type="checkbox" checked={form.is_service} onChange={f("is_service")} /> {isFreelance ? "Service / retainer deliverable" : "Service (haircut, massage, consultation): can be booked and credited to staff"}</label>
        </div>
        {form.is_service && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Duration (minutes, optional)"><Input type="number" min={5} step={5} value={form.duration_min} onChange={f("duration_min")} /></Field>
            {!isFreelance && <Field label="Staff commission (%)"><Input type="number" min={0} max={100} step="any" value={form.commission_pct} onChange={f("commission_pct")} /></Field>}
          </div>
        )}
        {(profile.archetype === "health" || modules.includes("batches")) && (
          <details className="text-sm">
            <summary className="cursor-pointer text-stone-700">Pharmacy & batch expiry</summary>
            <div className="mt-2 space-y-1">
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.rx_required} onChange={f("rx_required")} /> Prescription required (cashier must enter the Rx reference)</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.track_batches} onChange={f("track_batches")} /> Track batches and expiry (sell earliest expiry first)</label>
              <Field label="Classification"><Input value={form.classification} onChange={f("classification")} placeholder="OTC, Rx, Dangerous drug" /></Field>
            </div>
          </details>
        )}
        <div className="border-t border-stone-200 pt-3">
          <div className="mb-2 text-sm font-medium">Photos</div>
          {!editing?.id ? (
            <p className="text-sm text-stone-500">Save the product first, then add photos.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {detail?.images?.map((im: any) => (
                <div key={im.id} className="relative">
                  <img src={imageUrl(editing.id, im.id)} alt="" className="h-20 w-20 rounded object-cover" />
                  <button className="absolute right-0 top-0 rounded bg-white/90 px-1 text-xs" onClick={() => removePhoto(im.id)} aria-label="Remove photo">✕</button>
                </div>
              ))}
              <label className="flex h-20 w-20 cursor-pointer items-center justify-center rounded border border-dashed border-stone-300 text-xs text-stone-500">
                {uploading ? "Uploading…" : "+ Photo"}
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => addPhoto(e.target.files?.[0])} />
              </label>
            </div>
          )}
        </div>
        <div className="border-t border-stone-200 pt-3">
          <div className="mb-2 text-sm font-medium">Sizes, sugar level, add-ons</div>
          <p className="mb-2 text-xs text-stone-500">The cashier picks these when ringing up the item. Prices here are added to the selling price.</p>
          {(modules.includes("combos") || modules.includes("recipes") || recipe.length > 0) && !form.is_ingredient && (
            <fieldset className="space-y-2 rounded-2xl border border-stone-200 p-3">
              <legend className="px-1 text-sm font-semibold text-navy">{modules.includes("combos") ? "What's in this combo or recipe" : "Recipe"}</legend>
              <p className="text-xs text-stone-500">{modules.includes("combos") ? "For a meal or bundle, add the items that come with it (1 Fried chicken, 1 Rice, 1 Iced tea). " : ""}Selling this takes each item out of stock.</p>
              {recipe.map((r, i) => (
                <div key={i} className="flex items-end gap-2">
                  <Field label="Item"><Select value={r.ingredient_id} onChange={(e) => { setRecipe(recipe.map((x, j) => (j === i ? { ...x, ingredient_id: e.target.value } : x))); setRecipeDirty(true); }}><option value="">Choose…</option>{(products.data?.items ?? []).filter((x) => x.id !== editing?.id).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.unit})</option>)}</Select></Field>
                  <Field label="How many"><Input inputMode="decimal" value={r.quantity} onChange={(e) => { setRecipe(recipe.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x))); setRecipeDirty(true); }} className="w-24" /></Field>
                  <Button type="button" variant="ghost" onClick={() => { setRecipe(recipe.filter((_, j) => j !== i)); setRecipeDirty(true); }}>Remove</Button>
                </div>
              ))}
              <Button type="button" variant="secondary" onClick={() => { setRecipe([...recipe, { ingredient_id: "", quantity: "1" }]); setRecipeDirty(true); }}>Add an item</Button>
            </fieldset>
          )}
          <OptionsEditor variants={variants} modifiers={modifiers} ingredients={ingredients as { id: string; name: string; unit: string }[]} onChange={(v, m) => (setVariants(v), setModifiers(m), setOptionsDirty(true))} />
        </div>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={importOpen} title="Import products" onClose={() => setImportOpen(false)} footer={importRows && !importResult ? <Button onClick={runImport} disabled={!importRows.length}>Import {importRows.length} rows</Button> : undefined}>
        {!importRows && (
          <>
            <p className="text-sm">Save your list from Excel or Google Sheets as CSV, then choose it here. Products with a matching SKU or barcode are updated; the rest are added. Columns are matched by name (Product, SKU, Barcode, Category, Price/SRP, Cost/Puhunan, Unit, Stock/Qty).</p>
            <Button variant="secondary" onClick={downloadTemplate}>Download a sample file</Button>
            <input type="file" accept=".csv,text/csv" onChange={(e) => readCsv(e.target.files?.[0])} />
            {!branchId && <p className="text-xs text-amber-800">To also load opening stock, pick a branch in the top bar first.</p>}
          </>
        )}
        {importRows && !importResult && importInfo && (
          <>
            <p className="text-sm">Columns found: {Object.entries(importInfo.columns).map(([f, h]) => `${h} → ${f}`).join(", ")}{importInfo.unknown.length > 0 && <> · Ignored: {importInfo.unknown.join(", ")}</>}</p>
            <Table rows={importRows.slice(0, 10).map((r, i) => ({ id: String(i), ...r }))} columns={[{ key: "name", header: "Name" }, { key: "sku", header: "SKU" }, { key: "category", header: "Category" }, { key: "selling_price", header: "Price", align: "right", render: (r) => peso(r.selling_price) }, { key: "opening_stock", header: "Stock", align: "right" }]} />
            {importRows.length > 10 && <p className="text-xs text-stone-500">…and {importRows.length - 10} more</p>}
          </>
        )}
        {importResult && (
          <>
            <p className="text-sm">Added {importResult.created}, updated {importResult.updated}, stock loaded for {importResult.stocked}.</p>
            {importResult.errors.length > 0 && (
              <div className="text-sm text-red-800">
                {importResult.errors.length} row(s) skipped:
                <ul className="list-disc pl-5">{importResult.errors.slice(0, 20).map((e: any) => <li key={e.row}>Row {e.row + 1}: {e.message}</li>)}</ul>
              </div>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}
