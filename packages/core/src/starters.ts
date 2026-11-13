/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Starter catalogs: a few typical items per kind of business, so a new owner
 * can make a first sale in minutes and edit prices instead of typing from zero.
 * Prices are centavos and only examples; the owner changes or removes them.
 */

import { INDUSTRY_BY_ID, categoryProfile } from "./industries.js";

export interface StarterItem {
  name: string;
  category: string;
  unit: string;
  /** Selling price in centavos. */
  price: number;
  /** Services and time are not stocked. */
  service?: boolean;
}

const s = (name: string, category: string, unit: string, pesos: number, service = false): StarterItem => ({ name, category, unit, price: Math.round(pesos * 100), ...(service ? { service } : {}) });
const svc = (name: string, category: string, unit: string, pesos: number) => s(name, category, unit, pesos, true);

const SARI_SARI = [
  s("Coke 290ml", "Drinks", "pc", 25), s("Bottled water 500ml", "Drinks", "pc", 15), s("3-in-1 coffee sachet", "Coffee", "pc", 10),
  s("Instant noodles (chicken)", "Noodles", "pc", 16), s("Sardines 155g", "Canned goods", "pc", 26), s("Corned beef 150g", "Canned goods", "pc", 45),
  s("Bread (pandesal pack)", "Bread", "pack", 40), s("Shampoo sachet", "Toiletries", "pc", 8), s("Laundry powder sachet", "Household", "pc", 12),
  s("Eggs", "Fresh", "pc", 9), s("Rice (per kilo)", "Rice", "kg", 52), s("Load ₱50", "Load", "pc", 50, true),
];

const MEAT = [s("Pork liempo", "Pork", "kg", 380), s("Pork kasim", "Pork", "kg", 320), s("Ground pork", "Pork", "kg", 300), s("Whole chicken", "Chicken", "kg", 200), s("Chicken breast", "Chicken", "kg", 240), s("Beef kenchi", "Beef", "kg", 450)];
const FISH = [s("Bangus", "Fish", "kg", 200), s("Tilapia", "Fish", "kg", 140), s("Galunggong", "Fish", "kg", 220), s("Shrimp (suahe)", "Seafood", "kg", 420), s("Squid", "Seafood", "kg", 300), s("Tahong", "Seafood", "kg", 120)];
const PRODUCE = [s("Tomato", "Vegetables", "kg", 80), s("Onion (red)", "Vegetables", "kg", 160), s("Garlic", "Vegetables", "kg", 150), s("Kangkong", "Vegetables", "bundle", 20), s("Pechay", "Vegetables", "bundle", 25), s("Saba banana", "Fruits", "kg", 60), s("Calamansi", "Fruits", "kg", 90)];
const RICE = [s("Regular milled rice", "Rice", "kg", 45), s("Well-milled rice", "Rice", "kg", 52), s("Jasmine rice", "Rice", "kg", 58), s("Dinorado", "Rice", "kg", 62), s("Well-milled rice 25kg", "Rice", "sack", 1250), s("Malagkit", "Rice", "kg", 70)];
const EGGS = [s("Eggs (medium)", "Eggs", "tray", 230), s("Eggs (large)", "Eggs", "tray", 260), s("Eggs (per piece)", "Eggs", "pc", 8.5), s("Salted eggs", "Eggs", "pc", 15), s("Dressed chicken", "Poultry", "kg", 200)];

