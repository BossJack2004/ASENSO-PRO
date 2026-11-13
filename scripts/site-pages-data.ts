/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

// Landing pages per kind of business, in English and Filipino. List only what
// the product does today; anything planned stays off these pages.

export interface PageCopy {
  /** <title>, under 60 characters. */
  title: string;
  /** Meta description, 120 to 160 characters. */
  description: string;
  h1: string;
  lead: string;
  gets: { h: string; p: string }[];
  faq: { q: string; a: string }[];
}

export interface BizPage {
  slug: string;
  /** Sign-up preselects this business type. */
  industry: string;
  plan: "tindahan" | "negosyo" | "asenso";
  /** Short label for hub cards and nav. */
  label: { en: string; fil: string };
  en: PageCopy;
  fil: PageCopy;
}

export const BIZ_PAGES: BizPage[] = [
  {
    slug: "sari-sari-store",
    industry: "grocery",
    plan: "tindahan",
    label: { en: "Sari-sari store", fil: "Sari-sari store" },
    en: {
      title: "POS for Sari-Sari Stores in the Philippines | AsensoPro",
      description: "Offline POS for sari-sari stores: barcode selling, palista (utang) with limits and reminders, low-stock alerts and GCash. Runs on one Android phone. Free 14 days.",
      h1: "POS for sari-sari stores that keeps selling offline",
      lead: "AsensoPro runs your tindahan on one Android phone or tablet. Scan or tap to sell, keep your palista in order, and see what is about to run out, even when the signal drops.",
      gets: [
        { h: "Palista (utang) you can trust", p: "Each suki has a balance, a credit limit and days to pay. Overdue and over-limit names are flagged, and you can send a reminder by SMS or Viber." },
        { h: "Sell by tingi or by pack", p: "Sell one sachet or a whole box. Receiving a case adds the pieces to stock automatically." },
        { h: "Barcode or tap to sell", p: "Use the phone camera or a USB scanner, or tap the product photo. Cash, GCash and Maya, with change worked out." },
        { h: "Low-stock alerts", p: "See what is running low before the supplier comes, and record deliveries by scanning each box." },
        { h: "Works with no internet", p: "Sales save on the phone first and upload when the connection returns, without double counting." },
        { h: "Daily sales at a glance", p: "Today's sales, best sellers and cash on hand, on the phone or from home on the web." },
      ],
      faq: [
        { q: "Do I need a computer or printer?", a: "No. One Android phone or tablet is enough. Receipts can be shown or shared as a PDF. A Bluetooth receipt printer can be added later." },
        { q: "Can I track utang (palista) per customer?", a: "Yes. Every customer has a running balance, a credit limit, and a history of charges and payments. You can send a payment reminder from the app." },
        { q: "How much does it cost?", a: "The Tindahan plan is ₱199 a month and includes palista. The Libre plan is free forever for one device and one user. Every feature is free for the first 14 days." },
        { q: "Can I bring my product list from Excel?", a: "Yes. Save it as CSV and import it in one step. Column names in English or Filipino (like Puhunan) are recognised." },
      ],
    },
    fil: {
      title: "POS para sa Sari-Sari Store | AsensoPro",
      description: "POS para sa sari-sari store na gumagana kahit walang internet: barcode, palista (utang) na may limit at paalala, low stock alert at GCash. Libre ang 14 araw.",
      h1: "POS para sa sari-sari store, tuloy ang benta kahit walang signal",
      lead: "Sa AsensoPro, isang Android phone o tablet lang ang kailangan ng tindahan mo. Mag-scan o mag-tap para magbenta, ayusin ang palista, at alamin kung ano ang malapit nang maubos.",
      gets: [
        { h: "Maayos na palista (utang)", p: "Bawat suki ay may balanse, credit limit at araw ng bayad. Makikita agad ang lampas na sa due o sa limit, at puwede kang magpadala ng paalala sa SMS o Viber." },
        { h: "Tingi o buong pack", p: "Magbenta ng isang sachet o isang kahon. Kapag tumanggap ka ng kahon, kusa nang madadagdag ang piraso sa stock." },
        { h: "Barcode o tap para magbenta", p: "Gamitin ang camera ng phone o USB scanner, o i-tap ang litrato ng produkto. Cash, GCash at Maya, may kwenta ng sukli." },
        { h: "Babala bago maubos", p: "Makikita kung ano ang paubos na bago dumating ang supplier, at i-scan ang bawat kahon pag-deliver." },
        { h: "Gumagana kahit offline", p: "Sa phone muna nase-save ang bawat benta at ina-upload pagbalik ng internet, walang dobleng bilang." },
        { h: "Benta ngayong araw", p: "Kabuuang benta, mabentang produkto at cash sa kaha, sa phone o sa web kahit nasa bahay ka." },
      ],
      faq: [
        { q: "Kailangan ko ba ng computer o printer?", a: "Hindi. Sapat na ang isang Android phone o tablet. Puwedeng ipakita o i-share ang resibo bilang PDF. Puwedeng magdagdag ng Bluetooth receipt printer kalaunan." },
        { q: "Puwede bang i-track ang utang ng bawat suki?", a: "Oo. May balanse, credit limit at listahan ng utang at bayad ang bawat customer. Puwede kang magpadala ng paalala mula sa app." },
        { q: "Magkano ito?", a: "₱199 kada buwan ang Tindahan plan at kasama na ang palista. Libre habambuhay ang Libre plan para sa isang device at isang user. Libre ang lahat ng feature sa unang 14 araw." },
        { q: "Puwede ko bang ilipat ang listahan ko mula Excel?", a: "Oo. I-save bilang CSV at i-import nang isang beses. Kilala nito ang mga column sa English o Filipino tulad ng Puhunan." },
      ],
    },
  },
  {
    slug: "carinderia-restaurant",
    industry: "carinderia",
    plan: "negosyo",
    label: { en: "Carinderia & restaurant", fil: "Karinderya at restaurant" },
    en: {
      title: "POS for Carinderias & Restaurants | AsensoPro",
      description: "Restaurant POS for the Philippines: table map, kitchen screen, QR digital menu, split bills, SC/PWD discounts and BIR-ready receipts. Works offline. Free 14 days.",
      h1: "Restaurant and carinderia POS with tables, kitchen and QR menu",
      lead: "Take orders at the table or the counter, send only the new items to the kitchen, and split the bill per guest. Senior and PWD discounts are worked out for you.",
      gets: [
        { h: "Table map", p: "See which tables are open, how long they have been seated and what they ordered. Move an order to another table in one tap." },
        { h: "Kitchen screen", p: "Orders go to the kitchen with a daily number. Add-ons sent later show as new items only." },
        { h: "QR digital menu", p: "Customers scan a QR on the table or counter, see photos, sizes and add-ons, and order. The cashier confirms payment before it reaches the kitchen." },
        { h: "Split bill and SC/PWD", p: "Each guest pays their own items. Senior and PWD shares have VAT removed and 20% off, computed correctly." },
        { h: "Recipes and stock", p: "Selling a dish deducts its ingredients, so you know when rice, oil or chicken is running low." },
        { h: "Shifts and Z-reading", p: "Each cashier opens and closes a shift. See who was short and by how much, with X and Z readings." },
      ],
      faq: [
        { q: "Can customers order from their phone?", a: "Yes, with the digital menu. They scan a QR, pick items and get an order code. They pay at the cashier first, so fake orders never reach the kitchen." },
        { q: "Does it compute senior citizen and PWD discounts?", a: "Yes. For a shared table it removes VAT and applies 20% off only on the senior or PWD share, and prints the required fields on the receipt." },
        { q: "Which plan do restaurants use?", a: "Negosyo at ₱499 a month includes tables, kitchen screen, recipes and the digital menu. All features are free for the first 14 days." },
        { q: "What happens when the internet goes down?", a: "The tablet keeps selling and printing. Sales upload in order when the connection returns." },
      ],
    },
    fil: {
      title: "POS para sa Karinderya at Restaurant | AsensoPro",
      description: "POS para sa karinderya at restaurant: mapa ng mesa, kitchen screen, QR menu, hatian ng bill, SC/PWD discount at BIR-ready na resibo. Gumagana offline.",
      h1: "POS para sa karinderya at restaurant: mesa, kusina at QR menu",
      lead: "Kumuha ng order sa mesa o sa counter, ipadala sa kusina ang bagong order lang, at hatiin ang bill kada tao. Kusa nang kinukwenta ang discount ng senior at PWD.",
      gets: [
        { h: "Mapa ng mesa", p: "Kita kung aling mesa ang may tao, gaano na katagal at ano ang order. Ilipat ang order sa ibang mesa sa isang tap." },
        { h: "Kitchen screen", p: "May numero kada araw ang order na papunta sa kusina. Ang dagdag na order ay lalabas na bago lang." },
        { h: "QR na menu", p: "I-scan ng customer ang QR sa mesa o counter, makikita ang litrato, size at add-on, at mag-order. Kumpirmahin muna ng kahera ang bayad bago pumunta sa kusina." },
        { h: "Hatian ng bill at SC/PWD", p: "Kanya-kanyang bayad ang bawat isa. Tama ang kwenta ng VAT exemption at 20% discount ng senior at PWD." },
        { h: "Recipe at stock", p: "Kapag nabenta ang ulam, bawas na ang sangkap, kaya alam mo kung paubos na ang bigas, mantika o manok." },
        { h: "Shift at Z-reading", p: "Bawat kahera ay may sariling shift. Makikita kung sino ang kulang at magkano, may X at Z reading." },
      ],
      faq: [
        { q: "Puwede bang mag-order ang customer sa phone nila?", a: "Oo, gamit ang digital menu. I-scan ang QR, pumili, at may order code. Magbabayad muna sa kahera, kaya walang pekeng order na aabot sa kusina." },
        { q: "Kinukwenta ba ang senior at PWD discount?", a: "Oo. Sa salu-salo, sa bahagi lang ng senior o PWD tinatanggal ang VAT at binabawas ang 20%, at nakaprint sa resibo ang kailangang detalye." },
        { q: "Anong plan ang para sa restaurant?", a: "Negosyo, ₱499 kada buwan, kasama ang mesa, kitchen screen, recipe at digital menu. Libre lahat sa unang 14 araw." },
        { q: "Paano kung mawalan ng internet?", a: "Tuloy ang benta at print sa tablet. Ia-upload ang mga benta pagbalik ng internet." },
      ],
    },
  },
  {
    slug: "coffee-shop",
    industry: "cafe",
    plan: "negosyo",
    label: { en: "Coffee shop & café", fil: "Coffee shop at café" },
    en: {
      title: "POS for Coffee Shops & Cafés | AsensoPro",
      description: "Café POS with sizes, add-ons, pickup numbers, barista screen, recipes that deduct beans and milk, and a QR menu. GCash and Maya. Free for 14 days.",
      h1: "Coffee shop POS with sizes, add-ons and pickup numbers",
      lead: "Ring up a large iced latte with an extra shot and oat milk in three taps. The barista screen shows the queue, and pickup numbers reset every morning.",
      gets: [
        { h: "Sizes and add-ons", p: "Small, medium, large, extra shot, less sugar, oat milk: each with its own price." },
        { h: "Barista screen and pickup numbers", p: "Orders appear in a queue with a daily number. Mark them ready and call the number." },
        { h: "Recipes", p: "Each drink deducts beans, milk, syrup and cups, so you reorder before you run out." },
        { h: "QR menu at the counter", p: "Customers order on their phone while in line, then pay at the counter." },
        { h: "Price calculator", p: "Price from cost, with VAT and GrabFood or foodpanda fees, so each drink keeps its margin." },
        { h: "Staff and shifts", p: "Schedules, time in and out, and each cashier's cash count at closing." },
      ],
      faq: [
        { q: "Can I set different prices per size?", a: "Yes. Each size and add-on has its own price, and the drink's recipe can change per size." },
        { q: "Does it track ingredient stock?", a: "Yes. With recipes on, every drink sold deducts its ingredients from stock." },
        { q: "Which plan is for cafés?", a: "Negosyo at ₱499 a month. Every feature is free for the first 14 days." },
      ],
    },
    fil: {
      title: "POS para sa Coffee Shop at Café | AsensoPro",
      description: "POS para sa café: size, add-on, pickup number, barista screen, recipe na nagbabawas ng kape at gatas, at QR menu. May GCash at Maya. Libre ang 14 araw.",
      h1: "POS para sa coffee shop: size, add-on at pickup number",
      lead: "Large iced latte na may extra shot at oat milk sa tatlong tap. Nasa barista screen ang pila, at nagre-reset ang pickup number tuwing umaga.",
      gets: [
        { h: "Size at add-on", p: "Small, medium, large, extra shot, less sugar, oat milk: may sariling presyo bawat isa." },
        { h: "Barista screen at pickup number", p: "Lalabas ang order sa pila na may numero kada araw. I-mark na ready at tawagin ang numero." },
        { h: "Recipe", p: "Bawat inumin ay nagbabawas ng kape, gatas, syrup at cup, kaya makaka-order ka bago maubos." },
        { h: "QR menu sa counter", p: "Mag-order ang customer sa phone habang nakapila, saka magbayad sa counter." },
        { h: "Price calculator", p: "Presyo mula sa puhunan, may VAT at fee ng GrabFood o foodpanda, para may tubo bawat inumin." },
        { h: "Staff at shift", p: "Schedule, time in at out, at bilang ng pera ng bawat kahera sa pagsara." },
      ],
      faq: [
        { q: "Puwede bang iba ang presyo kada size?", a: "Oo. May sariling presyo ang bawat size at add-on, at puwedeng iba ang recipe kada size." },
        { q: "Natatrack ba ang stock ng sangkap?", a: "Oo. Kapag naka-on ang recipe, bawat nabentang inumin ay nagbabawas ng sangkap sa stock." },
        { q: "Anong plan para sa café?", a: "Negosyo, ₱499 kada buwan. Libre lahat ng feature sa unang 14 araw." },
      ],
    },
  },
  {
    slug: "salon-spa",
    industry: "salon",
    plan: "negosyo",
    label: { en: "Salon, barbershop & spa", fil: "Salon, barberya at spa" },
    en: {
      title: "Salon & Spa POS with Appointments | AsensoPro",
      description: "POS for salons, barbershops and spas in the Philippines: appointments by stylist, no double booking, commissions in payroll, GCash and SC/PWD. Free 14 days.",
      h1: "Salon, barbershop and spa POS with bookings and commissions",
      lead: "Book clients by stylist or therapist without double booking, charge services and products at the counter, and see each staff member's commission in payroll.",
      gets: [
        { h: "Appointments by staff", p: "A calendar per stylist or therapist. The system stops two bookings in the same slot." },
        { h: "Commissions", p: "Each service line records who did it, and commissions flow into payroll." },
        { h: "Services and retail", p: "Sell haircuts, treatments and shampoo on one receipt." },
        { h: "Memberships and packages", p: "Sell monthly passes or session packs with a QR pass and expiry reminders." },
        { h: "Staff schedules and payslips", p: "Time in and out, leave and payslips, with SSS, PhilHealth and Pag-IBIG." },
        { h: "Customer history", p: "See each client's past visits and what they spent." },
      ],
      faq: [
        { q: "Can it prevent double booking?", a: "Yes. A stylist or therapist cannot be booked twice in the same time slot." },
        { q: "Does it compute commissions?", a: "Yes. Each service line records the staff member, and commissions appear in their payroll." },
        { q: "Which plan do salons use?", a: "Negosyo at ₱499 a month. Payroll can be added for ₱149 a month or comes with Asenso." },
      ],
    },
    fil: {
      title: "POS para sa Salon at Spa na may Booking | AsensoPro",
      description: "POS para sa salon, barberya at spa: booking kada stylist, walang dobleng booking, komisyon sa payroll, GCash at SC/PWD. Libre ang 14 araw.",
      h1: "POS para sa salon, barberya at spa: booking at komisyon",
      lead: "Mag-book ng client kada stylist o therapist nang walang dobleng booking, singilin ang serbisyo at produkto sa counter, at makita ang komisyon ng bawat staff sa payroll.",
      gets: [
        { h: "Booking kada staff", p: "Kalendaryo kada stylist o therapist. Hindi papayagan ang dalawang booking sa iisang oras." },
        { h: "Komisyon", p: "Nakatala kung sino ang gumawa ng bawat serbisyo, at pumapasok ang komisyon sa payroll." },
        { h: "Serbisyo at produkto", p: "Gupit, treatment at shampoo sa iisang resibo." },
        { h: "Membership at package", p: "Magbenta ng monthly pass o session pack na may QR pass at paalala bago mag-expire." },
        { h: "Schedule at payslip ng staff", p: "Time in at out, leave at payslip, may SSS, PhilHealth at Pag-IBIG." },
        { h: "Kasaysayan ng client", p: "Makikita ang mga nakaraang bisita at gastos ng bawat client." },
      ],
      faq: [
        { q: "Napipigilan ba ang dobleng booking?", a: "Oo. Hindi mabu-book nang dalawang beses ang stylist o therapist sa iisang oras." },
        { q: "Kinukwenta ba ang komisyon?", a: "Oo. Nakatala ang staff sa bawat serbisyo, at lumalabas ang komisyon sa kanilang payroll." },
        { q: "Anong plan para sa salon?", a: "Negosyo, ₱499 kada buwan. Puwedeng idagdag ang Payroll sa ₱149 kada buwan, o kasama na sa Asenso." },
      ],
    },
  },
  {
    slug: "pharmacy",
    industry: "pharmacy",
    plan: "negosyo",
    label: { en: "Pharmacy & botika", fil: "Botika at pharmacy" },
    en: {
      title: "Pharmacy POS with Batches & Expiry (FEFO) | AsensoPro",
      description: "Pharmacy POS for Philippine botikas: stock by batch and expiry, first-to-expire sells first, Rx capture, SC/PWD discounts and expiry alerts. Free 14 days.",
      h1: "Pharmacy POS with batches, expiry dates and Rx capture",
      lead: "Every box is received with its lot number and expiry date. Sales take from the batch that expires first, and you see what expires in 30, 60 and 90 days.",
      gets: [
        { h: "Batches and FEFO", p: "Stock by lot. The batch that expires first sells first." },
        { h: "Expiry alerts", p: "Lists of medicines that expire in 30, 60 and 90 days, per branch." },
        { h: "Rx items", p: "Prescription items ask for the prescription details at the counter." },
        { h: "SC/PWD discounts", p: "VAT exemption and 20% discount for seniors and PWDs, with the required fields on the receipt." },
        { h: "Supplier orders", p: "Purchase orders and partial receiving with batch and expiry per line." },
        { h: "Barcode selling", p: "Scan to sell and scan to receive." },
      ],
      faq: [
        { q: "Does it support FEFO?", a: "Yes. Stock is kept by batch, and a sale deducts from the batch that expires first." },
        { q: "Can it record prescriptions?", a: "Yes. Items marked as Rx ask for prescription details at the time of sale." },
        { q: "Which plan do pharmacies use?", a: "Negosyo at ₱499 a month includes batches and expiry. Free for the first 14 days." },
      ],
    },
    fil: {
      title: "POS para sa Botika na may Batch at Expiry | AsensoPro",
      description: "POS para sa botika: stock kada batch at expiry, unang mag-e-expire ang unang mabebenta, Rx, SC/PWD discount at babala sa expiry. Libre ang 14 araw.",
      h1: "POS para sa botika: batch, expiry at reseta",
      lead: "Tinatanggap ang bawat kahon kasama ang lot number at expiry. Sa batch na unang mag-e-expire kumukuha ang benta, at makikita ang mag-e-expire sa 30, 60 at 90 araw.",
      gets: [
        { h: "Batch at FEFO", p: "Stock kada lot. Ang unang mag-e-expire ang unang mabebenta." },
        { h: "Babala sa expiry", p: "Listahan ng gamot na mag-e-expire sa 30, 60 at 90 araw, kada branch." },
        { h: "Rx na gamot", p: "Hinihingi ang detalye ng reseta sa counter para sa Rx na gamot." },
        { h: "SC/PWD discount", p: "VAT exemption at 20% discount para sa senior at PWD, may kailangang detalye sa resibo." },
        { h: "Order sa supplier", p: "Purchase order at partial na pagtanggap, may batch at expiry kada linya." },
        { h: "Barcode", p: "I-scan para magbenta at para tumanggap ng stock." },
      ],
      faq: [
        { q: "May FEFO ba?", a: "Oo. Kada batch ang stock, at sa batch na unang mag-e-expire kumukuha ang benta." },
        { q: "Natatala ba ang reseta?", a: "Oo. Hinihingi ang detalye ng reseta kapag Rx ang binebenta." },
        { q: "Anong plan para sa botika?", a: "Negosyo, ₱499 kada buwan, kasama ang batch at expiry. Libre sa unang 14 araw." },
      ],
    },
  },
  {
    slug: "hardware-construction-supply",
    industry: "construction_supply",
    plan: "asenso",
    label: { en: "Hardware & construction supply", fil: "Hardware at construction supply" },
    en: {
      title: "POS for Hardware & Construction Supply | AsensoPro",
      description: "Hardware POS: sell by meter, foot or cu.m, quotations customers accept online, contractor palista, purchase orders, deliveries and branch transfers.",
      h1: "Hardware and construction supply POS with quotations",
      lead: "Send a quotation the customer accepts online, then sell it at the counter. Sell rebar by the piece, wire by the meter and sand by the cubic meter.",
      gets: [
        { h: "Quotations", p: "A4 quote with QR. The customer opens the link and accepts, then you sell or schedule it." },
        { h: "Decimal units", p: "Meter, foot and cu.m with decimals, plus packs like box or bundle." },
        { h: "Contractor credit", p: "Palista with limits and due days for contractors and regular buyers." },
        { h: "Supplier orders", p: "Purchase orders and partial receiving." },
        { h: "Deliveries and transfers", p: "Delivery as a service on the receipt, and stock moves between branches." },
        { h: "Wholesale pricing", p: "Lower prices by quantity." },
      ],
      faq: [
        { q: "Can customers accept quotes online?", a: "Yes. Each quote has a link and QR. The customer accepts it online and you turn it into a sale." },
        { q: "Can I sell by meter or cubic meter?", a: "Yes. Quantities can have decimals in meters, feet, cu.m and other units." },
        { q: "Which plan is best?", a: "Tindahan at ₱199 a month for one branch. Asenso at ₱999 adds supplier orders, deliveries and up to 3 branches." },
      ],
    },
    fil: {
      title: "POS para sa Hardware at Construction Supply | AsensoPro",
      description: "POS para sa hardware: benta kada metro, talampakan o cu.m, quotation na tinatanggap online, palista ng kontratista, purchase order at delivery.",
      h1: "POS para sa hardware at construction supply na may quotation",
      lead: "Magpadala ng quotation na tinatanggap ng customer online, saka ibenta sa counter. Bakal kada piraso, wire kada metro at buhangin kada cubic meter.",
      gets: [
        { h: "Quotation", p: "A4 na quote na may QR. Bubuksan ng customer ang link at tatanggapin, saka mo ibebenta o iiskedyul." },
        { h: "Decimal na unit", p: "Metro, talampakan at cu.m na may decimal, at pack tulad ng kahon o bundle." },
        { h: "Palista ng kontratista", p: "Utang na may limit at araw ng bayad para sa kontratista at suki." },
        { h: "Order sa supplier", p: "Purchase order at partial na pagtanggap." },
        { h: "Delivery at transfer", p: "Delivery bilang serbisyo sa resibo, at paglipat ng stock sa ibang branch." },
        { h: "Presyong pakyawan", p: "Mas mababang presyo kapag marami." },
      ],
      faq: [
        { q: "Puwede bang tanggapin ng customer ang quote online?", a: "Oo. May link at QR ang bawat quote. Tatanggapin ito online at gagawin mong benta." },
        { q: "Puwede bang magbenta kada metro o cubic meter?", a: "Oo. Puwedeng may decimal ang dami sa metro, talampakan, cu.m at iba pa." },
        { q: "Anong plan ang bagay?", a: "Tindahan, ₱199 kada buwan, para sa isang branch. Sa Asenso, ₱999, may order sa supplier, delivery at hanggang 3 branch." },
      ],
    },
  },
  {
    slug: "wet-market-stall",
    industry: "wet_market_meat",
    plan: "tindahan",
    label: { en: "Wet market stall", fil: "Puwesto sa palengke" },
    en: {
      title: "POS for Wet Market Stalls: Meat, Fish, Gulay | AsensoPro",
      description: "Market stall POS: today's prices each morning, sell by kilo or by peso amount, digital scale over USB, palista for suki and waste tracking. Free 14 days.",
      h1: "Wet market POS: today's prices, sell by kilo or peso amount",
      lead: "Set the morning prices in one screen, sell by weight from the scale or by \"₱100 worth\", and keep your suki's palista on the same phone.",
      gets: [
        { h: "Today's prices", p: "Change many prices at once, or raise all by a percent. Every change is kept in price history." },
        { h: "By kilo or peso amount", p: "Type the weight, tap 0.25, 0.5 or 1 kg, or type the amount and the quantity is worked out." },
        { h: "Digital scale", p: "Live weight from a USB or serial scale on Windows, or USB-OTG on Android." },
        { h: "Palista for suki", p: "Credit for regular buyers and carinderias, with limits and reminders." },
        { h: "Waste entries", p: "Record trimmings, spoiled produce and cracked eggs, so your margins are real." },
        { h: "Works offline", p: "Keeps selling in the market even with no signal." },
      ],
      faq: [
        { q: "Can I sell \"₱50 worth\"?", a: "Yes. Type the amount and AsensoPro works out the weight at today's price." },
        { q: "Does it connect to a weighing scale?", a: "Yes, over USB or serial on Windows, macOS and Linux, and USB-OTG on Android. Bluetooth scales are not supported yet." },
        { q: "How much is it?", a: "Tindahan at ₱199 a month includes today's prices, selling by weight and palista." },
      ],
    },
    fil: {
      title: "POS para sa Palengke: Karne, Isda, Gulay | AsensoPro",
      description: "POS para sa puwesto sa palengke: presyo ngayong umaga, benta kada kilo o halaga, timbangan sa USB, palista ng suki at tala ng sira. Libre ang 14 araw.",
      h1: "POS para sa palengke: presyo ngayon, benta kada kilo o halaga",
      lead: "Itakda ang presyo sa umaga sa iisang screen, magbenta ayon sa timbang o \"₱100 na halaga\", at hawak mo rin ang palista ng suki sa parehong phone.",
      gets: [
        { h: "Presyo ngayong araw", p: "Palitan ang maraming presyo nang sabay, o itaas lahat ng porsiyento. Nakatala ang bawat palit." },
        { h: "Kada kilo o halaga", p: "I-type ang timbang, i-tap ang 0.25, 0.5 o 1 kg, o i-type ang halaga at kukwentahin ang dami." },
        { h: "Digital na timbangan", p: "Live na timbang mula sa USB o serial na timbangan sa Windows, o USB-OTG sa Android." },
        { h: "Palista ng suki", p: "Utang ng suki at karinderya, may limit at paalala." },
        { h: "Tala ng sira", p: "Itala ang taba, nabulok na gulay at basag na itlog para totoo ang tubo." },
        { h: "Gumagana offline", p: "Tuloy ang benta sa palengke kahit walang signal." },
      ],
      faq: [
        { q: "Puwede bang \"₱50 na halaga\"?", a: "Oo. I-type ang halaga at kukwentahin ng AsensoPro ang timbang sa presyo ngayong araw." },
        { q: "Kumokonekta ba sa timbangan?", a: "Oo, sa USB o serial sa Windows, macOS at Linux, at USB-OTG sa Android. Hindi pa suportado ang Bluetooth na timbangan." },
        { q: "Magkano?", a: "Tindahan, ₱199 kada buwan, kasama ang presyo ngayong araw, benta kada timbang at palista." },
      ],
    },
  },
  {
    slug: "water-refilling-lpg",
    industry: "water_refilling",
    plan: "tindahan",
    label: { en: "Water refilling & LPG", fil: "Water refilling at LPG" },
    en: {
      title: "POS for Water Refilling Stations & LPG | AsensoPro",
      description: "Water refilling and LPG POS: gallon and tank deposit slips with QR, who holds how many, deliveries, palista and refunds. Free for 14 days.",
      h1: "Water refilling and LPG POS that tracks every gallon and tank",
      lead: "Know which customer holds how many of your gallons or tanks. Issue a deposit slip with QR, take returns with damage deductions, and deliver on credit.",
      gets: [
        { h: "Container deposits", p: "Deposit slips with QR for gallons and tanks, and a list of who holds how many." },
        { h: "Returns and refunds", p: "Partial returns with damage deductions. Cash in and out goes into the shift." },
        { h: "Delivery orders", p: "Delivery as a channel, with the address on the receipt." },
        { h: "Palista", p: "Regular households and offices can pay weekly or monthly." },
        { h: "Refill and new", p: "Separate products for refill, new gallon and exchange." },
        { h: "Daily summary", p: "Refills sold, deposits held and cash on hand." },
      ],
      faq: [
        { q: "Can it track gallons held by customers?", a: "Yes. Every deposit slip records the customer and count, and the list shows who holds how many." },
        { q: "Is it good for LPG dealers too?", a: "Yes. Tank deposits work the same way, with delivery and palista." },
        { q: "How much is it?", a: "Tindahan at ₱199 a month includes container deposits." },
      ],
    },
    fil: {
      title: "POS para sa Water Refilling Station at LPG | AsensoPro",
      description: "POS para sa water refilling at LPG: deposit slip ng gallon at tangke na may QR, sino ang may hawak, delivery, palista at refund. Libre ang 14 araw.",
      h1: "POS para sa water refilling at LPG, bilang ang bawat gallon at tangke",
      lead: "Alamin kung ilang gallon o tangke ang hawak ng bawat customer. Mag-issue ng deposit slip na may QR, tanggapin ang balik na may bawas sa sira, at mag-deliver nang palista.",
      gets: [
        { h: "Deposito ng lalagyan", p: "Deposit slip na may QR para sa gallon at tangke, at listahan kung sino ang may hawak ng ilan." },
        { h: "Balik at refund", p: "Partial na pagbalik na may bawas sa sira. Pumapasok sa shift ang labas-pasok ng pera." },
        { h: "Delivery", p: "Delivery bilang channel, may address sa resibo." },
        { h: "Palista", p: "Puwedeng magbayad lingguhan o buwanan ang mga bahay at opisina." },
        { h: "Refill at bago", p: "Hiwalay na produkto para sa refill, bagong gallon at palit." },
        { h: "Buod ng araw", p: "Nabentang refill, hawak na deposito at cash sa kaha." },
      ],
      faq: [
        { q: "Natatrack ba ang gallon na hawak ng customer?", a: "Oo. Nakatala sa bawat deposit slip ang customer at bilang, at makikita sa listahan kung sino ang may hawak ng ilan." },
        { q: "Puwede rin ba sa LPG?", a: "Oo. Ganoon din ang deposito ng tangke, may delivery at palista." },
        { q: "Magkano?", a: "Tindahan, ₱199 kada buwan, kasama ang deposito ng lalagyan." },
      ],
    },
  },
  {
    slug: "laundry-repair-shop",
    industry: "laundry",
    plan: "tindahan",
    label: { en: "Laundry & repair shop", fil: "Laundry at repair shop" },
    en: {
      title: "Laundry & Repair Shop POS with Job Orders | AsensoPro",
      description: "Job order POS for laundry, repair, printing and tailoring: claim stubs with QR, status steps, ready messages, deposits and a public status page.",
      h1: "Laundry and repair shop POS with job orders and claim stubs",
      lead: "Take a drop-off with a deposit, print a claim stub with QR, move the job through its steps, and send a ready message by SMS or Viber.",
      gets: [
        { h: "Job orders", p: "Drop-off with items, notes, due date and deposit." },
        { h: "Claim stubs with QR", p: "Print on 58 or 80 mm paper or share as PDF." },
        { h: "Status steps and ready message", p: "Received, in progress, ready, claimed. Send a ready message by SMS or Viber." },
        { h: "Public status page", p: "Customers scan the QR to check if their job is ready." },
        { h: "Charge and release", p: "At pick-up the deposit is counted and the balance is charged at the POS." },
        { h: "Palista", p: "Regular customers can pay later." },
      ],
      faq: [
        { q: "Can customers check if their laundry is ready?", a: "Yes. The claim stub has a QR that opens a status page." },
        { q: "Does it handle deposits?", a: "Yes. The deposit goes into the shift as cash in and is deducted from the balance at pick-up." },
        { q: "How much is it?", a: "Tindahan at ₱199 a month includes job orders." },
      ],
    },
    fil: {
      title: "POS para sa Laundry at Repair Shop na may Job Order | AsensoPro",
      description: "POS para sa laundry, repair, printing at patahian: claim stub na may QR, status, paalala na ready na, deposito at status page para sa customer.",
      h1: "POS para sa laundry at repair shop: job order at claim stub",
      lead: "Tumanggap ng drop-off na may deposito, mag-print ng claim stub na may QR, sundan ang bawat hakbang, at magpadala ng mensahe sa SMS o Viber kapag ready na.",
      gets: [
        { h: "Job order", p: "Drop-off na may item, tala, petsa at deposito." },
        { h: "Claim stub na may QR", p: "I-print sa 58 o 80 mm na papel o i-share bilang PDF." },
        { h: "Status at paalala", p: "Natanggap, ginagawa, ready, nakuha na. Mag-text o Viber kapag ready na." },
        { h: "Status page", p: "I-scan ng customer ang QR para malaman kung ready na." },
        { h: "Singil at release", p: "Sa pagkuha, bawas na ang deposito at sisingilin ang balanse sa POS." },
        { h: "Palista", p: "Puwedeng magbayad mamaya ang suki." },
      ],
      faq: [
        { q: "Malalaman ba ng customer kung ready na ang labada?", a: "Oo. May QR ang claim stub na nagbubukas ng status page." },
        { q: "May deposito ba?", a: "Oo. Pumapasok sa shift ang deposito at binabawas sa balanse sa pagkuha." },
        { q: "Magkano?", a: "Tindahan, ₱199 kada buwan, kasama ang job order." },
      ],
    },
  },
  {
    slug: "gym-fitness",
    industry: "gym",
    plan: "negosyo",
    label: { en: "Gym & fitness studio", fil: "Gym at fitness studio" },
    en: {
      title: "Gym Membership & POS Software | AsensoPro",
      description: "Gym software for the Philippines: memberships with QR passes, check-in by scan (offline too), renewals, visit-limited plans, reminders and a POS.",
      h1: "Gym membership software with QR check-in and POS",
      lead: "Sell a monthly plan at the counter, give the member a QR pass, and check them in by scan, even when the internet is down.",
      gets: [
        { h: "Membership plans", p: "Monthly, yearly, or a set number of visits, each with its own price." },
        { h: "QR passes", p: "Print, PDF or a phone link." },
        { h: "Check-in by scan", p: "Works offline from a saved list." },
        { h: "Renewals that keep paid days", p: "Renewing early adds the new days after the current end date." },
        { h: "Reminders", p: "See who expires soon and send a reminder." },
        { h: "Drinks and supplements", p: "Sell products at the same counter." },
      ],
      faq: [
        { q: "Does check-in work without internet?", a: "Yes. The app keeps a list of active members and checks them in offline." },
        { q: "Can I sell 10-visit passes?", a: "Yes. Plans can be limited by days or by visits." },
        { q: "Which plan is for gyms?", a: "Memberships are included from Tindahan (₱199). Negosyo (₱499) adds staff schedules and bookings." },
      ],
    },
    fil: {
      title: "Software para sa Gym: Membership at POS | AsensoPro",
      description: "Software para sa gym: membership na may QR pass, check-in sa scan (kahit offline), renewal, plan na limitado sa bisita, paalala at POS.",
      h1: "Software para sa gym: membership, QR check-in at POS",
      lead: "Magbenta ng monthly plan sa counter, bigyan ng QR pass ang member, at i-check in sa scan kahit walang internet.",
      gets: [
        { h: "Membership plan", p: "Buwanan, taunan, o bilang ng bisita, may sariling presyo bawat isa." },
        { h: "QR pass", p: "I-print, PDF o link sa phone." },
        { h: "Check-in sa scan", p: "Gumagana offline mula sa naka-save na listahan." },
        { h: "Renewal na hindi nasasayang", p: "Kapag maagang nag-renew, idinadagdag ang bagong araw pagkatapos ng kasalukuyang dulo." },
        { h: "Paalala", p: "Makikita kung sino ang malapit nang mag-expire at mapapaalalahanan." },
        { h: "Inumin at supplement", p: "Magbenta ng produkto sa parehong counter." },
      ],
      faq: [
        { q: "Gumagana ba ang check-in kahit walang internet?", a: "Oo. May listahan ng active members ang app at nakakapag-check in offline." },
        { q: "Puwede bang 10-visit pass?", a: "Oo. Puwedeng limitado sa araw o sa bilang ng bisita ang plan." },
        { q: "Anong plan para sa gym?", a: "Kasama ang membership mula Tindahan (₱199). Sa Negosyo (₱499), may schedule ng staff at booking." },
      ],
    },
  },
  {
    slug: "hotel-resort",
    industry: "resort",
    plan: "negosyo",
    label: { en: "Hotel, inn & resort", fil: "Hotel, inn at resort" },
    en: {
      title: "Hotel & Resort POS with Room Board and Folio | AsensoPro",
      description: "POS for small hotels, inns and resorts: room board, check-in, guest folio with restaurant and minibar charges, event bookings and deposits.",
      h1: "Hotel and resort POS with room board and guest folio",
      lead: "See every room at a glance, check guests in, put restaurant and minibar charges on their folio, and settle everything at check-out.",
      gets: [
        { h: "Room board", p: "Vacant, occupied, for cleaning: every room on one screen." },
        { h: "Check-in and check-out", p: "Stays with nightly rates and a folio per guest." },
        { h: "Charges to the room", p: "Restaurant, bar and minibar sales go to the guest folio." },
        { h: "Event bookings", p: "Function halls and cottages with dates, deposits and balance." },
        { h: "Restaurant POS", p: "Tables and kitchen screen for your dining area." },
        { h: "Staff and payroll", p: "Schedules, attendance and payslips for front desk and housekeeping." },
      ],
      faq: [
        { q: "Can restaurant charges go to the room?", a: "Yes. Sales can be charged to an open stay and settled at check-out." },
        { q: "Does it handle cottage and function hall bookings?", a: "Yes, with event bookings, deposits and a same-day warning." },
        { q: "Which plan is for hotels?", a: "Negosyo at ₱499 a month for one property." },
      ],
    },
    fil: {
      title: "POS para sa Hotel at Resort na may Room Board | AsensoPro",
      description: "POS para sa maliit na hotel, inn at resort: room board, check-in, folio ng bisita na may singil sa restaurant at minibar, booking ng event at deposito.",
      h1: "POS para sa hotel at resort: room board at folio ng bisita",
      lead: "Kita ang lahat ng kwarto sa isang tingin, i-check in ang bisita, ilagay sa folio ang singil sa restaurant at minibar, at bayaran lahat sa check-out.",
      gets: [
        { h: "Room board", p: "Bakante, may tao, lilinisin: lahat ng kwarto sa iisang screen." },
        { h: "Check-in at check-out", p: "Pananatili na may rate kada gabi at folio kada bisita." },
        { h: "Singil sa kwarto", p: "Napupunta sa folio ang benta sa restaurant, bar at minibar." },
        { h: "Booking ng event", p: "Function hall at cottage na may petsa, deposito at balanse." },
        { h: "POS ng restaurant", p: "Mesa at kitchen screen para sa kainan." },
        { h: "Staff at payroll", p: "Schedule, attendance at payslip ng front desk at housekeeping." },
      ],
      faq: [
        { q: "Puwede bang i-charge sa kwarto ang kain?", a: "Oo. Puwedeng i-charge ang benta sa bukas na stay at bayaran sa check-out." },
        { q: "May booking ba ng cottage at function hall?", a: "Oo, may event booking, deposito at babala kung parehong araw." },
        { q: "Anong plan para sa hotel?", a: "Negosyo, ₱499 kada buwan, para sa isang property." },
      ],
    },
  },
  {
    slug: "freelancers",
    industry: "freelance_tech",
    plan: "tindahan",
    label: { en: "Freelancers & consultants", fil: "Freelancer at consultant" },
    en: {
      title: "Invoicing & BIR 8% Tax Tracker for Freelancers | AsensoPro",
      description: "For Filipino freelancers, VAs, designers and consultants: proposals, BIR-ready invoices, unpaid invoice tracking, 8% vs graduated tax estimate and Form 2307.",
      h1: "Invoices, proposals and BIR tax tracking for Filipino freelancers",
      lead: "Send a proposal the client accepts online, issue a BIR-ready invoice, track who has not paid, and see whether the 8% or graduated rate saves you more.",
      gets: [
        { h: "Proposals", p: "A quote with your rates that the client accepts online." },
        { h: "Invoices", p: "BIR-layout invoices with your TIN and logo, paid by GCash, Maya, card or bank." },
        { h: "Unpaid invoices", p: "See who owes what and since when, and send a reminder." },
        { h: "8% vs graduated", p: "An estimate of both, so you and your accountant can pick." },
        { h: "Form 2307 tracker", p: "Record creditable withholding tax from each client." },
        { h: "Rate calculator", p: "Work out your rate after Upwork, Fiverr or platform fees." },
      ],
      faq: [
        { q: "Does it file my taxes?", a: "No. It keeps the records and estimates the amounts. A licensed CPA still reviews and files." },
        { q: "Can I track Form 2307 from clients?", a: "Yes. Record each certificate and see the total credit for the quarter." },
        { q: "How much is it?", a: "Tindahan at ₱199 a month. The Libre plan is free for one user." },
      ],
    },
    fil: {
      title: "Invoice at BIR 8% Tax Tracker para sa Freelancer | AsensoPro",
      description: "Para sa Pilipinong freelancer, VA, designer at consultant: proposal, BIR-ready na invoice, listahan ng hindi pa bayad, kwenta ng 8% vs graduated at Form 2307.",
      h1: "Invoice, proposal at BIR tax para sa Pilipinong freelancer",
      lead: "Magpadala ng proposal na tinatanggap ng client online, mag-issue ng BIR-ready na invoice, bantayan kung sino ang hindi pa bayad, at alamin kung 8% o graduated ang mas tipid.",
      gets: [
        { h: "Proposal", p: "Quote na may rate mo na tinatanggap ng client online." },
        { h: "Invoice", p: "Invoice sa BIR layout na may TIN at logo mo, bayad sa GCash, Maya, card o bangko." },
        { h: "Hindi pa bayad", p: "Kita kung sino ang may utang, magkano at kailan pa, at mapapaalalahanan." },
        { h: "8% vs graduated", p: "Tantiya ng dalawa para makapili kayo ng accountant mo." },
        { h: "Form 2307", p: "Itala ang withholding tax mula sa bawat client." },
        { h: "Rate calculator", p: "Kwentahin ang rate mo pagkatapos ng fee ng Upwork, Fiverr o ibang platform." },
      ],
      faq: [
        { q: "Ito ba ang magfa-file ng tax ko?", a: "Hindi. Itinatala nito at tinatantiya ang halaga. Isang lisensyadong CPA pa rin ang magre-review at magfa-file." },
        { q: "Natatrack ba ang Form 2307?", a: "Oo. Itala ang bawat certificate at makikita ang kabuuang credit sa quarter." },
        { q: "Magkano?", a: "Tindahan, ₱199 kada buwan. Libre ang Libre plan para sa isang user." },
      ],
    },
  },
];
