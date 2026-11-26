// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'package:flutter/foundation.dart';

import 'core/cart.dart';
import 'core/i18n.dart';
import 'core/rules.dart';
import 'core/starters.dart';
import 'data/crypto_util.dart';
import 'data/models.dart';
import 'data/store.dart';
import 'sync/sync_service.dart';

class AppState extends ChangeNotifier {
  AppState(this.store, this.sync) {
    sync.onBusinessChanged = load;
  }
  final LocalStore store;
  final SyncService sync;

  Business? business;
  Staff? staff;
  DateTime? pinLockedUntil;

  static const int maxPinAttempts = 5;
  static const Duration pinLockDuration = Duration(minutes: 15);

  bool get isPinLocked => pinLockedUntil != null && pinLockedUntil!.isAfter(DateTime.now().toUtc());

  // Cart
  final List<CartItem> cart = [];
  final List<ScPwdClaim> scPwd = [];
  Discount? orderDiscount;
  Customer? customer;
  String channel = 'takeout';
  String? notes;
  int _line = 0;

  /// Set while charging a hotel folio or a salon appointment from the cloud screens.
  String? stayId;
  String? appointmentId;

  /// Set while releasing a job order: its id, number and unused deposit.
  ({String id, String number, int deposit, String type})? jobOrder;

  /// Set while selling a quotation at its prices and discount.
  String? quoteId;

  /// Set while charging a digital menu order: it goes to the kitchen once paid.
  ({String id, String number, String? table})? menuOrder;

  /// Set while selling a new membership or renewal; the pass starts once the sale syncs.
  String? membershipId;

  /// Set while serving a table: the table row and its held order id.
  Map<String, Object?>? table;
  String? tableOrderId;
  int? guests;

  /// Lines picked for a split bill; null means pay everything.
  Set<String>? splitLines;

  Future<void> load() async {
    business = await store.business();
    appLanguage = await store.getSetting('language') == 'fil' ? 'fil' : 'en';
    final until = await store.getSetting('pin_locked_until');
    pinLockedUntil = until == null || until.isEmpty ? null : DateTime.tryParse(until);
    notifyListeners();
  }

  /// Cashier screens in English or Filipino, for this device.
  String get language => appLanguage;
  Future<void> setLanguage(String lang) async {
    appLanguage = lang == 'fil' ? 'fil' : 'en';
    await store.setSetting('language', appLanguage);
    notifyListeners();
  }

  // Setup and sign-in ---------------------------------------------------------

  Future<void> completeSetup(Business b, String ownerName, String ownerPin, {String? cashierName, String? cashierPin, bool starterItems = false}) async {
    await store.saveBusiness(b);
    await store.setSetting('setup_at', DateTime.now().toUtc().toIso8601String());
    staff = await store.addStaff(ownerName, ownerPin, 'owner');
    if (cashierName != null && cashierName.trim().isNotEmpty && cashierPin != null) {
      await store.addStaff(cashierName.trim(), cashierPin, 'cashier');
    }
    business = b;
    if (starterItems) await addStarterItems();
    notifyListeners();
  }

  /// Adds typical items for this kind of business. Names that already exist are skipped.
  /// Returns how many were added.
  Future<int> addStarterItems() async {
    final b = business;
    if (b == null) return 0;
    final items = starterCatalog(b.industry, b.businessType);
    final existing = {for (final p in await store.products(includeIngredients: true)) p.name.toLowerCase()};
    final cats = {for (final c in await store.categories()) c.name.toLowerCase(): c.id};
    var added = 0;
    for (final it in items) {
      if (existing.contains(it.name.toLowerCase())) continue;
      final catId = cats[it.category.toLowerCase()] ??= (await store.addCategory(it.category)).id;
      await store.saveProduct(
        Product(id: newId(), categoryId: catId, name: it.name, unit: it.unit, sellingPrice: it.price, trackStock: !it.service, isService: it.service),
        isNew: true,
      );
      existing.add(it.name.toLowerCase());
      added++;
    }
    notifyListeners();
    return added;
  }

  Future<void> updateBusiness(Business b) async {
    if (staff != null && !can('business.manage')) return;
    await store.saveBusiness(b);
    business = b;
    notifyListeners();
  }

