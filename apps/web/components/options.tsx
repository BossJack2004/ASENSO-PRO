/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useMemo, useState } from "react";
import { peso, toCentavos } from "@/lib/format";
import { Button, ErrorText, Input, Modal } from "./ui";

export interface Variant {
  id?: string;
  name: string;
  price_delta: number;
}
export interface Modifier {
  id?: string;
  group_name: string;
  name: string;
  price_delta: number;
  ingredient_id?: string | null;
  ingredient_qty?: number | null;
  min_select: number;
  max_select: number;
}

/** Groups share one min/max; the first row of a group holds it. */
export function groupModifiers(mods: Modifier[]) {
  const groups = new Map<string, { name: string; min: number; max: number; options: Modifier[] }>();
  for (const m of mods) {
    const g = groups.get(m.group_name) ?? { name: m.group_name, min: m.min_select, max: m.max_select, options: [] };
    g.options.push(m);
    groups.set(m.group_name, g);
  }
  return [...groups.values()];
}

/** Ready-made option sets so a café owner does not start from a blank form. */
export const PRESETS: { label: string; variants?: Variant[]; modifiers?: Modifier[] }[] = [
  { label: "Sizes: Regular / Large", variants: [{ name: "Regular", price_delta: 0 }, { name: "Large", price_delta: 2000 }] },
  { label: "Sugar level", modifiers: ["0%", "25%", "50%", "75%", "100%"].map((n) => ({ group_name: "Sugar", name: n, price_delta: 0, min_select: 1, max_select: 1 })) },
  { label: "Ice level", modifiers: ["No ice", "Less ice", "Regular ice"].map((n) => ({ group_name: "Ice", name: n, price_delta: 0, min_select: 1, max_select: 1 })) },
  { label: "Add-ons (pick up to 3)", modifiers: [{ group_name: "Add-ons", name: "Pearls", price_delta: 1500, min_select: 0, max_select: 3 }, { group_name: "Add-ons", name: "Nata", price_delta: 1500, min_select: 0, max_select: 3 }, { group_name: "Add-ons", name: "Cream cheese", price_delta: 2500, min_select: 0, max_select: 3 }] },
  { label: "Rice: plain / garlic / extra", modifiers: [{ group_name: "Rice", name: "Plain rice", price_delta: 0, min_select: 1, max_select: 1 }, { group_name: "Rice", name: "Garlic rice", price_delta: 1000, min_select: 1, max_select: 1 }, { group_name: "Rice", name: "Extra rice", price_delta: 2000, min_select: 1, max_select: 1 }] },
];

/** Editor used in the product form. Edits a local copy; the caller saves it with PUT /products/:id/options. */
export function OptionsEditor({ variants, modifiers, onChange, ingredients }: { variants: Variant[]; modifiers: Modifier[]; onChange: (v: Variant[], m: Modifier[]) => void; ingredients: { id: string; name: string; unit: string }[] }) {
  const groups = groupModifiers(modifiers);
  const setGroup = (name: string, patch: Partial<{ min: number; max: number }>) => onChange(variants, modifiers.map((m) => (m.group_name === name ? { ...m, min_select: patch.min ?? m.min_select, max_select: patch.max ?? m.max_select } : m)));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <Button key={p.label} variant="secondary" onClick={() => onChange([...variants, ...(p.variants ?? []).filter((x) => !variants.some((y) => y.name === x.name))], [...modifiers, ...(p.modifiers ?? []).filter((x) => !modifiers.some((y) => y.group_name === x.group_name && y.name === x.name))])}>
            + {p.label}
          </Button>
        ))}
      </div>

      <div>
        <div className="mb-1 text-sm font-medium">Sizes / variants</div>
        {variants.map((x, i) => (
          <div key={i} className="mb-1 grid grid-cols-[1fr_8rem_2rem] gap-2">
            <Input value={x.name} onChange={(e) => onChange(variants.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)), modifiers)} />
            <Input inputMode="decimal" placeholder="+₱" defaultValue={(x.price_delta / 100).toFixed(2)} onBlur={(e) => onChange(variants.map((y, j) => (j === i ? { ...y, price_delta: toCentavos(e.target.value) ?? 0 } : y)), modifiers)} />
            <button aria-label="Remove" onClick={() => onChange(variants.filter((_, j) => j !== i), modifiers)}>✕</button>
          </div>
        ))}
        <Button variant="ghost" onClick={() => onChange([...variants, { name: "", price_delta: 0 }], modifiers)}>+ Size</Button>
      </div>

      {groups.map((g) => (
        <div key={g.name} className="rounded border border-stone-200 p-2">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            <b>{g.name}</b>
            <span>pick at least</span>
            <Input className="w-14" type="number" min={0} value={g.min} onChange={(e) => setGroup(g.name, { min: Number(e.target.value) })} />
            <span>up to</span>
            <Input className="w-14" type="number" min={1} value={g.max} onChange={(e) => setGroup(g.name, { max: Number(e.target.value) })} />
          </div>
          {g.options.map((m) => {
            const idx = modifiers.indexOf(m);
            const upd = (patch: Partial<Modifier>) => onChange(variants, modifiers.map((y, j) => (j === idx ? { ...y, ...patch } : y)));
            return (
              <div key={idx} className="mb-1 grid grid-cols-[1fr_6rem_1fr_5rem_2rem] gap-2">
                <Input value={m.name} onChange={(e) => upd({ name: e.target.value })} />
                <Input inputMode="decimal" placeholder="+₱" defaultValue={(m.price_delta / 100).toFixed(2)} onBlur={(e) => upd({ price_delta: toCentavos(e.target.value) ?? 0 })} />
                <select className="rounded-md border border-stone-300 px-2 text-sm" value={m.ingredient_id ?? ""} onChange={(e) => upd({ ingredient_id: e.target.value || null })} title="Ingredient used when this option is chosen">
                  <option value="">No stock used</option>
                  {ingredients.map((i) => <option key={i.id} value={i.id}>uses {i.name}</option>)}
                </select>
                <Input type="number" step="any" placeholder="qty" value={m.ingredient_qty ?? ""} disabled={!m.ingredient_id} onChange={(e) => upd({ ingredient_qty: e.target.value ? Number(e.target.value) : null })} />
                <button aria-label="Remove" onClick={() => onChange(variants, modifiers.filter((_, j) => j !== idx))}>✕</button>
              </div>
            );
          })}
          <Button variant="ghost" onClick={() => onChange(variants, [...modifiers, { group_name: g.name, name: "", price_delta: 0, min_select: g.min, max_select: g.max }])}>+ Option</Button>
        </div>
      ))}
      <Button variant="ghost" onClick={() => { const name = prompt("Group name (e.g. Sugar, Add-ons, Sauce)"); if (name) onChange(variants, [...modifiers, { group_name: name, name: "", price_delta: 0, min_select: 0, max_select: 1 }]); }}>+ Option group</Button>
    </div>
  );
}

