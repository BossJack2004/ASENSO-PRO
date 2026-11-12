/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Kinds of business an owner or freelancer can pick at sign-up. Each one maps
 * to one of the nine base types the database and reports group by, switches on
 * the right starting modules, and sets the workspace vocabulary so every screen
 * uses words that fit that business.
 */
export type BaseBusinessType = "grocery" | "cafe" | "restaurant" | "retail" | "fast_food" | "salon" | "hotel" | "pharmacy" | "other";

export const INDUSTRY_GROUPS = ["Markets", "Stores", "Food and drinks", "Services", "Freelancers", "Health", "Stay", "Other"] as const;
export type IndustryGroup = (typeof INDUSTRY_GROUPS)[number];

export interface Industry {
  id: string;
  label: string;
  group: IndustryGroup;
  base: BaseBusinessType;
  modules: string[];
  /** One line shown under the choice at sign-up. */
  note: string;
  /** Units most items or services are sold in, offered first in the catalog form. */
  units: string[];
}

export const INDUSTRIES: Industry[] = [
  // Markets
  { id: "wet_market_meat", label: "Meat stall (pork, chicken, beef)", group: "Markets", base: "grocery", modules: ["credit", "bulk_pricing", "daily_prices", "delivery"], note: "Sell by kilo or peso amount, morning prices, suki palista", units: ["kg", "g", "pc", "tray"] },
  { id: "wet_market_fish", label: "Fish and seafood stall", group: "Markets", base: "grocery", modules: ["credit", "bulk_pricing", "daily_prices", "delivery"], note: "Morning catch kilo prices, wholesale & suki palista", units: ["kg", "g", "pc", "tray", "tub"] },
  { id: "wet_market_produce", label: "Vegetables and fruits stall", group: "Markets", base: "grocery", modules: ["credit", "bulk_pricing", "daily_prices", "delivery"], note: "Kilo, bundle or tali; wholesale to carinderias", units: ["kg", "bundle", "pc", "tali", "sack"] },
  { id: "rice_dealer", label: "Bigasan, rice and grains", group: "Markets", base: "grocery", modules: ["credit", "bulk_pricing", "purchasing", "daily_prices", "delivery"], note: "Kilo, ganta or sack; mill orders; deliveries & palista", units: ["kg", "sack", "ganta", "cup"] },
  { id: "eggs_poultry", label: "Eggs and poultry supply", group: "Markets", base: "grocery", modules: ["credit", "bulk_pricing", "purchasing", "daily_prices", "delivery", "batches", "expiry"], note: "Trays by size, daily prices, batch freshness & deliveries", units: ["tray", "dozen", "pc", "kg"] },
  { id: "market_dry_goods", label: "Dry goods and grocery stall", group: "Markets", base: "grocery", modules: ["credit", "barcode", "bulk_pricing", "purchasing", "expiry"], note: "Retail and wholesale packs, expiry alerts & suki palista", units: ["pc", "pack", "box", "kg", "dozen"] },

  // Stores
  { id: "grocery", label: "Grocery, sari-sari or minimart", group: "Stores", base: "grocery", modules: ["barcode", "bulk_pricing", "purchasing", "credit", "expiry"], note: "Barcodes, expiry alerts, supplier orders & suki palista", units: ["pc", "pack", "kg", "box", "bottle"] },
  { id: "retail", label: "Retail shop or boutique", group: "Stores", base: "retail", modules: ["barcode", "variants", "purchasing", "transfers"], note: "Sizes and colors, supplier orders & stock per branch", units: ["pc", "pair", "set"] },
  { id: "construction_supply", label: "Hardware and construction supply", group: "Stores", base: "retail", modules: ["quotations", "barcode", "bulk_pricing", "purchasing", "transfers", "delivery", "credit"], note: "Contractor quotes, sell by piece/bag/meter, deliveries & charge accounts", units: ["pc", "bag", "m", "kg", "ft", "sheet", "box", "liter", "cu.m"] },
  { id: "auto_parts", label: "Auto parts and motor shop", group: "Stores", base: "retail", modules: ["quotations", "job_orders", "barcode", "purchasing", "variants", "credit"], note: "Part numbers, service bay tickets, estimates & supplier orders", units: ["pc", "set", "liter", "job"] },
  { id: "electronics", label: "Gadgets, phones and electronics", group: "Stores", base: "retail", modules: ["quotations", "job_orders", "barcode", "variants", "purchasing", "transfers"], note: "Models & colors, formal quotes, warranty/repair tickets & branch stock", units: ["pc", "set", "unit"] },
  { id: "agrivet", label: "Agrivet, feeds and farm supply", group: "Stores", base: "retail", modules: ["barcode", "bulk_pricing", "purchasing", "batches", "expiry", "credit", "delivery"], note: "Sacks & kilos, vaccine/feed expiry, grower credit & delivery", units: ["sack", "kg", "pc", "bottle", "vial"] },
  { id: "school_supplies", label: "School supplies and printing", group: "Stores", base: "retail", modules: ["quotations", "job_orders", "barcode", "variants", "bulk_pricing", "purchasing"], note: "Supplies, bulk ream pricing, plus print & binding job tickets", units: ["pc", "ream", "page", "set", "sqft"] },
  { id: "lpg_dealer", label: "LPG and gas dealer", group: "Stores", base: "retail", modules: ["container_deposits", "credit", "delivery", "purchasing", "barcode"], note: "Tank swaps & refills, empty tanks on loan, deliveries & suki credit", units: ["tank", "pc", "kg"] },
  { id: "ukay_ukay", label: "Ukay-ukay and thrift", group: "Stores", base: "retail", modules: ["variants", "daily_prices", "bulk_pricing", "barcode"], note: "Bale costs, new-arrival vs markdown prices & bundle deals", units: ["pc", "bale", "bundle", "kg"] },
  { id: "water_refilling", label: "Water refilling station", group: "Stores", base: "retail", modules: ["container_deposits", "delivery", "credit", "bulk_pricing"], note: "Slim & round gallons, container loans, route deliveries & suki accounts", units: ["gallon", "container", "liter", "bottle"] },

  // Food and drinks
  { id: "cafe", label: "Cafe, coffee or milk tea", group: "Food and drinks", base: "cafe", modules: ["digital_menu", "tables", "variants", "modifiers", "recipes", "order_queue", "kitchen_tickets", "pickup_numbers", "split_bill"], note: "Cup sizes, sinkers/sugar levels, floor tables, recipes, barista queue & pickup numbers", units: ["cup", "pc", "box"] },
  { id: "restaurant", label: "Restaurant", group: "Food and drinks", base: "restaurant", modules: ["digital_menu", "tables", "kitchen_tickets", "modifiers", "variants", "recipes", "split_bill", "event_bookings"], note: "Floor & table map, kitchen screen, recipes, split bills & group bookings", units: ["order", "plate", "platter", "pc"] },
  { id: "carinderia", label: "Carinderia or canteen", group: "Food and drinks", base: "restaurant", modules: ["digital_menu", "combos", "modifiers", "kitchen_tickets", "order_queue", "daily_prices", "credit"], note: "Daily ulam lineup, rice-meal combos, order queue & canteen palista", units: ["order", "plate", "cup", "pc"] },
  { id: "fast_food", label: "Fast food", group: "Food and drinks", base: "fast_food", modules: ["digital_menu", "combos", "variants", "modifiers", "recipes", "kitchen_tickets", "order_queue", "pickup_numbers"], note: "Value meals, upsizes, kitchen assembly & pickup display", units: ["meal", "order", "pc", "cup"] },
  { id: "food_kiosk", label: "Food cart or kiosk", group: "Food and drinks", base: "fast_food", modules: ["digital_menu", "variants", "modifiers", "combos", "recipes", "order_queue", "pickup_numbers"], note: "Quick counter orders, flavors/add-ons, cup & ingredient count", units: ["order", "cup", "pc", "box"] },
  { id: "bakery", label: "Bakery or pastry shop", group: "Food and drinks", base: "cafe", modules: ["variants", "modifiers", "recipes", "barcode", "batches", "expiry", "event_bookings", "bulk_pricing"], note: "Flour/butter recipes, bake batches & shelf life, custom cake orders", units: ["pc", "box", "dozen", "pack", "cake"] },
  { id: "bar", label: "Bar, pub or restobar", group: "Food and drinks", base: "restaurant", modules: ["digital_menu", "tables", "kitchen_tickets", "modifiers", "combos", "recipes", "split_bill", "event_bookings"], note: "Open tabs per table, bucket promos, shot recipes & split bills", units: ["bottle", "glass", "bucket", "shot", "order"] },
  { id: "catering", label: "Catering and food packs", group: "Food and drinks", base: "restaurant", modules: ["quotations", "event_bookings", "recipes", "modifiers", "purchasing", "delivery", "credit"], note: "Per-head proposals, event calendar with down payments & food costing", units: ["pax", "pack", "tray", "event"] },

  // Services
  { id: "salon", label: "Salon or barbershop", group: "Services", base: "salon", modules: ["appointments", "variants", "modifiers", "memberships", "barcode"], note: "Stylist calendar, hair-length pricing, commissions & VIP cards", units: ["service", "session", "pc"] },
  { id: "spa", label: "Spa, massage or wellness", group: "Services", base: "salon", modules: ["appointments", "variants", "modifiers", "memberships"], note: "Therapist bookings, 60/90-min durations, add-ons & session passes", units: ["session", "service", "hour", "pc"] },
  { id: "laundry", label: "Laundry shop", group: "Services", base: "other", modules: ["job_orders", "modifiers", "delivery", "credit"], note: "Wash/dry/fold loads, QR claim stubs, ready SMS, pickup & delivery", units: ["load", "kg", "pc", "bag"] },
  { id: "repair_shop", label: "Repair and service shop", group: "Services", base: "other", modules: ["quotations", "job_orders", "appointments", "barcode", "variants", "purchasing"], note: "Diagnostic quotes, QR repair claim stubs, spare parts & labor", units: ["job", "service", "pc", "hour"] },
  { id: "gym", label: "Gym, fitness or dance studio", group: "Services", base: "salon", modules: ["memberships", "appointments", "variants", "barcode", "credit"], note: "Monthly & session QR passes, front-desk check-in, classes & shakes", units: ["session", "month", "pass", "pc"] },

  // Freelancers & solo professionals
  { id: "freelance_tech", label: "Web, software & IT freelancer", group: "Freelancers", base: "other", modules: ["quotations", "job_orders", "memberships", "credit"], note: "Client proposals, project milestones, monthly retainers, invoices & 8% BIR tax", units: ["project", "milestone", "hour", "month", "day"] },
  { id: "freelance_creative", label: "Designer, video editor, writer & creator", group: "Freelancers", base: "other", modules: ["quotations", "job_orders", "memberships", "credit"], note: "Package quotes, deliverable & revision tracker, retainers & client invoices", units: ["project", "output", "package", "hour", "month"] },
  { id: "freelance_va", label: "Virtual assistant, marketer & bookkeeper", group: "Freelancers", base: "other", modules: ["quotations", "memberships", "appointments", "credit"], note: "Monthly retainers, hour packs, discovery calls, recurring invoices & 8% tax", units: ["month", "retainer", "hour", "task", "project"] },
  { id: "freelance_photo_events", label: "Photographer, videographer, host & HMUA", group: "Freelancers", base: "other", modules: ["quotations", "event_bookings", "appointments", "credit"], note: "Shoot & gig calendar, down payments, package quotes & event-day balances", units: ["package", "event", "hour", "day", "addon"] },
  { id: "freelance_consultant", label: "Consultant, tutor, coach & professional", group: "Freelancers", base: "other", modules: ["quotations", "appointments", "job_orders", "credit"], note: "Paid consultations, proposals, client engagements, Form 2307 & BIR tax", units: ["session", "consultation", "hour", "project", "month"] },

  // Health
  { id: "pharmacy", label: "Pharmacy or drugstore", group: "Health", base: "pharmacy", modules: ["barcode", "batches", "expiry", "purchasing", "bulk_pricing", "transfers"], note: "FEFO lot & expiry tracking, Rx capture, Senior/PWD & distributor POs", units: ["pc", "tablet", "capsule", "strip", "box", "bottle"] },
  { id: "clinic", label: "Clinic, dental, optical or vet", group: "Health", base: "salon", modules: ["appointments", "quotations", "batches", "expiry", "purchasing", "credit"], note: "Doctor/dentist calendar, treatment plans, patient balances & med expiry", units: ["consultation", "procedure", "service", "pc", "vial"] },

  // Stay
  { id: "hotel", label: "Hotel, inn or apartelle", group: "Stay", base: "hotel", modules: ["rooms", "event_bookings", "quotations", "purchasing", "credit"], note: "Room board, check-in/out folios, function halls & corporate accounts", units: ["night", "stay", "hour", "pc"] },
  { id: "resort", label: "Resort, staycation or private pool", group: "Stay", base: "hotel", modules: ["rooms", "event_bookings", "quotations", "digital_menu", "tables", "kitchen_tickets", "split_bill"], note: "Rooms, villas & cottages, day-tour deposits, plus restaurant & bar tabs", units: ["night", "day", "pax", "order", "pc"] },

  // Other
  { id: "custom", label: "Something else", group: "Other", base: "other", modules: [], note: "Type your kind of business or practice and pick the modules you use", units: ["pc", "service", "hour"] },
];

