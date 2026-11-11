import 'package:flutter/foundation.dart';

import 'core/cart.dart';
import 'core/rules.dart';
import 'data/crypto_util.dart';
import 'data/models.dart';
import 'data/store.dart';
import 'sync/sync_service.dart';

class AppState extends ChangeNotifier {
  AppState(this.store, this.sync);
  final LocalStore store;
  final SyncService sync;

  Business? business;
  Staff? staff;

  // Cart
  final List<CartItem> cart = [];
  final List<ScPwdClaim> scPwd = [];
  Discount? orderDiscount;
  Customer? customer;
  String channel = 'takeout';
  String? notes;
  int _line = 0;

  Future<void> load() async {
    business = await store.business();
    notifyListeners();
  }

  // Setup and sign-in ---------------------------------------------------------

  Future<void> completeSetup(Business b, String ownerName, String ownerPin) async {
    await store.saveBusiness(b);
    await store.setSetting('setup_at', DateTime.now().toUtc().toIso8601String());
    staff = await store.addStaff(ownerName, ownerPin, 'owner');
    business = b;
    notifyListeners();
  }

  Future<void> updateBusiness(Business b) async {
    await store.saveBusiness(b);
    business = b;
    notifyListeners();
  }

  /// Returns the staff member whose PIN matches, or null. Works offline.
  Future<Staff?> findByPin(String pin) async {
    for (final s in await store.staff()) {
      if (await verifyPin(pin, s.pinHash)) return s;
    }
    return null;
  }

  Future<bool> signIn(String pin) async {
    final s = await findByPin(pin);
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
    notifyListeners();
  }

  void clearCart() {
    cart.clear();
    scPwd.clear();
    orderDiscount = null;
    customer = null;
    notes = null;
    notifyListeners();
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

  Future<SaleReceipt> checkout(List<PaymentInput> payments) async {
    final r = await store.completeSale(business: business!, cashier: staff!, items: List.of(cart), payments: payments, scPwd: List.of(scPwd), orderDiscount: orderDiscount, customerId: customer?.id, channel: channel, notes: notes);
    clearCart();
    // Fire and forget: the sale is already safe on the device.
    sync.run();
    return r;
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
