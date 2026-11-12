// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

/// Dart port of packages/core/src/cart.ts. Same order of operations, same
/// rounding. See docs/tax-and-discounts.md.
library;

import 'money.dart';

class TaxConfig {
  final bool vatRegistered;
  final int vatRateBps;
  final int scPwdDiscountBps;
  final bool scPwdVatExempt;
  const TaxConfig({this.vatRegistered = true, this.vatRateBps = 1200, this.scPwdDiscountBps = 2000, this.scPwdVatExempt = true});

  Map<String, Object> toJson() => {'vatRegistered': vatRegistered, 'vatRateBps': vatRateBps, 'scPwdDiscountBps': scPwdDiscountBps, 'scPwdVatExempt': scPwdVatExempt};
}

sealed class Discount {
  final String? reason;
  const Discount(this.reason);
  Map<String, Object?> toJson();
}

class PercentDiscount extends Discount {
  final int bps;
  const PercentDiscount(this.bps, {String? reason}) : super(reason);
  @override
  Map<String, Object?> toJson() => {'kind': 'percent', 'bps': bps, if (reason != null) 'reason': reason};
}

class FixedDiscount extends Discount {
  final int amount;
  const FixedDiscount(this.amount, {String? reason}) : super(reason);
  @override
  Map<String, Object?> toJson() => {'kind': 'fixed', 'amount': amount, if (reason != null) 'reason': reason};
}

class CartLine {
  final String lineId;
  final String productId;
  final String name;
  final int unitPrice;
  final double quantity;
  final int modifierTotal;
  final bool vatExempt;
  final Discount? discount;
  const CartLine({required this.lineId, required this.productId, required this.name, required this.unitPrice, required this.quantity, this.modifierTotal = 0, this.vatExempt = false, this.discount});
}

class ScPwdClaim {
  final String type; // 'SC' | 'PWD'
  final String idNumber;
  final String name;
  final List<String>? lineIds;
  final double share;
  const ScPwdClaim({required this.type, required this.idNumber, required this.name, this.lineIds, this.share = 1});

  Map<String, Object?> toJson() => {'type': type, 'idNumber': idNumber, 'name': name, if (lineIds != null) 'lineIds': lineIds, 'share': share};
}

class LineResult {
  final String lineId;
  final int gross, lineDiscount, scPwdDiscount, scPwdVatRemoved, orderDiscount, net, vatableSales, vatAmount, vatExemptSales;
  const LineResult({required this.lineId, required this.gross, required this.lineDiscount, required this.scPwdDiscount, required this.scPwdVatRemoved, required this.orderDiscount, required this.net, required this.vatableSales, required this.vatAmount, required this.vatExemptSales});
}

class CartTotals {
  final List<LineResult> lines;
  const CartTotals(this.lines);
  int _sum(int Function(LineResult) f) => lines.fold(0, (a, r) => a + f(r));
  int get grossSales => _sum((r) => r.gross);
  int get lineDiscounts => _sum((r) => r.lineDiscount);
  int get scPwdDiscount => _sum((r) => r.scPwdDiscount);
  int get scPwdVatRemoved => _sum((r) => r.scPwdVatRemoved);
  int get orderDiscount => _sum((r) => r.orderDiscount);
  int get vatableSales => _sum((r) => r.vatableSales);
  int get vatAmount => _sum((r) => r.vatAmount);
  int get vatExemptSales => _sum((r) => r.vatExemptSales);
  int get total => _sum((r) => r.net);
}

int _discountAmount(int base, Discount? d) {
  if (d == null) return 0;
  final amt = switch (d) {
    PercentDiscount(:final bps) => roundCentavos(base * bps / 10000),
    FixedDiscount(:final amount) => amount,
  };
  return amt.clamp(0, base).toInt();
}

({int vatable, int vat}) _splitVat(int inclusive, TaxConfig cfg) {
  if (!cfg.vatRegistered) return (vatable: 0, vat: 0);
  final vatable = roundCentavos(inclusive * 10000 / (10000 + cfg.vatRateBps));
  return (vatable: vatable, vat: inclusive - vatable);
}

CartTotals computeCart(List<CartLine> lines, {Discount? orderDiscount, List<ScPwdClaim> scPwd = const [], TaxConfig cfg = const TaxConfig()}) {
  final ids = <String>{};
  for (final l in lines) {
    if (!ids.add(l.lineId)) throw ArgumentError('duplicate lineId ${l.lineId}');
    if (!(l.quantity > 0)) throw ArgumentError('quantity must be > 0 for line ${l.lineId}');
  }
  final share = <String, double>{};
  for (final c in scPwd) {
    if (c.share <= 0 || c.share > 1) throw ArgumentError('SC/PWD share must be within (0, 1]');
    if (c.idNumber.trim().isEmpty) throw ArgumentError('SC/PWD ID number is required');
    for (final id in c.lineIds ?? [for (final l in lines) l.lineId]) {
      if (!ids.contains(id)) throw ArgumentError('SC/PWD claim references unknown line $id');
      share[id] = ((share[id] ?? 0) + c.share).clamp(0, 1).toDouble();
    }
  }

  final stage = [
    for (final l in lines)
      () {
        final gross = roundCentavos((l.unitPrice + l.modifierTotal) * l.quantity);
        final lineDiscount = _discountAmount(gross, l.discount);
        final afterLine = gross - lineDiscount;
        final scPortion = roundCentavos(afterLine * (share[l.lineId] ?? 0));
        var scBase = scPortion;
        var vatRemoved = 0;
        if (scPortion > 0 && cfg.vatRegistered && cfg.scPwdVatExempt && !l.vatExempt) {
          scBase = _splitVat(scPortion, cfg).vatable;
          vatRemoved = scPortion - scBase;
        }
        final scDiscount = roundCentavos(scBase * cfg.scPwdDiscountBps / 10000);
        return (l: l, gross: gross, lineDiscount: lineDiscount, regular: afterLine - scPortion, scBase: scBase, scDiscount: scDiscount, vatRemoved: vatRemoved);
      }(),
  ];

  final regularTotal = stage.fold<int>(0, (a, s) => a + s.regular);
  final orderParts = allocate(_discountAmount(regularTotal, orderDiscount), [for (final s in stage) s.regular]);

  final results = <LineResult>[];
  for (var i = 0; i < stage.length; i++) {
    final s = stage[i];
    final regularNet = s.regular - orderParts[i];
    final scNet = s.scBase - s.scDiscount;
    var vatable = 0, vat = 0, exempt = 0;
    if (s.l.vatExempt || !cfg.vatRegistered) {
      exempt = cfg.vatRegistered ? regularNet + scNet : 0;
    } else {
      final v = _splitVat(regularNet, cfg);
      vatable = v.vatable;
      vat = v.vat;
      exempt = cfg.scPwdVatExempt ? scNet : 0;
      if (!cfg.scPwdVatExempt && scNet > 0) {
        final sv = _splitVat(scNet, cfg);
        vatable += sv.vatable;
        vat += sv.vat;
      }
    }
    results.add(LineResult(lineId: s.l.lineId, gross: s.gross, lineDiscount: s.lineDiscount, scPwdDiscount: s.scDiscount, scPwdVatRemoved: s.vatRemoved, orderDiscount: orderParts[i], net: regularNet + scNet, vatableSales: vatable, vatAmount: vat, vatExemptSales: exempt));
  }
  return CartTotals(results);
}