export const INDUSTRY_BY_ID = Object.fromEntries(INDUSTRIES.map((i) => [i.id, i])) as Record<string, Industry>;

export function isFreelanceIndustry(industry: string | null | undefined): boolean {
  return Boolean(industry && industry.startsWith("freelance_"));
}

/** What to show for a business: the custom label, the industry label, or the base type. */
export function industryLabel(industry: string | null | undefined, custom: string | null | undefined, base?: string | null): string {
  if (industry === "custom" && custom) return custom;
  if (industry && INDUSTRY_BY_ID[industry]) return INDUSTRY_BY_ID[industry].label;
  return (base ?? "other").replace(/_/g, " ");
}

export type Archetype = "market" | "store" | "trade_b2b" | "food" | "service" | "freelance" | "health" | "stay";

export interface CategoryProfile {
  archetype: Archetype;
  /** True when most catalog entries are services/time rather than stocked goods. */
  serviceFirst: boolean;
  /** True when cash-drawer shifts and X/Z register tapes are part of daily operations. */
  usesCashDrawer: boolean;
  /** Default BIR income tax regime on sign-up when non-VAT. */
  defaultTaxRegime: "graduated" | "eight_percent";
  /** Default business tools turned on at sign-up. */
  defaultTools: string[];
  nav: {
    sellingGroup: string;
    catalogGroup: string;
    moneyGroup: string;
    businessGroup: string;
    pos: string;
    sales: string;
    products: string;
    customers: string;
    credit: string;
    quotations: string;
    jobOrders: string;
    appointments: string;
    events: string;
    members: string;
    deposits: string;
    dailyPrices: string;
    kitchen: string;
    tables: string;
    menuOrders: string;
    menuQr: string;
    rooms: string;
    inventory: string;
    batches: string;
    purchases: string;
    reports: string;
    expenses: string;
    taxes: string;
    priceCalculator: string;
    staff: string;
    branches: string;
    settings: string;
  };
  terms: {
    customerSingular: string;
    customerPlural: string;
    itemSingular: string;
    itemPlural: string;
    saleSingular: string;
    salePlural: string;
    saleAction: string;
    creditKindLabel: string;
    defaultQuoteTerms: string;
    jobDescriptionLabel: string;
    jobDescriptionPlaceholder: string;
    jobNewLabel: string;
    jobDoneTabLabel: string;
    memberNewLabel: string;
    memberPlanHint: string;
  };
  /** Short labels for the tablet / desktop POS navigation rail. */
  posTabs: Record<string, string>;
}