const RETAIL = [s("T-shirt", "Apparel", "pc", 250), s("Shorts", "Apparel", "pc", 300), s("Slippers", "Footwear", "pair", 150), s("Cap", "Accessories", "pc", 200), s("Tote bag", "Accessories", "pc", 180)];
const HARDWARE = [
  s("Portland cement 40kg", "Cement", "bag", 270), s("Deformed bar 10mm", "Steel", "pc", 195), s("Hollow block 4\"", "Masonry", "pc", 16), s("Sand", "Aggregates", "cu.m", 1500),
  s("Gravel", "Aggregates", "cu.m", 1700), s("Plywood 1/4\"", "Wood", "pc", 420), s("Common nails 2\"", "Nails", "kg", 90), s("Tie wire #16", "Steel", "kg", 95), s("PVC pipe 1/2\"", "Plumbing", "pc", 120), s("THHN wire 2.0mm", "Electrical", "m", 22),
];
const AUTO = [s("Engine oil 1L", "Oil", "pc", 380), s("Oil filter", "Filters", "pc", 250), s("Spark plug", "Engine", "pc", 150), s("Brake pads (motorcycle)", "Brakes", "set", 350), s("Change oil labor", "Labor", "job", 150, true), s("Tire vulcanizing", "Labor", "job", 100, true)];
const ELECTRONICS = [s("USB-C cable", "Accessories", "pc", 150), s("Fast charger 20W", "Accessories", "pc", 450), s("Earphones", "Audio", "pc", 300), s("Tempered glass", "Accessories", "pc", 120), s("Power bank 10000mAh", "Accessories", "pc", 900), svc("Screen protector install", "Services", "job", 50)];
const AGRIVET = [s("Hog grower feeds 50kg", "Feeds", "sack", 1650), s("Chicken layer feeds 50kg", "Feeds", "sack", 1500), s("Dog food 1kg", "Pet", "pc", 180), s("Complete fertilizer 50kg", "Fertilizer", "sack", 1550), s("Urea 50kg", "Fertilizer", "sack", 1500), s("Vitamins for poultry", "Animal health", "pc", 120)];
const SCHOOL = [s("Notebook", "Paper", "pc", 35), s("Ballpen", "Writing", "pc", 10), s("Pad paper", "Paper", "pad", 30), s("Crayons 16s", "Art", "box", 55), svc("Photocopy", "Printing", "page", 2), svc("Print colored", "Printing", "page", 10), svc("Lamination", "Printing", "pc", 25)];
const LPG = [s("LPG 11kg refill", "LPG", "tank", 950), s("LPG 2.7kg refill", "LPG", "tank", 300), s("LPG regulator", "Accessories", "pc", 450), s("LPG hose", "Accessories", "m", 80), svc("Delivery fee", "Delivery", "trip", 30)];
const UKAY = [s("Ukay top", "Tops", "pc", 50), s("Ukay jeans", "Bottoms", "pc", 120), s("Ukay jacket", "Outerwear", "pc", 200), s("Ukay dress", "Dresses", "pc", 100), s("Ukay shoes", "Footwear", "pair", 250)];
const WATER = [s("Refill 5 gal (round)", "Water", "gal", 30), s("Refill 5 gal (slim)", "Water", "gal", 30), s("Alkaline refill 5 gal", "Water", "gal", 45), s("New gallon with water", "Containers", "pc", 250), s("Gallon cap seal", "Containers", "pc", 3), svc("Delivery fee", "Delivery", "trip", 10)];

const CAFE = [s("Americano", "Coffee", "cup", 110), s("Café latte", "Coffee", "cup", 140), s("Spanish latte", "Coffee", "cup", 155), s("Caramel macchiato", "Coffee", "cup", 160), s("Iced matcha latte", "Non-coffee", "cup", 150), s("Chocolate", "Non-coffee", "cup", 130), s("Croissant", "Pastries", "pc", 95), s("Ensaymada", "Pastries", "pc", 70)];
const RESTAURANT = [s("Chicken adobo", "Mains", "order", 180), s("Pork sinigang", "Mains", "order", 260), s("Sisig", "Mains", "order", 220), s("Kare-kare", "Mains", "order", 320), s("Pancit canton", "Noodles", "order", 180), s("Plain rice", "Rice", "cup", 25), s("Iced tea (glass)", "Drinks", "glass", 45), s("Halo-halo", "Desserts", "glass", 120)];
const CARINDERIA = [s("Adobo (1 ulam)", "Ulam", "order", 70), s("Menudo (1 ulam)", "Ulam", "order", 70), s("Pinakbet (1 ulam)", "Ulam", "order", 50), s("Fried chicken", "Ulam", "pc", 75), s("Sinigang na baboy", "Ulam", "order", 85), s("Rice", "Rice", "cup", 15), s("Softdrinks", "Drinks", "pc", 25)];
const FAST_FOOD = [s("Burger", "Burgers", "pc", 60), s("Cheeseburger", "Burgers", "pc", 75), s("Fries (regular)", "Sides", "order", 55), s("Fried chicken w/ rice", "Meals", "order", 99), s("Spaghetti", "Meals", "order", 70), s("Softdrinks (regular)", "Drinks", "cup", 35)];
const KIOSK = [s("Fishball (10 pcs)", "Street food", "order", 20), s("Kikiam (5 pcs)", "Street food", "order", 20), s("Siomai (4 pcs)", "Siomai", "order", 40), s("Shake (regular)", "Drinks", "cup", 49), s("Lemonade", "Drinks", "cup", 39)];
const BAKERY = [s("Pandesal", "Bread", "pc", 3), s("Spanish bread", "Bread", "pc", 8), s("Cheese bread", "Bread", "pc", 8), s("Ensaymada", "Bread", "pc", 25), s("Ube cake (whole)", "Cakes", "pc", 450), s("Banana loaf", "Loaves", "pc", 120)];
const BAR = [s("San Miguel Pale Pilsen", "Beer", "bottle", 75), s("San Mig Light", "Beer", "bottle", 80), s("Red Horse 500ml", "Beer", "bottle", 85), s("Beer bucket (6)", "Beer", "bucket", 420), s("Sisig", "Pulutan", "order", 220), s("Chicharon bulaklak", "Pulutan", "order", 200)];
const CATERING = [svc("Packed meal", "Packed meals", "pax", 180), svc("Buffet package A", "Buffet", "pax", 450), svc("Buffet package B", "Buffet", "pax", 650), svc("Lechon belly", "Add-ons", "pc", 3500), svc("Event setup and staff", "Services", "event", 5000)];

