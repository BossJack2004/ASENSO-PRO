/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Kinds of business an owner can pick at sign-up. Each one maps to one of
 * the nine base types the database and reports group by, and turns on a
 * starting set of modules. "custom" lets the owner type their own label.
 */
export type BaseBusinessType = "grocery" | "cafe" | "restaurant" | "retail" | "fast_food" | "salon" | "hotel" | "pharmacy" | "other";

export interface Industry {
  id: string;
  label: string;
  group: "Markets" | "Stores" | "Food and drinks" | "Services" | "Health" | "Stay" | "Other";
  base: BaseBusinessType;
  modules: string[];
  /** One line shown under the choice at sign-up. */
  note: string;
  /** Units most products are sold in, offered first in the product form. */
  units: string[];
}

export const INDUSTRIES: Industry[] = [
  { id: "wet_market_meat", label: "Meat stall (pork, chicken, beef)", group: "Markets", base: "grocery", modules: ["credit", "bulk_pricing", "daily_prices"], note: "Sell by the kilo, today's prices, suki on credit", units: ["kg", "g", "pc", "tray"] },
  { id: "wet_market_fish", label: "Fish and seafood stall", group: "Markets", base: "grocery", modules: ["credit", "bulk_pricing", "daily_prices"], note: "Kilo prices that change each morning, suki on credit", units: ["kg", "g", "pc", "tray", "tub"] },
  { id: "wet_market_produce", label: "Vegetables and fruits stall", group: "Markets", base: "grocery", modules: ["credit", "bulk_pricing", "daily_prices"], note: "Kilo, bundle or piece; wholesale to carinderias", units: ["kg", "bundle", "pc", "tali", "sack"] },
  { id: "rice_dealer", label: "Bigasan, rice and grains", group: "Markets", base: "grocery", modules: ["credit", "bulk_pricing", "purchasing", "daily_prices", "delivery"], note: "Kilo, ganta or sack; supplier orders; deliveries", units: ["kg", "sack", "ganta", "cup"] },
  { id: "eggs_poultry", label: "Eggs and poultry supply", group: "Markets", base: "grocery", modules: ["credit", "bulk_pricing", "daily_prices", "delivery"], note: "Trays by size, daily prices, delivery to stores", units: ["tray", "dozen", "pc", "kg"] },
  { id: "market_dry_goods", label: "Dry goods and grocery stall", group: "Markets", base: "grocery", modules: ["credit", "barcode", "bulk_pricing", "purchasing"], note: "Retail and wholesale, suki on credit", units: ["pc", "pack", "box", "kg", "dozen"] },
  { id: "grocery", label: "Grocery, sari-sari or minimart", group: "Stores", base: "grocery", modules: ["barcode", "bulk_pricing", "purchasing", "credit"], note: "Barcodes, stock alerts, quick checkout, palista", units: ["pc", "pack", "kg", "box"] },
  { id: "retail", label: "Retail shop or boutique", group: "Stores", base: "retail", modules: ["barcode", "variants", "transfers"], note: "Sizes and colors, stock per branch", units: ["pc", "pair", "set"] },
  { id: "construction_supply", label: "Hardware and construction supply", group: "Stores", base: "retail", modules: ["quotations", "barcode", "bulk_pricing", "purchasing", "transfers", "delivery", "credit"], note: "Sell by piece, bag, meter or kilo; supplier orders; deliveries", units: ["pc", "bag", "m", "kg", "ft", "sheet", "box", "liter", "cu.m"] },
  { id: "auto_parts", label: "Auto parts and motor shop", group: "Stores", base: "retail", modules: ["quotations", "barcode", "purchasing", "variants"], note: "Part numbers, labor as a service, supplier orders", units: ["pc", "set", "liter"] },
  { id: "electronics", label: "Gadgets, phones and electronics", group: "Stores", base: "retail", modules: ["quotations", "barcode", "variants", "transfers"], note: "Models and colors, stock per branch", units: ["pc", "set"] },
  { id: "agrivet", label: "Agrivet, feeds and farm supply", group: "Stores", base: "retail", modules: ["barcode", "bulk_pricing", "purchasing", "batches", "expiry"], note: "Sacks and kilos, batches with expiry", units: ["sack", "kg", "pc", "bottle"] },
  { id: "school_supplies", label: "School supplies and printing", group: "Stores", base: "retail", modules: ["quotations", "job_orders", "barcode", "variants"], note: "Supplies plus printing and photocopy as services", units: ["pc", "ream", "page", "set"] },
  { id: "lpg_dealer", label: "LPG and gas dealer", group: "Stores", base: "retail", modules: ["container_deposits", "credit", "delivery", "purchasing"], note: "Tank refills and swaps, deliveries, empty tanks on loan", units: ["tank", "pc"] },
  { id: "ukay_ukay", label: "Ukay-ukay and thrift", group: "Stores", base: "retail", modules: ["variants", "daily_prices"], note: "Bale costs, piece prices, quick markdowns", units: ["pc", "bale", "kg"] },
  { id: "water_refilling", label: "Water refilling station", group: "Stores", base: "retail", modules: ["container_deposits", "delivery", "credit"], note: "Gallons, refills and deliveries", units: ["gallon", "container", "liter"] },
  { id: "cafe", label: "Cafe, coffee or milk tea", group: "Food and drinks", base: "cafe", modules: ["digital_menu", "variants", "modifiers", "recipes", "order_queue", "kitchen_tickets"], note: "Add-ons, pickup numbers, kitchen tickets", units: ["cup", "pc"] },
  { id: "restaurant", label: "Restaurant", group: "Food and drinks", base: "restaurant", modules: ["digital_menu", "tables", "kitchen_tickets", "modifiers", "split_bill"], note: "Tables, kitchen screen, split bills", units: ["order", "pc", "plate"] },
  { id: "carinderia", label: "Carinderia or canteen", group: "Food and drinks", base: "restaurant", modules: ["digital_menu", "kitchen_tickets", "order_queue"], note: "Fast ordering, order numbers", units: ["order", "cup", "pc"] },
  { id: "fast_food", label: "Fast food", group: "Food and drinks", base: "fast_food", modules: ["digital_menu", "combos", "kitchen_tickets", "pickup_numbers"], note: "Order queue and pickup numbers", units: ["order", "pc"] },
  { id: "food_kiosk", label: "Food cart or kiosk", group: "Food and drinks", base: "fast_food", modules: ["digital_menu", "modifiers", "order_queue"], note: "One counter, quick orders", units: ["order", "cup", "pc"] },
  { id: "bakery", label: "Bakery or pastry shop", group: "Food and drinks", base: "cafe", modules: ["variants", "recipes", "barcode"], note: "Recipes, daily batches, wholesale prices", units: ["pc", "box", "dozen"] },
  { id: "bar", label: "Bar or grill", group: "Food and drinks", base: "restaurant", modules: ["digital_menu", "tables", "kitchen_tickets", "split_bill"], note: "Tabs per table, split bills", units: ["bottle", "glass", "bucket", "order"] },
  { id: "catering", label: "Catering and food packs", group: "Food and drinks", base: "restaurant", modules: ["quotations", "event_bookings", "recipes", "appointments", "credit"], note: "Event bookings with deposits, packs per head, recipes", units: ["pax", "pack", "tray", "event"] },
  { id: "salon", label: "Salon or barbershop", group: "Services", base: "salon", modules: ["appointments"], note: "Appointments and staff commissions", units: ["service", "pc"] },
  { id: "spa", label: "Spa, massage or wellness", group: "Services", base: "salon", modules: ["appointments"], note: "Bookings by therapist and room", units: ["session", "service"] },
  { id: "laundry", label: "Laundry shop", group: "Services", base: "other", modules: ["job_orders", "appointments"], note: "Loads and kilos, pick-up dates", units: ["load", "kg", "pc"] },
  { id: "repair_shop", label: "Repair and service shop", group: "Services", base: "other", modules: ["quotations", "job_orders", "appointments"], note: "Job orders, parts and labor", units: ["job", "pc", "hour"] },
  { id: "gym", label: "Gym, fitness or dance studio", group: "Services", base: "salon", modules: ["memberships", "appointments", "credit"], note: "Day passes, monthly members, classes", units: ["session", "month", "pc"] },
  { id: "pharmacy", label: "Pharmacy or drugstore", group: "Health", base: "pharmacy", modules: ["batches", "expiry"], note: "Batches, expiry dates, Rx capture", units: ["pc", "box", "bottle", "strip"] },
  { id: "clinic", label: "Clinic, dental or vet", group: "Health", base: "salon", modules: ["appointments", "batches", "expiry"], note: "Appointments, medicines with expiry", units: ["consultation", "service", "pc"] },
  { id: "hotel", label: "Hotel or inn", group: "Stay", base: "hotel", modules: ["event_bookings", "rooms"], note: "Rooms, check-in, folio", units: ["night", "pc"] },
  { id: "resort", label: "Resort or private pool", group: "Stay", base: "hotel", modules: ["digital_menu", "event_bookings", "rooms", "tables", "kitchen_tickets"], note: "Rooms and cottages, restaurant tabs", units: ["night", "day", "pc"] },
  { id: "custom", label: "Something else", group: "Other", base: "other", modules: [], note: "Type your kind of business and add modules later", units: ["pc", "service"] },
];

export const INDUSTRY_BY_ID = Object.fromEntries(INDUSTRIES.map((i) => [i.id, i])) as Record<string, Industry>;

/** What to show for a business: the custom label, the industry label, or the base type. */
export function industryLabel(industry: string | null | undefined, custom: string | null | undefined, base?: string | null): string {
  if (industry === "custom" && custom) return custom;
  if (industry && INDUSTRY_BY_ID[industry]) return INDUSTRY_BY_ID[industry].label;
  return (base ?? "other").replace(/_/g, " ");
}
