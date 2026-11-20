// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:convert';

import '../core/cart.dart';
import '../core/industries.dart';

class Business {
  final String name;
  final String address;
  final String? tin;
  final String businessType;
  /// The specific kind of business from lib/core/industries.dart, such as construction_supply.
  final String? industry;
  /// The owner's own words when industry is custom.
  final String? industryLabel;
  final bool vatRegistered;
  final int vatRateBps;
  final int scPwdDiscountBps;
  final bool scPwdVatExempt;
  final String? receiptHeader;
  final String? receiptFooter;
  final String terminalCode;
  /// Industry modules. Defaults come from the business type; the cloud setting replaces them once synced.
  final List<String> modules;
  /// Tab order set in the Business Builder (ids such as sell, tables, stock). Empty means the default order.
  final List<String> tabletLayout;
  /// White label from the Business Builder: displayName, primary, accent (#RRGGBB), logo (data URL).
  final Map<String, String> brand;

  bool has(String module) => modules.contains(module);

  /// The order types this business offers, from its kind and the features it has on.
  /// Food places choose dine-in, takeout, delivery or pickup; shops that deliver
  /// choose walk-in or delivery; everyone else has nothing to choose ('other').
  Map<String, String> get orderTypes {
    final food = industryById(industry)?.group == 'Food and drinks' || const {'cafe', 'restaurant', 'fast_food'}.contains(businessType) || has('tables') || has('kitchen_tickets') || has('order_queue');
    if (food) {
      return {
        if (has('tables') || industry != 'catering') 'dine_in': 'Dine-in',
        'takeout': 'Takeout',
        if (has('delivery') || industry != 'catering') 'delivery': 'Delivery',
        'pickup': 'Pickup',
      };
    }
    if (has('delivery')) return const {'other': 'Walk-in', 'delivery': 'Delivery'};
    return const {};
  }

  /// What a new order starts as: takeout for food, walk-in for everyone else.
  String get defaultOrderType => orderTypes.containsKey('takeout') ? 'takeout' : 'other';

  /// What to call this kind of business on screen.
  String get kindLabel => industry == 'custom' && (industryLabel?.isNotEmpty ?? false) ? industryLabel! : industryById(industry)?.label ?? businessType.replaceAll('_', ' ');

  const Business({
    required this.name,
    required this.address,
    this.tin,
    required this.businessType,
    this.industry,
    this.industryLabel,
    this.vatRegistered = true,
    this.vatRateBps = 1200,
    this.scPwdDiscountBps = 2000,
    this.scPwdVatExempt = true,
    this.receiptHeader,
    this.receiptFooter,
    this.terminalCode = 'T01',
    this.modules = const [],
    this.tabletLayout = const [],
    this.brand = const {},
  });

  /// Name on the top bar and PIN screen.
  String get displayName => (brand['displayName']?.isNotEmpty ?? false) ? brand['displayName']! : name;

  static List<String> defaultModules(String type) => switch (type) {
        'restaurant' => const ['tables', 'kitchen_tickets', 'modifiers'],
        'fast_food' => const ['kitchen_tickets', 'pickup_numbers'],
        'cafe' => const ['modifiers', 'recipes', 'order_queue', 'kitchen_tickets'],
        'pharmacy' => const ['batches', 'expiry'],
        'salon' => const ['appointments'],
        'hotel' => const ['rooms'],
        _ => const [],
      };

  TaxConfig get tax => TaxConfig(vatRegistered: vatRegistered, vatRateBps: vatRateBps, scPwdDiscountBps: scPwdDiscountBps, scPwdVatExempt: scPwdVatExempt);