const BASE_NAV: CategoryProfile["nav"] = {
  sellingGroup: "Selling",
  catalogGroup: "Stock",
  moneyGroup: "Money",
  businessGroup: "Business",
  pos: "Counter POS",
  sales: "Sales & receipts",
  products: "Products",
  customers: "Customers",
  credit: "Palista (utang)",
  quotations: "Quotations",
  jobOrders: "Job orders",
  appointments: "Appointments",
  events: "Events",
  members: "Members",
  deposits: "Container deposits",
  dailyPrices: "Today's prices",
  kitchen: "Kitchen screen",
  tables: "Tables",
  menuOrders: "Menu orders",
  menuQr: "Digital menu QR",
  rooms: "Rooms",
  inventory: "Inventory",
  batches: "Batches & expiry",
  purchases: "Suppliers & purchases",
  reports: "Reports",
  expenses: "Expenses",
  taxes: "Taxes",
  priceCalculator: "Price calculator",
  staff: "Staff & roles",
  branches: "Branches & terminals",
  settings: "Business settings",
};

const BASE_TERMS: CategoryProfile["terms"] = {
  customerSingular: "Customer",
  customerPlural: "Customers",
  itemSingular: "Product",
  itemPlural: "Products",
  saleSingular: "Sale",
  salePlural: "Sales",
  saleAction: "Open counter POS",
  creditKindLabel: "Utang",
  defaultQuoteTerms: "50% down payment, balance on delivery.",
  jobDescriptionLabel: "Items or work description",
  jobDescriptionPlaceholder: "2 bags wash & fold, white polo, Samsung A15 screen replacement",
  jobNewLabel: "New job order",
  jobDoneTabLabel: "Claimed",
  memberNewLabel: "New member",
  memberPlanHint: 'Add a plan first, for example "Monthly, 30 days, ₱1,200" or "10-session pass, 60 days, 10 visits".',
};