const SALON = [svc("Haircut (men)", "Hair", "service", 150), svc("Haircut (women)", "Hair", "service", 250), svc("Hair color", "Hair", "service", 1200), svc("Rebond", "Hair", "service", 2500), svc("Manicure", "Nails", "service", 150), svc("Pedicure", "Nails", "service", 180), s("Shampoo 200ml", "Retail", "pc", 220)];
const SPA = [svc("Swedish massage 1 hr", "Massage", "service", 600), svc("Hilot 1 hr", "Massage", "service", 550), svc("Foot spa", "Foot", "service", 400), svc("Facial", "Face", "service", 800), svc("Body scrub", "Body", "service", 900)];
const LAUNDRY = [svc("Wash-dry-fold", "Laundry", "kg", 35), svc("Wash-dry-fold (8kg load)", "Laundry", "load", 180), svc("Comforter", "Laundry", "pc", 200), svc("Dry cleaning (barong)", "Dry cleaning", "pc", 250), svc("Ironing", "Ironing", "pc", 15), s("Fabric conditioner add-on", "Add-ons", "pc", 15)];
const REPAIR = [svc("Diagnostic fee", "Labor", "job", 200), svc("Phone screen replacement labor", "Labor", "job", 500), svc("Laptop cleaning", "Labor", "job", 600), svc("OS reinstall", "Labor", "job", 500), s("Phone battery", "Parts", "pc", 800)];
const GYM = [svc("Day pass", "Passes", "visit", 100), svc("Monthly membership", "Memberships", "month", 1200), svc("10-visit pass", "Passes", "pack", 800), svc("Personal training session", "Coaching", "session", 500), s("Protein shake", "Drinks", "cup", 120), s("Bottled water", "Drinks", "pc", 20)];

const FREELANCE_TECH = [svc("Website (5 pages)", "Projects", "project", 25000), svc("Development hour", "Hourly", "hr", 800), svc("Monthly maintenance", "Retainers", "month", 5000), svc("Bug fix", "Tasks", "task", 1500)];
const FREELANCE_CREATIVE = [svc("Logo design", "Branding", "project", 8000), svc("Social media post", "Content", "post", 500), svc("Monthly content package", "Retainers", "month", 12000), svc("Design hour", "Hourly", "hr", 600)];
const FREELANCE_VA = [svc("VA hour", "Hourly", "hr", 350), svc("Part-time VA (80 hrs)", "Retainers", "month", 25000), svc("Data entry task", "Tasks", "task", 1000), svc("Email management (monthly)", "Retainers", "month", 8000)];
const FREELANCE_PHOTO = [svc("Event coverage (4 hrs)", "Events", "event", 10000), svc("Prenup shoot", "Shoots", "session", 15000), svc("Product photos (10)", "Shoots", "set", 3000), svc("Extra hour", "Add-ons", "hr", 2000)];
const FREELANCE_CONSULT = [svc("Consultation hour", "Hourly", "hr", 2000), svc("Monthly advisory", "Retainers", "month", 20000), svc("Workshop (half day)", "Training", "session", 15000), svc("Written report", "Deliverables", "report", 8000)];