  /// A new PIN for someone, set by the owner or a manager on this device.
  /// Staff from the website get it in the cloud as well (every device), which
  /// needs the internet; staff made only on this device change here alone.
  Future<void> resetStaffPin(Staff who, String pin) async {
    final other = await findByPin(pin);
    if (other != null && other.id != who.id) throw StateError('Someone else already uses that PIN. Choose another.');
    if (who.serverId != null) {
      await sync.api.call('PATCH', '/api/v1/users/${who.serverId}', body: {'pin': pin});
    }
    await store.setStaffPin(who.id, pin);
    await store.setSetting('pin_failed_attempts', null);
    await store.setSetting('pin_locked_until', null);
    pinLockedUntil = null;
    notifyListeners();
  }

  /// Checks whether any active staff member already uses [pin] (no lockout side-effects).
  Future<Staff?> findByPin(String pin) async {
    for (final s in await store.staff()) {
      if (await verifyPin(pin, s.pinHash)) return s;
    }
    return null;
  }

  /// Verifies a staff PIN with persistent SQLite brute-force lockout (5 tries -> 15 min lock).
  Future<Staff?> authenticatePin(String pin) async {
    final now = DateTime.now().toUtc();
    final rawUntil = await store.getSetting('pin_locked_until');
    final until = rawUntil == null || rawUntil.isEmpty ? null : DateTime.tryParse(rawUntil);
    if (until != null && until.isAfter(now)) {
      pinLockedUntil = until;
      notifyListeners();
      return null;
    }
    final s = await findByPin(pin);
    if (s == null) {
      final prev = int.tryParse(await store.getSetting('pin_failed_attempts') ?? '0') ?? 0;
      final fails = prev + 1;
      if (fails >= maxPinAttempts) {
        final lockUntil = now.add(pinLockDuration);
        await store.setSetting('pin_failed_attempts', '0');
        await store.setSetting('pin_locked_until', lockUntil.toIso8601String());
        pinLockedUntil = lockUntil;
      } else {
        await store.setSetting('pin_failed_attempts', '$fails');
      }
      notifyListeners();
      return null;
    }
    await store.setSetting('pin_failed_attempts', null);
    await store.setSetting('pin_locked_until', null);
    pinLockedUntil = null;
    return s;
  }

  Future<bool> signIn(String pin) async {
    final s = await authenticatePin(pin);
    if (s == null) return false;
    staff = s;
    notifyListeners();
    return true;
  }

  void signOut() {
    staff = null;
    clearCart();
  }

  bool can(String permission) => staff?.can(permission) ?? false;

  // Cart ----------------------------------------------------------------------

  /// Adds a product, or one more of the same size and add-ons if already in the cart.
  void add(Product p, {double quantity = 1, ProductVariant? variant, List<ProductModifier> modifiers = const []}) {
    final existing = cart.where((c) => c.sameChoice(p, variant, modifiers));
    if (existing.isNotEmpty) {
      existing.first.quantity += quantity;
    } else {
      cart.add(CartItem(lineId: '${++_line}', product: p, variant: variant, modifiers: modifiers, quantity: quantity));
    }
    notifyListeners();
  }

  void setQuantity(CartItem item, double q) {
    // Items already sent to the kitchen cannot be removed here; void them after billing if needed.
    if (q < item.sent) return;
    if (q <= 0) {
      cart.remove(item);
      scPwd.removeWhere((c) => c.lineIds?.contains(item.lineId) ?? false);
    } else {
      item.quantity = q;
    }
    notifyListeners();
  }

  void setLineDiscount(CartItem item, Discount? d) {
    item.discount = d;
    notifyListeners();
  }

  void setOrderDiscount(Discount? d) {
    orderDiscount = d;
    notifyListeners();
  }

  void addScPwd(ScPwdClaim c) {
    scPwd.add(c);
    notifyListeners();
  }

  void clearScPwd() {
    scPwd.clear();
    notifyListeners();
  }

  void setCustomer(Customer? c) {
    customer = c;
    notifyListeners();
  }

  void setChannel(String c) {
    channel = c;
    // Leaving delivery takes the delivery fee and address off the order.
    if (c != 'delivery' && delivery != null) {
      delivery = null;
      notes = null;
      cart.removeWhere((x) => x.product.sku == deliveryFeeSku);
    }
    notifyListeners();
  }

  /// Who and where a delivery goes, typed at the counter. Printed on the receipt.
  ({String name, String phone, String address, int fee})? delivery;