export interface Picked {
  variant?: Variant & { id: string };
  modifiers: (Modifier & { id: string })[];
  unitPrice: number;
  label: string;
}

/** Shown at checkout when a product has sizes or add-ons. Enforces each group's min/max. */
export function OptionPicker({ product, variants, modifiers, onPick, onClose }: { product: { name: string; selling_price: number }; variants: (Variant & { id: string })[]; modifiers: (Modifier & { id: string })[]; onPick: (p: Picked) => void; onClose: () => void }) {
  const [variant, setVariant] = useState(variants[0]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const groups = useMemo(() => groupModifiers(modifiers), [modifiers]);
  const problems = groups.filter((g) => {
    const n = g.options.filter((o) => chosen.has(o.id!)).length;
    return n < g.min || n > g.max;
  });
  const mods = modifiers.filter((m) => chosen.has(m.id));
  const unitPrice = product.selling_price + (variant?.price_delta ?? 0);
  const total = unitPrice + mods.reduce((a, m) => a + m.price_delta, 0);

  const toggle = (g: ReturnType<typeof groupModifiers>[number], id: string) => {
    const n = new Set(chosen);
    if (n.has(id)) n.delete(id);
    else {
      // Single-choice groups behave like radio buttons.
      if (g.max === 1) g.options.forEach((o) => n.delete(o.id!));
      else if (g.options.filter((o) => n.has(o.id!)).length >= g.max) return;
      n.add(id);
    }
    setChosen(n);
  };

  return (
    <Modal open title={product.name} onClose={onClose} footer={<Button disabled={problems.length > 0} onClick={() => onPick({ variant, modifiers: mods, unitPrice, label: [variant?.name, ...mods.map((m) => m.name)].filter(Boolean).join(", ") })}>Add {peso(total)}</Button>}>
      {variants.length > 0 && (
        <div>
          <div className="mb-1 text-sm font-medium">Size</div>
          <div className="flex flex-wrap gap-2">{variants.map((v) => <Button key={v.id} variant={variant?.id === v.id ? "primary" : "secondary"} onClick={() => setVariant(v)}>{v.name}{v.price_delta ? ` +${peso(v.price_delta)}` : ""}</Button>)}</div>
        </div>
      )}
      {groups.map((g) => (
        <div key={g.name}>
          <div className="mb-1 text-sm font-medium">{g.name} <span className="font-normal text-stone-500">{g.min > 0 ? `pick ${g.min === g.max ? g.min : `${g.min}–${g.max}`}` : `optional, up to ${g.max}`}</span></div>
          <div className="flex flex-wrap gap-2">{g.options.map((o) => <Button key={o.id} variant={chosen.has(o.id!) ? "primary" : "secondary"} onClick={() => toggle(g, o.id!)}>{o.name}{o.price_delta ? ` +${peso(o.price_delta)}` : ""}</Button>)}</div>
        </div>
      ))}
      {problems.length > 0 && <ErrorText>Choose {problems.map((g) => g.name).join(", ")}</ErrorText>}
    </Modal>
  );
}
