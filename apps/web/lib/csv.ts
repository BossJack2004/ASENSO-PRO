/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Small CSV reader for product imports: quoted fields, commas and line
 * breaks inside quotes, CRLF, and a UTF-8 BOM from Excel.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

/** Header names people actually use in their spreadsheets, mapped to import fields. */
const ALIASES: Record<string, string[]> = {
  name: ["name", "product", "product name", "item", "item name", "description", "pangalan"],
  sku: ["sku", "code", "item code", "product code"],
  barcode: ["barcode", "upc", "ean"],
  category: ["category", "kategorya", "group"],
  selling_price: ["price", "selling price", "srp", "retail price", "presyo"],
  cost_price: ["cost", "cost price", "puhunan", "unit cost"],
  unit: ["unit", "uom"],
  min_stock: ["min stock", "minimum", "reorder level", "low stock"],
  opening_stock: ["stock", "qty", "quantity", "on hand", "opening stock", "beginning", "bilang"],
};

export interface ImportRow {
  name?: string;
  sku?: string;
  barcode?: string;
  category?: string;
  selling_price?: number;
  cost_price?: number;
  unit?: string;
  min_stock?: number;
  opening_stock?: number;
}

const pesos = (v: string) => {
  const n = Number(v.replace(/[₱,\s]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : undefined;
};
const num = (v: string) => {
  const n = Number(v.replace(/[,\s]/g, ""));
  return Number.isFinite(n) ? n : undefined;
};

export function csvToRows(text: string): { rows: ImportRow[]; columns: Record<string, string>; unknown: string[] } {
  const [header, ...body] = parseCsv(text);
  if (!header) return { rows: [], columns: {}, unknown: [] };
  const map: Record<number, string> = {};
  const columns: Record<string, string> = {};
  const unknown: string[] = [];
  header.forEach((h, i) => {
    const key = h.trim().toLowerCase();
    const field = Object.entries(ALIASES).find(([, names]) => names.includes(key))?.[0];
    if (field && !Object.values(map).includes(field)) {
      map[i] = field;
      columns[field] = h.trim();
    } else if (key) unknown.push(h.trim());
  });
  const rows = body.map((cells) => {
    const r: ImportRow = {};
    cells.forEach((cell, i) => {
      const f = map[i];
      const v = cell.trim();
      if (!f || v === "") return;
      if (f === "selling_price" || f === "cost_price") r[f] = pesos(v);
      else if (f === "min_stock" || f === "opening_stock") r[f] = num(v);
      else (r as Record<string, string>)[f] = v;
    });
    return r;
  });
  return { rows, columns, unknown };
}

export const CSV_TEMPLATE = "name,sku,barcode,category,price,cost,unit,stock,min stock\nLucky Me Pancit Canton,LM-PC,4800016644,Noodles,18.00,14.00,pc,48,10\nCoke 1.5L,COKE15,,Drinks,75.00,62.00,pc,24,6\nRice (per kg),RICE-KG,,Rice,54.00,48.00,kg,50,10\n";