  /// Saves the delivery details and the delivery fee as its own line, so the
  /// fee is in the total, the reports and the receipt. Works offline.
  Future<void> setDelivery({required String name, required String phone, required String address, required int fee}) async {
    delivery = (name: name, phone: phone, address: address, fee: fee);
    notes = ['Deliver to: ${[name, phone].where((x) => x.isNotEmpty).join(' · ')}', if (address.isNotEmpty) address].join('\n');
    cart.removeWhere((c) => c.product.sku == deliveryFeeSku);
    if (fee > 0) {
      final existing = (await store.products(search: 'Delivery fee', includeIngredients: true)).where((p) => p.sku == deliveryFeeSku);
      var p = existing.isEmpty ? null : existing.first;
      if (p == null) {
        p = Product(id: newId(), name: 'Delivery fee', sku: deliveryFeeSku, unit: 'trip', sellingPrice: fee, trackStock: false, isService: true);
        await store.saveProduct(p, isNew: true);
      }
      cart.add(CartItem(lineId: '${++_line}', product: p.copyWithPrice(fee), quantity: 1));
    }
    notifyListeners();
  }

  void clearCart() {
    delivery = null;
    table = null;
    stayId = null;
    appointmentId = null;
    jobOrder = null;
    membershipId = null;
    quoteId = null;
    menuOrder = null;
    tableOrderId = null;
    guests = null;
    splitLines = null;
    cart.clear();
    scPwd.clear();
    orderDiscount = null;
    customer = null;
    notes = null;
    notifyListeners();
  }

  /// Empties the cart and returns a function that puts everything back, for the Undo after "Clear".
  VoidCallback clearCartWithUndo() {
    final items = List.of(cart), claims = List.of(scPwd);
    final d = orderDiscount, c = customer, n = notes, del = delivery, tb = table, st = stayId, ap = appointmentId, jo = jobOrder, mb = membershipId, q = quoteId, mo = menuOrder, to = tableOrderId, g = guests, sl = splitLines;
    clearCart();
    return () {
      clearCart();
      cart.addAll(items);
      scPwd.addAll(claims);
      orderDiscount = d;
      customer = c;
      notes = n;
      delivery = del;
      table = tb;
      stayId = st;
      appointmentId = ap;
      jobOrder = jo;
      membershipId = mb;
      quoteId = q;
      menuOrder = mo;
      tableOrderId = to;
      guests = g;
      splitLines = sl;
      notifyListeners();
    };
  }

  /// Live totals for the cart panel. Returns null and an error message if the
  /// cart is invalid (e.g. an SC claim with no ID number).
  ({CartTotals? totals, String? error}) get totals {
    if (cart.isEmpty) return (totals: null, error: null);
    try {
      return (totals: computeCart([for (final c in cart) c.toLine()], orderDiscount: orderDiscount, scPwd: scPwd, cfg: business!.tax), error: null);
    } on ArgumentError catch (e) {
      return (totals: null, error: e.message.toString());
    }
  }

  /// Items being paid now: the whole cart, or the lines ticked for a split bill.
  List<CartItem> get payingItems => splitLines == null ? cart : cart.where((c) => splitLines!.contains(c.lineId)).toList();

  ({CartTotals? totals, String? error}) get payingTotals {
    final items = payingItems;
    if (items.isEmpty) return (totals: null, error: null);
    try {
      return (totals: computeCart([for (final c in items) c.toLine()], orderDiscount: orderDiscount, scPwd: scPwd, cfg: business!.tax), error: null);
    } on ArgumentError catch (e) {
      return (totals: null, error: e.message.toString());
    }
  }

  bool get needsRx => payingItems.any((c) => c.product.rxRequired);

  void toggleSplit() {
    splitLines = splitLines == null ? <String>{} : null;
    notifyListeners();
  }

  void toggleSplitLine(String lineId) {
    if (splitLines == null) return;
    splitLines!.contains(lineId) ? splitLines!.remove(lineId) : splitLines!.add(lineId);
    notifyListeners();
  }