  Map<String, Object?> toJson() => {
        'name': name,
        'address': address,
        'tin': tin,
        'businessType': businessType,
        'industry': industry,
        'industryLabel': industryLabel,
        'vatRegistered': vatRegistered,
        'vatRateBps': vatRateBps,
        'scPwdDiscountBps': scPwdDiscountBps,
        'scPwdVatExempt': scPwdVatExempt,
        'receiptHeader': receiptHeader,
        'receiptFooter': receiptFooter,
        'terminalCode': terminalCode,
        'modules': modules,
        'tabletLayout': tabletLayout,
        'brand': brand,
      };

  factory Business.fromJson(Map<String, dynamic> j) => Business(
        name: j['name'] as String,
        address: j['address'] as String,
        tin: j['tin'] as String?,
        businessType: j['businessType'] as String,
        industry: j['industry'] as String?,
        industryLabel: j['industryLabel'] as String?,
        vatRegistered: j['vatRegistered'] as bool? ?? true,
        vatRateBps: j['vatRateBps'] as int? ?? 1200,
        scPwdDiscountBps: j['scPwdDiscountBps'] as int? ?? 2000,
        scPwdVatExempt: j['scPwdVatExempt'] as bool? ?? true,
        receiptHeader: j['receiptHeader'] as String?,
        receiptFooter: j['receiptFooter'] as String?,
        terminalCode: j['terminalCode'] as String? ?? 'T01',
        modules: (j['modules'] as List?)?.cast<String>() ?? industryById(j['industry'] as String?)?.modules ?? defaultModules(j['businessType'] as String),
        tabletLayout: (j['tabletLayout'] as List?)?.cast<String>() ?? const [],
        brand: (j['brand'] as Map?)?.cast<String, String>() ?? const {},
      );

  /// The business as the cloud sends it (a QR connection or a sync pull).
  /// Anything the row leaves out keeps the value from [previous].
  factory Business.fromCloud(Map<String, dynamic> j, {required String terminalCode, Business? previous}) {
    bool flag(Object? v, bool fallback) => v == null ? fallback : v == true || v == 1;
    List<String>? list(Object? v) => v is String && v.isNotEmpty ? (jsonDecode(v) as List).cast<String>() : null;
    final type = j['business_type'] as String? ?? previous?.businessType ?? 'other';
    final industry = j['industry'] as String? ?? previous?.industry;
    final brand = j['brand'] is String && (j['brand'] as String).isNotEmpty ? (jsonDecode(j['brand'] as String) as Map).map((k, v) => MapEntry('$k', '$v')) : const <String, String>{};
    return Business(
      name: j['name'] as String? ?? previous?.name ?? '',
      address: j['address'] as String? ?? previous?.address ?? '',
      tin: j['tin'] as String? ?? previous?.tin,
      businessType: type,
      industry: industry,
      industryLabel: j['industry_label'] as String? ?? previous?.industryLabel,
      vatRegistered: flag(j['vat_registered'], previous?.vatRegistered ?? true),
      vatRateBps: (j['vat_rate_bps'] as num?)?.toInt() ?? previous?.vatRateBps ?? 1200,
      scPwdDiscountBps: (j['sc_pwd_discount_bps'] as num?)?.toInt() ?? previous?.scPwdDiscountBps ?? 2000,
      scPwdVatExempt: flag(j['sc_pwd_vat_exempt'], previous?.scPwdVatExempt ?? true),
      receiptHeader: j['receipt_header'] as String? ?? previous?.receiptHeader,
      receiptFooter: j['receipt_footer'] as String? ?? previous?.receiptFooter,
      terminalCode: terminalCode,
      modules: list(j['enabled_modules']) ?? previous?.modules ?? industryById(industry)?.modules ?? defaultModules(type),
      tabletLayout: list(j['tablet_layout']) ?? const [],
      brand: brand,
    );
  }