const BASE_POS_TABS: Record<string, string> = {
  tables: "Tables",
  sell: "Sell",
  menu_orders: "Menu orders",
  orders: "Orders",
  bookings: "Bookings",
  jobs: "Job orders",
  palista: "Palista",
  quotes: "Quotes",
  events: "Events",
  members: "Members",
  deposits: "Deposits",
  rooms: "Rooms",
  sales: "Sales",
  shift: "Shift",
  products: "Products",
  stock: "Stock",
  expiry: "Expiry",
  reports: "Reports",
  my_work: "My work",
  settings: "Settings",
};

const ALL_TOOLS = ["staff_hr", "payroll", "expenses", "reports_pro", "taxes", "price_calculator", "own_brand"];
const SOLO_FREELANCE_TOOLS = ["expenses", "reports_pro", "taxes", "price_calculator", "own_brand"];

function mergeProfile(
  archetype: Archetype,
  opts: {
    serviceFirst?: boolean;
    usesCashDrawer?: boolean;
    defaultTaxRegime?: "graduated" | "eight_percent";
    defaultTools?: string[];
    nav?: Partial<CategoryProfile["nav"]>;
    terms?: Partial<CategoryProfile["terms"]>;
    posTabs?: Record<string, string>;
  } = {},
): CategoryProfile {
  return {
    archetype,
    serviceFirst: opts.serviceFirst ?? false,
    usesCashDrawer: opts.usesCashDrawer ?? true,
    defaultTaxRegime: opts.defaultTaxRegime ?? "graduated",
    defaultTools: opts.defaultTools ?? ALL_TOOLS,
    nav: { ...BASE_NAV, ...opts.nav },
    terms: { ...BASE_TERMS, ...opts.terms },
    posTabs: { ...BASE_POS_TABS, ...opts.posTabs },
  };
}