  Future<SaleReceipt> checkout(List<PaymentInput> payments, {String? rxReference}) async {
    final paying = payingItems;
    // A sale is always recorded with a type this business offers (tables and menu orders are dine-in).
    if (table == null && menuOrder == null && !business!.orderTypes.containsKey(channel)) channel = business!.defaultOrderType;
    final stay = stayId, appointment = appointmentId, job = jobOrder, member = membershipId;
    var r = await store.completeSale(business: business!, cashier: staff!, items: List.of(paying), payments: payments, scPwd: List.of(scPwd), orderDiscount: orderDiscount, customerId: customer?.id, channel: channel, notes: notes, rxReference: rxReference, depositFrom: job == null ? null : {'type': job.type, 'id': job.id}, fromQuote: quoteId);
    final quote = quoteId;
    final menu = menuOrder;
    final paidItems = List.of(paying);
    final left = cart.where((c) => !paying.contains(c)).toList();
    if (table != null && tableOrderId != null) {
      if (left.isEmpty) {
        await store.cancelHeld(tableOrderId!); // order is paid; the table is free
      } else {
        await store.saveTableOrder(tableId: table!['id'] as String, label: table!['label'] as String, items: left, by: staff!, guests: guests, heldId: tableOrderId);
      }
    }
    if (left.isEmpty) {
      clearCart();
    } else {
      cart
        ..clear()
        ..addAll(left);
      splitLines = null;
      scPwd.clear();
      orderDiscount = null;
      notifyListeners();
    }
    // A folio or appointment charged here is closed on the server once the sale has synced.
    if (left.isEmpty && stay != null) await store.queueStayCheckout(stay, r.saleId);
    if (left.isEmpty && appointment != null) await store.queueAppointmentStatus(appointment, 'done');
    if (left.isEmpty && job != null) job.type == 'booking' ? await store.queueRecordClosed('booking', job.id, r.saleId) : await store.queueJobClaim(job.id, r.saleId);
    if (left.isEmpty && quote != null) await store.queueRecordClosed('quotation', quote, r.saleId);
    if (menu != null) {
      await store.queueRecordClosed('menu_order', menu.id, r.saleId);
      // Paid: now the kitchen makes it.
      if (business?.has('kitchen_tickets') == true || business?.has('order_queue') == true) {
        await store.sendToKitchen(items: [for (final c in paidItems) (name: c.displayName, quantity: c.quantity, modifiers: const <String>[])], tableLabel: menu.table, label: menu.number, channel: r.channel, sourceId: r.saleId);
      }
    }
    if (left.isEmpty && member != null) await store.queueMembershipActivate(member, r.saleId);
    // Cafes, fast food and kiosks call orders by number: a counter order that
    // did not go to the kitchen yet goes now, and its number is on the receipt.
    final queue = business?.has('order_queue') == true || business?.has('pickup_numbers') == true || business?.has('kitchen_tickets') == true;
    final unsent = paidItems.where((c) => c.quantity > c.sent).toList();
    if (queue && menu == null && table == null && unsent.isNotEmpty) {
      final n = await store.sendToKitchen(items: [for (final c in unsent) (name: c.displayName, quantity: c.quantity - c.sent, modifiers: [for (final m in c.modifiers) m.name])], channel: r.channel, sourceId: r.saleId);
      await store.setReceiptOrderNumber(r, n);
      r = r.withOrderNumber(n);
    }
    // Fire and forget: the sale is already safe on the device.
    sync.touch();
    sync.run();
    return r;
  }

  // Salon and hotel check-out ---------------------------------------------------

  /// Starts a sale for a booked service. Paying it marks the appointment done.
  void startAppointment(String id, Product service) {
    clearCart();
    appointmentId = id;
    add(service);
  }

  /// Loads a job order into the cart for pick-up. Paying it uses the deposit
  /// first and marks the job claimed once the sale syncs.
  void startJob(Map<String, dynamic> j, {String type = 'job_order'}) {
    clearCart();
    jobOrder = (id: j['id'] as String, number: j['number'] as String, deposit: ((j['deposit_paid'] as num) - (j['deposit_applied'] as num)).toInt(), type: type);
    for (final l in (j['items'] as List).cast<Map<String, dynamic>>()) {
      final p = Product(id: l['productId'] as String, name: l['name'] as String, sellingPrice: (l['unitPrice'] as num).toInt(), trackStock: false, isService: true);
      cart.add(CartItem(lineId: '${++_line}', product: p, quantity: (l['quantity'] as num).toDouble()));
    }
    notifyListeners();
  }