  Business copyWith({String? name, String? address, String? tin, bool? vatRegistered, String? receiptHeader, String? receiptFooter, String? terminalCode, List<String>? modules, List<String>? tabletLayout, Map<String, String>? brand}) => Business(
        name: name ?? this.name,
        address: address ?? this.address,
        tin: tin ?? this.tin,
        businessType: businessType,
        industry: industry,
        industryLabel: industryLabel,
        vatRegistered: vatRegistered ?? this.vatRegistered,
        vatRateBps: vatRateBps,
        scPwdDiscountBps: scPwdDiscountBps,
        scPwdVatExempt: scPwdVatExempt,
        receiptHeader: receiptHeader ?? this.receiptHeader,
        receiptFooter: receiptFooter ?? this.receiptFooter,
        terminalCode: terminalCode ?? this.terminalCode,
        modules: modules ?? this.modules,
        tabletLayout: tabletLayout ?? this.tabletLayout,
        brand: brand ?? this.brand,
      );
}

/// What each local role may do. Mirrors SYSTEM_ROLE_PERMISSIONS in
/// packages/core/src/permissions.ts for the actions the tablet offers.
const rolePermissions = <String, Set<String>>{
  'owner': {'*'},
  'branch_manager': {'pos.sell', 'pos.discount.apply', 'pos.hold', 'refunds.approve', 'voids.approve', 'shifts.operate', 'shifts.approve', 'inventory.adjust', 'products.manage', 'expenses.manage', 'customers.manage', 'reports.branch', 'readings.x', 'readings.z', 'receipts.reprint', 'tables.serve', 'kitchen.view', 'appointments.manage', 'stays.manage', 'inventory.view'},
  'cashier': {'pos.sell', 'pos.discount.apply', 'pos.hold', 'shifts.operate', 'customers.manage', 'readings.x', 'tables.serve', 'kitchen.view', 'appointments.manage', 'stays.manage'},
};

class Staff {
  final String id;
  final String? serverId;
  final String fullName;
  final String pinHash;
  final String role;
  final Set<String> extraPermissions;

  const Staff({required this.id, this.serverId, required this.fullName, required this.pinHash, required this.role, this.extraPermissions = const {}});

  bool can(String permission) {
    final perms = rolePermissions[role] ?? const {};
    return perms.contains('*') || perms.contains(permission) || extraPermissions.contains(permission);
  }

  factory Staff.fromRow(Map<String, Object?> r) => Staff(
        id: r['id'] as String,
        serverId: r['server_id'] as String?,
        fullName: r['full_name'] as String,
        pinHash: r['pin_hash'] as String,
        role: r['role'] as String,
        extraPermissions: (jsonDecode(r['permissions'] as String) as List).cast<String>().toSet(),
      );
}

class Category {
  final String id;
  final String name;
  const Category(this.id, this.name);
}

class ProductVariant {
  final String id;
  final String name;
  final int priceDelta;
  const ProductVariant(this.id, this.name, this.priceDelta);
  Map<String, Object?> toJson() => {'id': id, 'name': name, 'price_delta': priceDelta};
}

class ProductModifier {
  final String id;
  final String group;
  final String name;
  final int priceDelta;
  final String? ingredientId;
  final double? ingredientQty;
  final int minSelect;
  final int maxSelect;
  const ProductModifier({required this.id, required this.group, required this.name, this.priceDelta = 0, this.ingredientId, this.ingredientQty, this.minSelect = 0, this.maxSelect = 1});

  factory ProductModifier.fromRow(Map<String, Object?> r) => ProductModifier(
        id: r['id'] as String,
        group: r['group_name'] as String,
        name: r['name'] as String,
        priceDelta: r['price_delta'] as int,
        ingredientId: r['ingredient_id'] as String?,
        ingredientQty: (r['ingredient_qty'] as num?)?.toDouble(),
        minSelect: r['min_select'] as int? ?? 0,
        maxSelect: r['max_select'] as int? ?? 1,
      );

  Map<String, Object?> toJson() => {'id': id, 'group_name': group, 'name': name, 'price_delta': priceDelta, 'ingredient_id': ingredientId, 'ingredient_qty': ingredientQty, 'min_select': minSelect, 'max_select': maxSelect};
}