const PHARMACY = [s("Paracetamol 500mg", "OTC", "tab", 5), s("Ibuprofen 200mg", "OTC", "tab", 8), s("Cetirizine 10mg", "OTC", "tab", 10), s("Amoxicillin 500mg (Rx)", "Rx", "cap", 12), s("Losartan 50mg (Rx)", "Rx", "tab", 15), s("Vitamin C 500mg", "Vitamins", "tab", 7), s("Oral rehydration salts", "OTC", "sachet", 20), s("Face mask", "Supplies", "pc", 5)];
const CLINIC = [svc("Consultation", "Consults", "visit", 500), svc("Follow-up consultation", "Consults", "visit", 350), svc("Medical certificate", "Documents", "pc", 150), svc("Blood pressure check", "Procedures", "visit", 50), svc("Wound dressing", "Procedures", "visit", 300)];
const HOTEL = [svc("Standard room (night)", "Rooms", "night", 1800), svc("Deluxe room (night)", "Rooms", "night", 2800), svc("Extra bed", "Add-ons", "night", 500), svc("Breakfast", "Food", "pax", 250), s("Minibar soda", "Minibar", "pc", 60), s("Minibar water", "Minibar", "pc", 40)];
const RESORT = [svc("Day tour entrance (adult)", "Entrance", "pax", 150), svc("Day tour entrance (child)", "Entrance", "pax", 100), svc("Cottage (day)", "Cottages", "day", 800), svc("Overnight room", "Rooms", "night", 2500), svc("Function hall (4 hrs)", "Events", "event", 8000), s("Bottled water", "Store", "pc", 30)];
const GENERIC = [s("Sample product", "General", "pc", 100), svc("Sample service", "Services", "service", 500)];

const BY_INDUSTRY: Record<string, StarterItem[]> = {
  wet_market_meat: MEAT, wet_market_fish: FISH, wet_market_produce: PRODUCE, rice_dealer: RICE, eggs_poultry: EGGS, market_dry_goods: SARI_SARI,
  grocery: SARI_SARI, retail: RETAIL, construction_supply: HARDWARE, auto_parts: AUTO, electronics: ELECTRONICS, agrivet: AGRIVET, school_supplies: SCHOOL,
  lpg_dealer: LPG, ukay_ukay: UKAY, water_refilling: WATER,
  cafe: CAFE, restaurant: RESTAURANT, carinderia: CARINDERIA, fast_food: FAST_FOOD, food_kiosk: KIOSK, bakery: BAKERY, bar: BAR, catering: CATERING,
  salon: SALON, spa: SPA, laundry: LAUNDRY, repair_shop: REPAIR, gym: GYM,
  freelance_tech: FREELANCE_TECH, freelance_creative: FREELANCE_CREATIVE, freelance_va: FREELANCE_VA, freelance_photo_events: FREELANCE_PHOTO, freelance_consultant: FREELANCE_CONSULT,
  pharmacy: PHARMACY, clinic: CLINIC, hotel: HOTEL, resort: RESORT,
};

/** The old base business types, for businesses created before industries existed. */
const BY_BASE: Record<string, StarterItem[]> = { grocery: SARI_SARI, cafe: CAFE, restaurant: RESTAURANT, retail: RETAIL, fast_food: FAST_FOOD, salon: SALON, hotel: HOTEL, pharmacy: PHARMACY };

export function starterCatalog(industry: string | null | undefined, base?: string | null): StarterItem[] {
  if (industry && BY_INDUSTRY[industry]) return BY_INDUSTRY[industry];
  if (industry && INDUSTRY_BY_ID[industry]) {
    const p = categoryProfile(industry, INDUSTRY_BY_ID[industry].base);
    if (p.archetype === "freelance") return FREELANCE_CONSULT;
  }
  return (base && BY_BASE[base]) || GENERIC;
}

/** Every industry id with its own list (used by tests and the tablet code generator). */
export const STARTER_INDUSTRIES = Object.keys(BY_INDUSTRY);