  /// Loads a paid-at-the-counter menu order. Prices come from the server, which took them from the menu.
  void startMenuOrder(Map<String, dynamic> o) {
    clearCart();
    menuOrder = (id: o['id'] as String, number: o['number'] as String, table: o['table_label'] as String?);
    // The customer chose dine-in or takeout on the kiosk or their phone.
    channel = o['order_type'] as String? ?? 'dine_in';
    for (final l in (o['items'] as List).cast<Map<String, dynamic>>()) {
      final mods = (l['modifiers'] as List? ?? const []).cast<Map<String, dynamic>>();
      final extra = mods.fold<int>(0, (s, m) => s + (m['priceDelta'] as num).toInt());
      final name = mods.isEmpty ? l['name'] as String : '${l['name']} + ${mods.map((m) => m['name']).join(', ')}';
      final p = Product(id: l['productId'] as String, name: name, sellingPrice: (l['unitPrice'] as num).toInt() + extra, trackStock: false, isService: true);
      cart.add(CartItem(lineId: '${++_line}', product: p, quantity: (l['quantity'] as num).toDouble()));
    }
    notifyListeners();
  }

  /// Sells a quotation at its quoted prices; its discount comes along.
  void startQuote(Map<String, dynamic> q) {
    clearCart();
    quoteId = q['id'] as String;
    for (final l in (q['items'] as List).cast<Map<String, dynamic>>()) {
      final p = Product(id: l['productId'] as String, name: l['name'] as String, sellingPrice: (l['unitPrice'] as num).toInt(), trackStock: false, isService: true);
      cart.add(CartItem(lineId: '${++_line}', product: p, quantity: (l['quantity'] as num).toDouble()));
    }
    final d = (q['discount'] as num).toInt();
    if (d > 0) orderDiscount = FixedDiscount(d, reason: 'Quotation ${q['number']}');
    notifyListeners();
  }

  /// Sells a membership plan's pass. Paying it starts or extends the pass.
  void startMembership(String id, Product pass) {
    clearCart();
    membershipId = id;
    add(pass);
  }

  /// Loads a hotel folio (room nights and charges) into the cart at the
  /// folio's prices. Paying it checks the guest out once the sale syncs.
  void startFolio(String stayId, List<Map<String, dynamic>> lines) {
    clearCart();
    this.stayId = stayId;
    for (final l in lines) {
      final p = Product(id: l['productId'] as String, name: l['name'] as String, sellingPrice: (l['unitPrice'] as num).toInt(), trackStock: false, isService: true);
      cart.add(CartItem(lineId: '${++_line}', product: p, quantity: (l['quantity'] as num).toDouble()));
    }
    notifyListeners();
  }

  // Tables and kitchen ----------------------------------------------------------

  Future<void> openTable(Map<String, Object?> t, Map<String, Object?>? order) async {
    clearCart();
    table = t;
    channel = 'dine_in';
    if (order != null) {
      tableOrderId = order['id'] as String;
      guests = order['guests'] as int?;
      final items = await store.resumeOrder(tableOrderId!);
      // resumeOrder marks it resumed; the table keeps it until paid, so put it back.
      for (final i in items) {
        cart.add(CartItem(lineId: '${++_line}', product: i.product, variant: i.variant, modifiers: i.modifiers, quantity: i.quantity, discount: i.discount, sent: i.sent));
      }
      await saveTable();
    }
    notifyListeners();
  }

  Future<void> saveTable() async {
    if (table == null) return;
    tableOrderId = await store.saveTableOrder(tableId: table!['id'] as String, label: table!['label'] as String, items: cart, by: staff!, guests: guests, heldId: tableOrderId);
  }

  /// Sends what has not gone to the kitchen yet. Returns the ticket number, or null if nothing new.
  Future<int?> sendToKitchen() async {
    final pending = cart.where((c) => c.quantity > c.sent).toList();
    if (pending.isEmpty) return null;
    if (table != null) await saveTable();
    final n = await store.sendToKitchen(
      items: [for (final c in pending) (name: c.displayName, quantity: c.quantity - c.sent, modifiers: [for (final m in c.modifiers) m.name])],
      tableLabel: table?['label'] as String?,
      channel: channel,
      sourceId: tableOrderId ?? newId(),
    );
    for (final c in pending) {
      c.sent = c.quantity;
    }
    if (table != null) await saveTable();
    notifyListeners();
    sync.touch();
    sync.run();
    return n;
  }

  Future<void> hold(String label) async {
    await store.holdOrder(label, cart, staff!);
    clearCart();
  }

  Future<void> resume(String heldId) async {
    final items = await store.resumeOrder(heldId);
    clearCart();
    for (final i in items) {
      cart.add(CartItem(lineId: '${++_line}', product: i.product, variant: i.variant, modifiers: i.modifiers, quantity: i.quantity, discount: i.discount));
    }
    notifyListeners();
  }
}