/// Modifier groups in display order with their shared min/max.
List<({String name, int min, int max, List<ProductModifier> options})> modifierGroups(List<ProductModifier> mods) {
  final order = <String>[];
  final byName = <String, List<ProductModifier>>{};
  for (final m in mods) {
    if (!byName.containsKey(m.group)) order.add(m.group);
    (byName[m.group] ??= []).add(m);
  }
  return [for (final g in order) (name: g, min: byName[g]!.first.minSelect, max: byName[g]!.first.maxSelect, options: byName[g]!)];
}

/// SKU of the line the app adds for a delivery fee.
const deliveryFeeSku = 'DELIVERY-FEE';

class Product {
  final String id;
  final String? categoryId;
  final String name;
  final String? sku;
  final String? barcode;
  final String unit;
  final int costPrice;
  final int sellingPrice;
  final bool trackStock;
  final double minStock;
  final bool vatExempt;
  final bool isIngredient;
  final bool rxRequired;
  final bool isService;
  final int version;
  final List<({String ingredientId, double quantity})> recipe;
  final List<ProductVariant> variants;
  final List<ProductModifier> modifiers;
  /// First photo on this device, if any.
  final String? imagePath;

  /// Wholesale prices: from `min` units up, each costs `price` centavos. Sorted by `min`.
  final List<({double min, int price})> priceTiers;

  /// The unit price when buying [quantity]: the regular price, or the largest wholesale tier reached.
  int priceFor(double quantity) {
    var p = sellingPrice;
    for (final t in priceTiers) {
      if (quantity >= t.min) p = t.price;
    }
    return p;
  }

  /// The same product sold at another regular price (a delivery fee typed at the counter).
  Product copyWithPrice(int price) => Product(id: id, categoryId: categoryId, name: name, sku: sku, barcode: barcode, unit: unit, costPrice: costPrice, sellingPrice: price, trackStock: trackStock, minStock: minStock, vatExempt: vatExempt, isIngredient: isIngredient, rxRequired: rxRequired, isService: isService, version: version, recipe: recipe, variants: variants, modifiers: modifiers, imagePath: imagePath, priceTiers: priceTiers);

  bool get hasOptions => variants.isNotEmpty || modifiers.isNotEmpty;

  const Product({
    required this.id,
    this.categoryId,
    required this.name,
    this.sku,
    this.barcode,
    this.unit = 'pc',
    this.costPrice = 0,
    required this.sellingPrice,
    this.trackStock = true,
    this.minStock = 0,
    this.vatExempt = false,
    this.isIngredient = false,
    this.rxRequired = false,
    this.isService = false,
    this.version = 1,
    this.recipe = const [],
    this.variants = const [],
    this.modifiers = const [],
    this.imagePath,
    this.priceTiers = const [],
  });

  factory Product.fromRow(Map<String, Object?> r, [List<({String ingredientId, double quantity})> recipe = const [], List<ProductVariant> variants = const [], List<ProductModifier> modifiers = const [], String? imagePath]) => Product(
        id: r['id'] as String,
        categoryId: r['category_id'] as String?,
        name: r['name'] as String,
        sku: r['sku'] as String?,
        barcode: r['barcode'] as String?,
        unit: r['unit'] as String,
        costPrice: r['cost_price'] as int,
        sellingPrice: r['selling_price'] as int,
        trackStock: r['track_stock'] == 1,
        minStock: (r['min_stock'] as num).toDouble(),
        vatExempt: r['vat_exempt'] == 1,
        isIngredient: r['is_ingredient'] == 1,
        rxRequired: r['rx_required'] == 1,
        isService: r['is_service'] == 1,
        version: r['version'] as int,
        recipe: recipe,
        variants: variants,
        modifiers: modifiers,
        imagePath: imagePath,
        priceTiers: parsePriceTiers(r['price_tiers']),
      );