/**
 * Returns the exact workspace terminology and behavior for any industry or base
 * business type, so a wet-market stall, restaurant, clinic, hotel, hardware
 * store and solo freelancer each see terms made for their line of work.
 */
export function categoryProfile(industry?: string | null, base?: string | null): CategoryProfile {
  const id = industry ?? "";
  const fallbackBase = !id || id === "custom" || !INDUSTRY_BY_ID[id];

  // 1. Freelancers & solo professionals
  if (isFreelanceIndustry(id)) {
    const eventsLabel = id === "freelance_photo_events" ? "Shoot & gig calendar" : "Project & event dates";
    const apptsLabel = id === "freelance_consultant" ? "Consultations & sessions" : "Discovery calls & bookings";
    return mergeProfile("freelance", {
      serviceFirst: true,
      usesCashDrawer: false,
      defaultTaxRegime: "eight_percent",
      defaultTools: SOLO_FREELANCE_TOOLS,
      nav: {
        sellingGroup: "Client work & billing",
        catalogGroup: "Services & rates",
        moneyGroup: "Money & BIR tax",
        businessGroup: "Workspace",
        pos: "Issue invoice",
        sales: "Invoices & payments",
        products: "Services & packages",
        customers: "Clients",
        credit: "Unpaid invoices",
        quotations: "Proposals & quotes",
        jobOrders: "Projects & deliverables",
        appointments: apptsLabel,
        events: eventsLabel,
        members: "Retainers & plans",
        reports: "Income & client reports",
        expenses: "Tools & expenses",
        taxes: "BIR 8% & 2307 tax",
        priceCalculator: "Rate & fee calculator",
        staff: "Subcontractors & team",
        branches: "Workspaces & devices",
        settings: "Workspace & invoice settings",
      },
      terms: {
        customerSingular: "Client",
        customerPlural: "Clients",
        itemSingular: "Service",
        itemPlural: "Services & packages",
        saleSingular: "Invoice",
        salePlural: "Invoices",
        saleAction: "Issue client invoice",
        creditKindLabel: "Unpaid invoice",
        defaultQuoteTerms: "50% down payment upon proposal approval; 50% balance upon final turnover.",
        jobDescriptionLabel: "Project scope & deliverables",
        jobDescriptionPlaceholder: "Landing page redesign + mobile responsive build, 2 revision rounds",
        jobNewLabel: "New project",
        jobDoneTabLabel: "Completed",
        memberNewLabel: "New retainer client",
        memberPlanHint: 'Add a retainer plan first, e.g. "Monthly Social Media Retainer, 30 days, ₱15,000" or "10-Hour Dev Pack, 60 days, 10 visits".',
      },
      posTabs: {
        sell: "Invoice",
        quotes: "Proposals",
        jobs: "Projects",
        members: "Retainers",
        events: "Schedule",
        bookings: "Calls",
        palista: "Unpaid",
        sales: "Invoices",
        products: "Services",
        reports: "Income",
      },
    });
  }

  // 2. Wet markets & commodity dealers
  if (["wet_market_meat", "wet_market_fish", "wet_market_produce", "rice_dealer", "eggs_poultry", "market_dry_goods"].includes(id)) {
    const prodLabel =
      id === "wet_market_meat" ? "Meat cuts & kilo prices"
      : id === "wet_market_fish" ? "Catch & kilo prices"
      : id === "wet_market_produce" ? "Produce & bundles"
      : id === "rice_dealer" ? "Rice varieties & sacks"
      : id === "eggs_poultry" ? "Trays & poultry items"
      : "Dry goods & packs";
    return mergeProfile("market", {
      nav: {
        pos: "Stall POS",
        products: prodLabel,
        customers: "Suki & buyers",
        credit: "Palista (utang)",
        dailyPrices: "Morning market prices",
        batches: "Batches & freshness",
        purchases: id === "rice_dealer" ? "Mill & supplier orders" : "Supplier deliveries",
      },
      terms: {
        customerSingular: "Suki",
        customerPlural: "Suki & buyers",
        saleAction: "Open stall POS",
      },
      posTabs: { products: "Items" },
    });
  }

  // 3. Hardware, auto, electronics, agrivet, printing, LPG, water refilling
  if (["construction_supply", "auto_parts", "electronics", "agrivet", "school_supplies", "lpg_dealer", "water_refilling", "ukay_ukay"].includes(id)) {
    if (id === "construction_supply") {
      return mergeProfile("trade_b2b", {
        nav: {
          products: "Materials & hardware",
          customers: "Contractors & buyers",
          credit: "Charge accounts",
          quotations: "Contractor quotes",
          purchases: "Supplier POs",
        },
        terms: {
          customerSingular: "Contractor / buyer",
          customerPlural: "Contractors & buyers",
          itemSingular: "Material",
          itemPlural: "Materials & hardware",
          creditKindLabel: "Charge invoice",
          defaultQuoteTerms: "Prices valid for 7 days. 50% deposit before delivery, balance COD.",
        },
        posTabs: { palista: "Accounts", products: "Materials" },
      });
    }
    if (id === "auto_parts") {
      return mergeProfile("trade_b2b", {
        nav: {
          pos: "Counter & bay POS",
          products: "Parts & labor rates",
          customers: "Vehicle owners",
          credit: "Fleet & charge accounts",
          quotations: "Repair estimates",
          jobOrders: "Service bay tickets",
          purchases: "Parts supplier POs",
        },
        terms: {
          customerSingular: "Vehicle owner",
          customerPlural: "Vehicle owners",
          creditKindLabel: "Charge account",
          jobDescriptionLabel: "Vehicle plate, model & work needed",
          jobDescriptionPlaceholder: "Toyota Vios NCB-1234 — change oil, brake pads & wheel alignment",
          jobNewLabel: "New service ticket",
          jobDoneTabLabel: "Released",
        },
        posTabs: { jobs: "Service bay", quotes: "Estimates", products: "Parts", palista: "Accounts" },
      });
    }
    if (id === "electronics") {
      return mergeProfile("store", {
        nav: {
          products: "Devices & accessories",
          quotations: "Formal quotes",
          jobOrders: "Warranty & repair tickets",
        },
        terms: {
          jobDescriptionLabel: "Unit model, serial/IMEI & issue",
          jobDescriptionPlaceholder: "iPhone 14 Pro (IMEI …8821) — battery replacement",
          jobNewLabel: "New repair ticket",
          jobDoneTabLabel: "Released",
        },
        posTabs: { jobs: "Repairs", products: "Devices" },
      });
    }
    if (id === "school_supplies") {
      return mergeProfile("store", {
        nav: {
          products: "Supplies & print rates",
          quotations: "Bulk & school quotes",
          jobOrders: "Print & binding jobs",
        },
        terms: {
          jobDescriptionLabel: "Print specs, size & copies",
          jobDescriptionPlaceholder: "3x5 ft tarpaulin w/ eyelets (2 pcs), 50 booklets softbound",
          jobNewLabel: "New print job",
        },
        posTabs: { jobs: "Print jobs" },
      });
    }
    if (id === "water_refilling" || id === "lpg_dealer") {
      const isWater = id === "water_refilling";
      return mergeProfile("store", {
        nav: {
          pos: isWater ? "Station & delivery POS" : "Counter & dispatch POS",
          products: isWater ? "Gallons & refills" : "Tanks, refills & parts",
          deposits: isWater ? "Gallon deposits & loans" : "Tank deposits & loans",
          credit: "Suki & dealer accounts",
          customers: "Households & dealers",
        },
        posTabs: { deposits: isWater ? "Gallons" : "Tanks" },
      });
    }
    if (id === "agrivet") {
      return mergeProfile("store", {
        nav: {
          products: "Feeds, meds & farm supply",
          customers: "Growers & buyers",
          credit: "Grower credit (palista)",
          batches: "Lot & expiry dates",
        },
      });
    }
    if (id === "ukay_ukay") {
      return mergeProfile("store", {
        nav: {
          products: "Bales & rack items",
          dailyPrices: "New arrival & markdown prices",
        },
      });
    }
  }

  // 4. Food and drinks
  if (["cafe", "restaurant", "carinderia", "fast_food", "food_kiosk", "bakery", "bar", "catering"].includes(id) || (fallbackBase && ["cafe", "restaurant", "fast_food"].includes(base ?? ""))) {
    if (id === "catering") {
      return mergeProfile("food", {
        nav: {
          sellingGroup: "Bookings & billing",
          catalogGroup: "Menus & commissary",
          pos: "Billing & deposits",
          products: "Menus, trays & food packs",
          quotations: "Catering proposals",
          events: "Event & delivery calendar",
          credit: "Corporate receivables",
          customers: "Clients",
          inventory: "Commissary stock",
          priceCalculator: "Per-head food costing",
        },
        terms: {
          customerSingular: "Client",
          customerPlural: "Clients",
          itemSingular: "Menu package",
          itemPlural: "Menus & trays",
          creditKindLabel: "Receivable",
          defaultQuoteTerms: "50% reservation deposit to block the date; full balance 3 days before the event.",
        },
        posTabs: { products: "Menus", quotes: "Proposals", palista: "Balances" },
      });
    }
    if (id === "bakery") {
      return mergeProfile("food", {
        nav: {
          catalogGroup: "Bakery & ingredients",
          products: "Breads, cakes & pastries",
          events: "Custom cake orders",
          batches: "Bake batches & shelf life",
          inventory: "Flour & ingredient stock",
          priceCalculator: "Recipe & box pricing",
        },
        terms: { itemSingular: "Pastry", itemPlural: "Breads & cakes" },
        posTabs: { products: "Bakes", events: "Cake orders" },
      });
    }
    const kitchenLabel =
      id === "cafe" ? "Barista & prep screen"
      : id === "bar" ? "Bar & kitchen screen"
      : id === "food_kiosk" || id === "carinderia" ? "Order & serving queue"
      : "Kitchen screen (KDS)";
    return mergeProfile("food", {
      nav: {
        sellingGroup: "Orders & cashier",
        catalogGroup: "Menu & ingredients",
        pos: id === "bar" ? "Bar & tab POS" : id === "carinderia" ? "Turo-turo counter POS" : "Order & cashier POS",
        products: id === "cafe" ? "Drinks & pastry menu" : id === "bar" ? "Drinks, buckets & pulutan" : id === "carinderia" ? "Ulam & rice meals" : "Menu items",
        kitchen: kitchenLabel,
        tables: id === "bar" ? "Tables & open tabs" : "Floor & tables",
        events: "Group & VIP reservations",
        dailyPrices: "Today's ulam prices",
        credit: "Canteen & suki palista",
        inventory: "Kitchen & bar stock",
        priceCalculator: "Menu food costing",
      },
      terms: {
        customerSingular: "Guest",
        customerPlural: "Guests",
        itemSingular: "Menu item",
        itemPlural: "Menu items",
        saleAction: "Open order & cashier POS",
      },
      posTabs: { products: "Menu", orders: id === "cafe" ? "Barista" : "Kitchen" },
    });
  }

  // 5. Personal services, laundry, repair, fitness
  if (["salon", "spa", "laundry", "repair_shop", "gym"].includes(id) || (fallbackBase && base === "salon")) {
    if (id === "laundry") {
      return mergeProfile("service", {
        serviceFirst: true,
        nav: {
          sellingGroup: "Counter & laundry",
          catalogGroup: "Services & supplies",
          pos: "Counter & claim release",
          products: "Wash loads & add-ons",
          jobOrders: "Laundry tickets & stubs",
          inventory: "Detergent & supplies",
          credit: "Monthly & suki accounts",
        },
        terms: {
          itemSingular: "Wash service",
          itemPlural: "Wash loads & add-ons",
          jobDescriptionLabel: "Bags, weight & special care notes",
          jobDescriptionPlaceholder: "2 bags (7.5 kg) regular wash-dry-fold, separate whites",
          jobNewLabel: "New laundry ticket",
          jobDoneTabLabel: "Claimed",
        },
        posTabs: { jobs: "Laundry", products: "Loads" },
      });
    }
    if (id === "repair_shop") {
      return mergeProfile("service", {
        serviceFirst: true,
        nav: {
          sellingGroup: "Service desk",
          catalogGroup: "Services & spare parts",
          pos: "Release & billing POS",
          products: "Services & spare parts",
          quotations: "Repair estimates",
          jobOrders: "Repair tickets & stubs",
          appointments: "Home-service bookings",
          inventory: "Spare parts stock",
        },
        terms: {
          itemSingular: "Service / part",
          itemPlural: "Services & spare parts",
          jobDescriptionLabel: "Unit brought in, serial & reported issue",
          jobDescriptionPlaceholder: "Carrier window AC 1HP — not cooling, for cleaning & capacitor check",
          jobNewLabel: "New repair ticket",
          jobDoneTabLabel: "Released",
        },
        posTabs: { jobs: "Repairs", quotes: "Estimates" },
      });
    }
    if (id === "gym") {
      return mergeProfile("service", {
        serviceFirst: true,
        nav: {
          sellingGroup: "Front desk & members",
          catalogGroup: "Passes & pro shop",
          pos: "Front desk POS",
          products: "Passes, classes & shakes",
          members: "Members & QR check-in",
          appointments: "Class & PT schedule",
          customers: "Members & walk-ins",
          credit: "Member balances",
        },
        terms: {
          customerSingular: "Member",
          customerPlural: "Members & walk-ins",
          itemSingular: "Pass or item",
          itemPlural: "Passes, classes & shakes",
        },
        posTabs: { bookings: "Classes", products: "Passes" },
      });
    }
    // salon / spa
    const isSpa = id === "spa";
    return mergeProfile("service", {
      serviceFirst: true,
      nav: {
        sellingGroup: "Reception & bookings",
        catalogGroup: "Services & retail",
        pos: "Reception checkout",
        products: isSpa ? "Treatments & packages" : "Services & hair products",
        appointments: isSpa ? "Therapist schedule" : "Stylist appointments",
        members: "VIP & session packages",
        customers: isSpa ? "Guests & clients" : "Clients",
        inventory: "Backbar & retail stock",
      },
      terms: {
        customerSingular: "Client",
        customerPlural: "Clients",
        itemSingular: isSpa ? "Treatment" : "Service",
        itemPlural: isSpa ? "Treatments & packages" : "Services & products",
        saleAction: "Open reception checkout",
      },
      posTabs: { products: "Services", members: "Packages" },
    });
  }

  // 6. Health (pharmacy & clinic)
  if (id === "pharmacy" || (fallbackBase && base === "pharmacy")) {
    return mergeProfile("health", {
      nav: {
        sellingGroup: "Dispensing & cashier",
        catalogGroup: "Medicines & inventory",
        pos: "Dispensing POS",
        products: "Medicines & health items",
        customers: "Patients & SC/PWD book",
        batches: "FEFO lots & expiry",
        purchases: "Distributor POs",
      },
      terms: {
        customerSingular: "Patient / buyer",
        customerPlural: "Patients & SC/PWD book",
        itemSingular: "Medicine",
        itemPlural: "Medicines & health items",
        saleAction: "Open dispensing POS",
      },
      posTabs: { products: "Medicines", expiry: "Lots & expiry" },
    });
  }
  if (id === "clinic") {
    return mergeProfile("health", {
      serviceFirst: true,
      nav: {
        sellingGroup: "Front desk & clinic",
        catalogGroup: "Procedures & pharmacy",
        pos: "Billing & cashier",
        products: "Consultations, procedures & meds",
        appointments: "Patient appointments",
        quotations: "Treatment plans & quotes",
        customers: "Patients",
        credit: "Patient balances",
        batches: "Vaccines & med expiry",
        inventory: "Clinic supplies & meds",
      },
      terms: {
        customerSingular: "Patient",
        customerPlural: "Patients",
        itemSingular: "Procedure / medicine",
        itemPlural: "Procedures & medicines",
        saleAction: "Open clinic billing",
        creditKindLabel: "Patient balance",
        defaultQuoteTerms: "Treatment estimate valid for 30 days. Staged payment per visit.",
      },
      posTabs: { bookings: "Patients", quotes: "Treatment", products: "Procedures", palista: "Balances" },
    });
  }

  // 7. Stay (hotel & resort)
  if (id === "hotel" || id === "resort" || (fallbackBase && base === "hotel")) {
    const isResort = id === "resort";
    return mergeProfile("stay", {
      serviceFirst: true,
      nav: {
        sellingGroup: "Front desk & stays",
        catalogGroup: "Rates, F&B & supplies",
        pos: isResort ? "Front desk & resto POS" : "Front desk billing",
        sales: "Folios & receipts",
        products: isResort ? "Rates, food & extras" : "Room charges & minibar",
        rooms: isResort ? "Rooms, villas & cottages" : "Room board & folios",
        events: isResort ? "Day tours & pool bookings" : "Function halls & banquets",
        quotations: "Group & corporate quotes",
        customers: "Guests",
        credit: "Corporate & agency accounts",
        inventory: "Housekeeping & minibar stock",
      },
      terms: {
        customerSingular: "Guest",
        customerPlural: "Guests",
        itemSingular: "Charge / item",
        itemPlural: "Room charges & extras",
        saleAction: "Open front desk POS",
        creditKindLabel: "Corporate account",
        defaultQuoteTerms: "50% down payment to confirm dates; remaining balance upon check-in.",
      },
      posTabs: { rooms: isResort ? "Stays" : "Rooms", events: "Bookings", products: "Charges" },
    });
  }

  // 8. Grocery / general retail / custom fallback
  if (id === "grocery" || base === "grocery") {
    return mergeProfile("store", {
      nav: {
        products: "Products & barcodes",
        customers: "Suki & customers",
        credit: "Palista (utang)",
        batches: "Expiry & batches",
      },
      terms: {
        customerSingular: "Customer",
        customerPlural: "Suki & customers",
      },
    });
  }
  if (id === "retail" || base === "retail") {
    return mergeProfile("store", {
      nav: {
        products: "Items, sizes & colors",
        purchases: "Supplier POs",
      },
    });
  }

  return mergeProfile("store");
}
