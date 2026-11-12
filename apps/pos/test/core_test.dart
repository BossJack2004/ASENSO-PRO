// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:precodes_pos/core/cart.dart';
import 'package:precodes_pos/core/codes.dart';
import 'package:precodes_pos/core/members.dart';
import 'package:precodes_pos/core/scale.dart';
import 'package:precodes_pos/core/money.dart';
import 'package:precodes_pos/core/rules.dart';

/// Builds Dart inputs from packages/core/fixtures/cart-cases.json, the file the
/// TypeScript engine generated. Passing here means tablet and server agree.
Discount? _disc(Map<String, dynamic>? j) => j == null ? null : j['kind'] == 'percent' ? PercentDiscount(j['bps'] as int) : FixedDiscount(j['amount'] as int);

void main() {
  test('scale lines match packages/core/src/scale.ts', () {
    final a = parseScaleLine('ST,GS,+  0.250kg\r\n')!;
    expect(a.grams, 250);
    expect(a.stable, true);
    expect(parseScaleLine('US,GS,+  0.255kg')!.stable, false);
    expect(parseScaleLine('  250 g')!.grams, 250);
    expect(parseScaleLine('OL'), isNull);
    expect(gramsToUnit(250, 'kg'), 0.25);
    expect(gramsToUnit(250, 'pc'), isNull);
  });

  test('membership state matches packages/core/src/members.ts', () {
    final m = {'status': 'active', 'starts_on': '2026-11-12', 'ends_on': '2026-12-11', 'visits_left': null};
    expect(membershipState(m, '2026-11-12').daysLeft, 30);
    expect(membershipState(m, '2026-12-11').label, 'Last day today');
    expect(membershipState(m, '2026-12-12').state, 'expired');
    expect(membershipState({...m, 'visits_left': 0}, '2026-11-20').canCheckIn, false);
  });

  test('Asenso Codes match packages/core/src/codes.ts', () {
    final c = parseCode(' https://asensopro.com/t/ap-jo-000123-k7f2q9xm ')!;
    expect(c.code, 'AP-JO-000123-K7F2Q9XM');
    expect(c.kind, 'job_order');
    expect(c.number, 'JO-000123');
    expect(parseCode('4800016644566'), isNull);
    expect(parseCode('AP-XX-000001-ABCDEFGH'), isNull);
  });

  final fixtures = (jsonDecode(File('../../packages/core/fixtures/cart-cases.json').readAsStringSync()) as List).cast<Map<String, dynamic>>();

  for (final f in fixtures) {
    test('cart parity with TypeScript: ${f['name']}', () {
      final input = f['input'] as Map<String, dynamic>;
      final cfg = f['config'] as Map<String, dynamic>;
      final lines = [
        for (final l in (input['lines'] as List).cast<Map<String, dynamic>>())
          CartLine(lineId: l['lineId'] as String, productId: l['productId'] as String, name: l['name'] as String, unitPrice: l['unitPrice'] as int, quantity: (l['quantity'] as num).toDouble(), modifierTotal: l['modifierTotal'] as int? ?? 0, vatExempt: l['vatExempt'] as bool? ?? false, discount: _disc(l['discount'] as Map<String, dynamic>?)),
      ];
      final claims = [
        for (final c in (input['scPwd'] as List? ?? const []).cast<Map<String, dynamic>>())
          ScPwdClaim(type: c['type'] as String, idNumber: c['idNumber'] as String, name: c['name'] as String, lineIds: (c['lineIds'] as List?)?.cast<String>(), share: (c['share'] as num? ?? 1).toDouble()),
      ];
      final t = computeCart(lines, orderDiscount: _disc(input['orderDiscount'] as Map<String, dynamic>?), scPwd: claims, cfg: TaxConfig(vatRegistered: cfg['vatRegistered'] as bool, vatRateBps: cfg['vatRateBps'] as int, scPwdDiscountBps: cfg['scPwdDiscountBps'] as int, scPwdVatExempt: cfg['scPwdVatExempt'] as bool));
      final e = f['expected'] as Map<String, dynamic>;
      expect(t.total, e['total']);
      expect(t.vatableSales, e['vatableSales']);
      expect(t.vatAmount, e['vatAmount']);
      expect(t.vatExemptSales, e['vatExemptSales']);
      expect(t.scPwdDiscount, e['scPwdDiscount']);
      expect(t.scPwdVatRemoved, e['scPwdVatRemoved']);
      expect(t.orderDiscount, e['orderDiscount']);
      expect([for (final l in t.lines) l.net], [for (final l in (e['lines'] as List).cast<Map<String, dynamic>>()) l['net']]);
      expect([for (final l in t.lines) l.orderDiscount], [for (final l in (e['lines'] as List).cast<Map<String, dynamic>>()) l['orderDiscount']]);
    });
  }

  test('allocate sums to total and breaks ties by position', () {
    expect(allocate(1000, [1, 1, 1]), [334, 333, 333]);
    expect(allocate(100, [3, 0, 7]).reduce((a, b) => a + b), 100);
  });

  test('formatPHP', () {
    expect(formatPHP(123456), '₱1,234.56');
    expect(formatPHP(-5), '-₱0.05');
  });

  test('payments: change from cash only, GCash needs a reference, card last 4 only', () {
    final r = applyPayments(15000, const [PaymentInput('gcash', 10000, reference: 'GC1'), PaymentInput('cash', 10000)]);
    expect(r.change, 5000);
    expect(() => applyPayments(100, const [PaymentInput('gcash', 100)]), throwsArgumentError);
    expect(() => applyPayments(100, const [PaymentInput('credit_card', 100, cardLast4: '4111111111111111')]), throwsArgumentError);
    expect(() => applyPayments(100, const [PaymentInput('maya', 200, reference: 'x')]), throwsArgumentError);
  });

  test('shift expected cash', () {
    final s = summarizeShift([(type: 'opening', amount: 200000), (type: 'cash_sale', amount: 50000), (type: 'cash_out', amount: 10000), (type: 'cash_refund', amount: 5000)], 234000);
    expect(s.expected, 235000);
    expect(s.discrepancy, -1000);
  });

  test('license evaluation matches the TypeScript rules', () {
    final p = {'status': 'active', 'expiresAt': '2026-12-01T00:00:00Z', 'offlineGraceDays': 7, 'renewalGraceDays': 5};
    final now = DateTime.parse('2026-11-10T00:00:00Z');
    expect(evaluateLicense(p, now, now).mode, LicenseMode.full);
    expect(evaluateLicense(p, now, DateTime.parse('2026-11-05T00:00:00Z')).mode, LicenseMode.grace);
    expect(evaluateLicense(p, now, DateTime.parse('2026-11-01T00:00:00Z')).mode, LicenseMode.restricted);
    final later = DateTime.parse('2026-12-03T00:00:00Z');
    expect(evaluateLicense(p, later, later).mode, LicenseMode.grace);
    final expired = DateTime.parse('2026-12-07T00:00:00Z');
    expect(evaluateLicense(p, expired, expired).mode, LicenseMode.restricted);
    expect(evaluateLicense({...p, 'status': 'suspended'}, now, now).mode, LicenseMode.restricted);
  });

  test('doc numbers', () => expect(formatDocNumber('SI', 'T01', 42), 'SI-T01-00000042'));
}