  /// Columns as stored locally and as the API's product endpoints expect.
  Map<String, Object?> toColumns() => {
        'category_id': categoryId,
        'name': name,
        'sku': sku,
        'barcode': barcode,
        'unit': unit,
        'cost_price': costPrice,
        'selling_price': sellingPrice,
        'track_stock': trackStock ? 1 : 0,
        'min_stock': minStock,
        'vat_exempt': vatExempt ? 1 : 0,
        'is_ingredient': isIngredient ? 1 : 0,
        'rx_required': rxRequired ? 1 : 0,
        'is_service': isService ? 1 : 0,
        'price_tiers': priceTiers.isEmpty ? null : jsonEncode([for (final t in priceTiers) {'min': t.min, 'price': t.price}]),
      };
}

/// Reads the `price_tiers` column (JSON text). Bad rows are skipped.
List<({double min, int price})> parsePriceTiers(Object? raw) {
  if (raw is! String || raw.isEmpty) return const [];
  try {
    final out = [
      for (final t in (jsonDecode(raw) as List).whereType<Map>())
        if (t['min'] is num && (t['min'] as num) > 0 && t['price'] is int) (min: (t['min'] as num).toDouble(), price: t['price'] as int),
    ]..sort((a, b) => a.min.compareTo(b.min));
    return out;
  } on FormatException {
    return const [];
  }
}

class Customer {
  final String id;
  final String name;
  final String? contactNumber;
  final String? scPwdType;
  final String? scPwdId;
  const Customer({required this.id, required this.name, this.contactNumber, this.scPwdType, this.scPwdId});

  factory Customer.fromRow(Map<String, Object?> r) => Customer(id: r['id'] as String, name: r['name'] as String, contactNumber: r['contact_number'] as String?, scPwdType: r['sc_pwd_type'] as String?, scPwdId: r['sc_pwd_id'] as String?);
}

/// One line in the cart before checkout. A product with different sizes or
/// add-ons is a separate line per combination.
class CartItem {
  final String lineId;
  final Product product;
  final ProductVariant? variant;
  final List<ProductModifier> modifiers;
  double quantity;
  Discount? discount;
  /// How many of this line are already in the kitchen.
  double sent;
  CartItem({required this.lineId, required this.product, this.variant, this.modifiers = const [], this.quantity = 1, this.discount, this.sent = 0});

  /// Base price plus size. Add-ons are carried separately as modifierTotal, as the server expects.
  /// Wholesale prices apply by quantity: 25 kilos of rice sell at the 25-kilo price.
  int get unitPrice => product.priceFor(quantity) + (variant?.priceDelta ?? 0);
  int get modifierTotal => modifiers.fold(0, (a, m) => a + m.priceDelta);
  String get displayName => [product.name, if (variant != null || modifiers.isNotEmpty) '(${[if (variant != null) variant!.name, ...modifiers.map((m) => m.name)].join(', ')})'].join(' ');

  bool sameChoice(Product p, ProductVariant? v, List<ProductModifier> m) => product.id == p.id && variant?.id == v?.id && discount == null && modifiers.map((x) => x.id).toSet().containsAll(m.map((x) => x.id)) && modifiers.length == m.length;

  CartLine toLine() => CartLine(lineId: lineId, productId: product.id, name: displayName, unitPrice: unitPrice, quantity: quantity, modifierTotal: modifierTotal, vatExempt: product.vatExempt, discount: discount);

  Map<String, Object?> toJson() => {'lineId': lineId, 'productId': product.id, 'variantId': variant?.id, 'modifierIds': [for (final m in modifiers) m.id], 'quantity': quantity, 'discount': discount?.toJson(), 'sent': sent};
}

Discount? discountFromJson(Map<String, dynamic>? j) {
  if (j == null) return null;
  return j['kind'] == 'percent' ? PercentDiscount(j['bps'] as int, reason: j['reason'] as String?) : FixedDiscount(j['amount'] as int, reason: j['reason'] as String?);
}
